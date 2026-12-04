import pytest
from sqlalchemy.orm import sessionmaker
from app.backfill import iter_dates, run_backfill
from app.dag import DAG, Task
from app.db import init_db, make_engine
from app.models import DagRunModel
from app.queue import MemoryTaskQueue
from app.scheduler import DagPausedError, pause_dag
from app.worker import process_one
from dags.sales_report import dag as sales_dag


def _make_session_factory():
    engine = make_engine("sqlite:///:memory:")
    init_db(engine)
    return sessionmaker(autocommit=False, autoflush=False, bind=engine)


def test_jan_1_to_jan_7_creates_7_runs_and_completes():
    Session = _make_session_factory()
    queue = MemoryTaskQueue()

    db = Session()
    runs = run_backfill(
        db=db,
        dag=sales_dag,
        queue=queue,
        start_date="2026-01-01",
        end_date="2026-01-07",
    )
    run_ids = [r.id for r in runs]
    db.close()

    assert len(runs) == 7

    dags = {"sales_report": sales_dag}
    while process_one(queue, dags, session_factory=Session, timeout=0):
        pass

    db = Session()
    saved = (
        db.query(DagRunModel)
        .filter(DagRunModel.id.in_(run_ids))
        .order_by(DagRunModel.execution_date)
        .all()
    )
    assert len(saved) == 7
    assert [r.execution_date.strftime("%Y-%m-%d") for r in saved] == [
        "2026-01-01",
        "2026-01-02",
        "2026-01-03",
        "2026-01-04",
        "2026-01-05",
        "2026-01-06",
        "2026-01-07",
    ]
    assert all(r.trigger_type == "backfill" for r in saved)
    assert all(r.status == "success" for r in saved)
    db.close()


def test_single_day_backfill():
    assert [d.isoformat() for d in iter_dates("2026-01-05", "2026-01-05")] == [
        "2026-01-05"
    ]


def test_invalid_date_range_raises():
    Session = _make_session_factory()
    queue = MemoryTaskQueue()
    db = Session()
    with pytest.raises(ValueError, match="start_date cannot be after end_date"):
        run_backfill(db, sales_dag, queue, "2026-01-07", "2026-01-01")
    db.close()


def test_backfill_blocked_when_dag_paused():
    Session = _make_session_factory()
    queue = MemoryTaskQueue()
    dag = DAG("paused_bf")
    dag.add_task(Task("step", fn=lambda: None))

    db = Session()
    from app.scheduler import ensure_dag_record

    ensure_dag_record(db, dag)
    pause_dag(db, "paused_bf")
    with pytest.raises(DagPausedError):
        run_backfill(db, dag, queue, "2026-01-01", "2026-01-03")
    assert db.query(DagRunModel).count() == 0
    db.close()
