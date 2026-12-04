import pytest
from sqlalchemy.orm import sessionmaker
from app.alerts import send_failure_alert
from app.dag import DAG, Task
from app.db import init_db, make_engine
from app.models import DagRunModel, TaskLogModel
from app.queue import MemoryTaskQueue
from app.scheduler import DagPausedError, create_dag_run, pause_dag, resume_dag
from app.worker import compute_backoff, process_one


def _make_session_factory():
    engine = make_engine("sqlite:///:memory:")
    init_db(engine)
    return sessionmaker(autocommit=False, autoflush=False, bind=engine)


def test_exponential_backoff_formula():
    assert compute_backoff(2.0, 1) == 4.0
    assert compute_backoff(2.0, 2) == 8.0
    assert compute_backoff(2.0, 3) == 16.0


def test_task_retries_then_succeeds():
    Session = _make_session_factory()
    queue = MemoryTaskQueue()
    attempts = []
    delays = []
    alerts = []

    def flaky_step():
        attempts.append(1)
        if len(attempts) < 3:
            raise RuntimeError("temporary glitch")
        print("recovered on attempt 3")

    dag = DAG("retry_success_dag")
    dag.add_task(Task("flaky", fn=flaky_step, retries=2, retry_delay=1.5))

    db = Session()
    run = create_dag_run(db, dag, queue)
    run_id = run.id
    db.close()

    dags = {"retry_success_dag": dag}
    while process_one(
        queue,
        dags,
        session_factory=Session,
        timeout=0,
        sleep_fn=lambda d: delays.append(d),
        alert_fn=lambda **kw: alerts.append(kw),
    ):
        pass

    assert len(attempts) == 3
    assert delays == [3.0, 6.0]
    assert alerts == []

    db = Session()
    saved = db.get(DagRunModel, run_id)
    assert saved.status == "success"
    assert saved.task_runs[0].attempt == 3
    assert saved.task_runs[0].status == "success"
    db.close()


def test_task_exhausts_retries_and_sends_alert():
    Session = _make_session_factory()
    queue = MemoryTaskQueue()
    delays = []
    alerts = []

    def always_fail():
        raise ValueError("api unreachable")

    dag = DAG("alert_dag")
    dag.add_task(Task("broken", fn=always_fail, retries=2, retry_delay=1.0))

    db = Session()
    run = create_dag_run(db, dag, queue)
    run_id = run.id
    db.close()

    dags = {"alert_dag": dag}
    while process_one(
        queue,
        dags,
        session_factory=Session,
        timeout=0,
        sleep_fn=lambda d: delays.append(d),
        alert_fn=lambda **kw: alerts.append(kw),
    ):
        pass

    assert delays == [2.0, 4.0]
    assert len(alerts) == 1
    assert alerts[0]["task_id"] == "broken"
    assert alerts[0]["attempt"] == 3
    assert "api unreachable" in alerts[0]["error"]

    db = Session()
    saved = db.get(DagRunModel, run_id)
    assert saved.status == "failed"
    assert saved.task_runs[0].status == "failed"
    log_levels = [l.level for l in db.query(TaskLogModel).all()]
    assert "WARNING" in log_levels
    assert "ERROR" in log_levels
    db.close()


def test_webhook_alert_posts_json(monkeypatch):
    posted = []

    class DummyResp:
        def raise_for_status(self):
            return None

    def fake_post(url, json, timeout):
        posted.append((url, json, timeout))
        return DummyResp()

    monkeypatch.setattr("app.alerts.httpx.post", fake_post)
    result = send_failure_alert(
        dag_id="sales_report",
        dag_run_id="run123",
        task_id="calc_daily_totals",
        attempt=3,
        error="boom",
        webhook_url="https://hooks.example.test/slack",
    )

    assert "webhook" in result["channels"]
    assert len(posted) == 1
    assert posted[0][0] == "https://hooks.example.test/slack"
    assert "calc_daily_totals" in posted[0][1]["text"]


def test_pause_and_resume_dag():
    Session = _make_session_factory()
    queue = MemoryTaskQueue()
    dag = DAG("pausable")
    dag.add_task(Task("hello", fn=lambda: print("ok")))

    db = Session()
    first_run = create_dag_run(db, dag, queue)
    assert first_run.status == "running"

    pause_dag(db, "pausable")
    with pytest.raises(DagPausedError, match="paused"):
        create_dag_run(db, dag, queue)

    resume_dag(db, "pausable")
    second_run = create_dag_run(db, dag, queue)
    assert second_run.status == "running"
    db.close()
