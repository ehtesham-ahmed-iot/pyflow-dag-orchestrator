from fastapi.testclient import TestClient
from sqlalchemy.orm import sessionmaker
from app.cli import main as cli_main
from app.db import get_db, init_db, make_engine
from app.main import app
from app.queue import MemoryTaskQueue
from app.registry import sync_dags_to_db
from app.routes import get_queue
from app.worker import process_one
from dags.sales_report import dag as sales_dag


def _setup_test_client(tmp_path):
    engine = make_engine(f"sqlite:///{tmp_path / 'api.db'}")
    init_db(engine)
    Session = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    queue = MemoryTaskQueue()
    dags = {"sales_report": sales_dag}

    db = Session()
    sync_dags_to_db(db, dags)
    db.close()

    def override_get_db():
        db = Session()
        try:
            yield db
        finally:
            db.close()

    app.state.dags = dags
    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_queue] = lambda: queue

    return TestClient(app, raise_server_exceptions=True), Session, queue, dags


def test_api_list_trigger_status_logs_pause_backfill(tmp_path):
    client, Session, queue, dags = _setup_test_client(tmp_path)
    try:
        # 1. List DAGs
        res = client.get("/dags")
        assert res.status_code == 200
        assert res.json()["dags"][0]["dag_id"] == "sales_report"

        # 2. Trigger run
        trig = client.post("/dags/sales_report/trigger")
        assert trig.status_code == 201
        run_id = trig.json()["run_id"]
        assert trig.json()["status"] == "running"

        # Run queued tasks via worker helper
        while process_one(queue, dags, session_factory=Session, timeout=0):
            pass

        # 3. Poll status & logs
        st = client.get(f"/runs/{run_id}")
        assert st.status_code == 200
        assert st.json()["status"] == "success"
        assert len(st.json()["tasks"]) == 5

        logs = client.get(f"/runs/{run_id}/logs")
        assert logs.status_code == 200
        assert len(logs.json()["logs"]) >= 5

        # 4. Pause & Resume
        p = client.post("/dags/sales_report/pause")
        assert p.status_code == 200
        assert p.json()["is_paused"] is True

        blocked = client.post("/dags/sales_report/trigger")
        assert blocked.status_code == 409

        r = client.post("/dags/sales_report/resume")
        assert r.status_code == 200
        assert r.json()["is_paused"] is False

        # 5. Backfill
        bf = client.post(
            "/dags/sales_report/backfill",
            json={"start_date": "2026-01-01", "end_date": "2026-01-03"},
        )
        assert bf.status_code == 201
        assert bf.json()["count"] == 3
    finally:
        app.dependency_overrides.clear()


def test_api_programmatic_dag_registration(tmp_path):
    client, _Session, _queue, _dags = _setup_test_client(tmp_path)
    try:
        created = client.post(
            "/dags",
            json={
                "dag_id": "api_etl",
                "description": "Created via API",
                "tasks": [
                    {"task_id": "extract"},
                    {"task_id": "load", "depends_on": ["extract"]},
                ],
            },
        )
        assert created.status_code == 201
        assert created.json()["layers"] == [["extract"], ["load"]]

        bad = client.post(
            "/dags",
            json={
                "dag_id": "cycle_dag",
                "tasks": [
                    {"task_id": "a", "depends_on": ["b"]},
                    {"task_id": "b", "depends_on": ["a"]},
                ],
            },
        )
        assert bad.status_code == 400
    finally:
        app.dependency_overrides.clear()


def test_cli_full_workflow(tmp_path, capsys):
    client, Session, queue, dags = _setup_test_client(tmp_path)
    try:
        assert cli_main(["list"], client=client) == 0
        assert "sales_report" in capsys.readouterr().out

        assert cli_main(["trigger", "sales_report"], client=client) == 0
        trig_out = capsys.readouterr().out
        assert "Triggered run:" in trig_out
        run_id = trig_out.split("Triggered run:")[1].split()[0]

        while process_one(queue, dags, session_factory=Session, timeout=0):
            pass

        assert cli_main(["status", run_id], client=client) == 0
        status_out = capsys.readouterr().out
        assert "status=success" in status_out
        assert "fetch_orders" in status_out

        assert cli_main(["logs", run_id], client=client) == 0
        assert "Fetching orders" in capsys.readouterr().out

        assert cli_main(["pause", "sales_report"], client=client) == 0
        assert "paused=True" in capsys.readouterr().out

        assert cli_main(["resume", "sales_report"], client=client) == 0
        assert "paused=False" in capsys.readouterr().out

        assert (
            cli_main(
                ["backfill", "sales_report", "--start", "2026-01-01", "--end", "2026-01-02"],
                client=client,
            )
            == 0
        )
        assert "Created 2 backfill run(s)" in capsys.readouterr().out
    finally:
        app.dependency_overrides.clear()
