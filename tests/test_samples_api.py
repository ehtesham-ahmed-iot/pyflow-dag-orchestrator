import csv
from pathlib import Path
import shutil
from fastapi.testclient import TestClient
from sqlalchemy.orm import sessionmaker
from app.db import get_db, init_db, make_engine
from app.main import app
from app.queue import MemoryTaskQueue
from app.registry import sync_dags_to_db
from app.routes import get_queue
from app.worker import process_one
from dags import sales_report


def _setup_client(tmp_path: Path, monkeypatch, demo_mode: str = "false"):
    data_dir = tmp_path / "data"
    samples_dir = data_dir / "samples"
    samples_dir.mkdir(parents=True)

    shutil.copyfile("data/customers.csv", data_dir / "customers.csv")
    shutil.copyfile("data/samples/orders_good.csv", data_dir / "orders.csv")
    for sample in Path("data/samples").glob("*.csv"):
        shutil.copyfile(sample, samples_dir / sample.name)

    monkeypatch.setenv("PYFLOW_DATA_DIR", str(data_dir))
    monkeypatch.setenv("DEMO_MODE", demo_mode)
    monkeypatch.setattr(sales_report, "DATA_DIR", data_dir)

    engine = make_engine(f"sqlite:///{tmp_path / 'samples.db'}")
    init_db(engine)
    Session = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    queue = MemoryTaskQueue()
    dags = {"sales_report": sales_report.dag}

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
    return TestClient(app, raise_server_exceptions=True), data_dir, Session, queue, dags


def test_list_and_preview_samples_caps_at_50_rows(tmp_path, monkeypatch):
    client, data_dir, _Session, _queue, _dags = _setup_client(tmp_path, monkeypatch)
    try:
        big_csv = data_dir / "samples" / "orders_big.csv"
        with big_csv.open("w", encoding="utf-8", newline="") as f:
            writer = csv.writer(f)
            writer.writerow(["order_id", "customer_id", "amount"])
            for i in range(65):
                writer.writerow([f"O{i:03d}", "C001", "100"])

        res = client.get("/samples")
        assert res.status_code == 200
        body = res.json()
        assert body["demo_mode"] is False
        by_name = {s["name"]: s for s in body["samples"]}
        assert by_name["orders_good.csv"]["row_count"] == 3
        assert by_name["orders_good.csv"]["size_bytes"] > 0
        assert by_name["orders_empty.csv"]["row_count"] == 0
        assert by_name["orders_big.csv"]["row_count"] == 65

        prev = client.get("/samples/orders_big.csv")
        assert prev.status_code == 200
        pdata = prev.json()
        assert pdata["columns"] == ["order_id", "customer_id", "amount"]
        assert pdata["total_rows"] == 65
        assert len(pdata["rows"]) == 50
        assert pdata["rows"][0]["order_id"] == "O000"
        assert pdata["rows"][-1]["order_id"] == "O049"
    finally:
        app.dependency_overrides.clear()


def test_samples_reject_path_traversal_and_non_csv(tmp_path, monkeypatch):
    client, _data_dir, _Session, _queue, _dags = _setup_client(
        tmp_path, monkeypatch, demo_mode="true"
    )
    try:
        bad_paths = [
            "..%2Forders.csv",
            "..%2F..%2Fapp%2Fconfig.py",
            "..\\orders.csv",
            "nested/orders_good.csv",
            "notes.txt",
        ]
        for bad in bad_paths:
            get_res = client.get(f"/samples/{bad}")
            assert get_res.status_code == 400, f"Expected 400 for GET {bad}, got {get_res.status_code}"

            post_res = client.post(f"/samples/{bad}/run")
            assert post_res.status_code == 400, f"Expected 400 for POST {bad}, got {post_res.status_code}"

        missing = client.get("/samples/does_not_exist.csv")
        assert missing.status_code == 404
    finally:
        app.dependency_overrides.clear()


def test_run_sample_requires_demo_mode(tmp_path, monkeypatch):
    client, data_dir, _Session, _queue, _dags = _setup_client(
        tmp_path, monkeypatch, demo_mode="false"
    )
    try:
        before = (data_dir / "orders.csv").read_text(encoding="utf-8")
        res = client.post("/samples/orders_changed.csv/run")
        assert res.status_code == 403
        assert "DEMO_MODE" in res.json()["detail"]
        assert (data_dir / "orders.csv").read_text(encoding="utf-8") == before
    finally:
        app.dependency_overrides.clear()


def test_run_sample_copies_file_and_triggers_sales_report(tmp_path, monkeypatch):
    client, data_dir, Session, queue, dags = _setup_client(
        tmp_path, monkeypatch, demo_mode="true"
    )
    try:
        res = client.post("/samples/orders_changed.csv/run")
        assert res.status_code == 201
        payload = res.json()
        assert payload["sample"] == "orders_changed.csv"
        run_id = payload["run"]["run_id"]

        assert (data_dir / "orders.csv").read_text(encoding="utf-8") == (
            data_dir / "samples" / "orders_changed.csv"
        ).read_text(encoding="utf-8")

        while process_one(queue, dags, session_factory=Session, timeout=0):
            pass

        st = client.get(f"/runs/{run_id}")
        assert st.status_code == 200
        assert st.json()["status"] == "success"

        logs = client.get(f"/runs/{run_id}/logs").json()["logs"]
        assert any("total_revenue=1400.00" in entry["message"] for entry in logs)
    finally:
        app.dependency_overrides.clear()
