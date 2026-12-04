import uuid
from sqlalchemy.orm import sessionmaker
from app.db import init_db, make_engine
from app.models import (
    DagModel,
    DagRunModel,
    RunStatus,
    TaskLogModel,
    TaskRunModel,
    TaskStatus,
    utcnow,
)


def _new_session():
    test_engine = make_engine("sqlite:///:memory:")
    init_db(test_engine)
    return sessionmaker(bind=test_engine)()


def test_save_and_read_dag_run_with_logs():
    db = _new_session()

    dag = DagModel(id="sales_report", description="Daily sales ETL", schedule="0 9 * * *")
    db.add(dag)

    run_id = uuid.uuid4().hex[:12]
    dag_run = DagRunModel(
        id=run_id,
        dag_id="sales_report",
        status=RunStatus.RUNNING.value,
        trigger_type="manual",
        started_at=utcnow(),
    )
    db.add(dag_run)

    task_run = TaskRunModel(
        dag_run_id=run_id,
        task_id="fetch_orders",
        status=TaskStatus.RUNNING.value,
        attempt=1,
        max_retries=2,
        started_at=utcnow(),
    )
    db.add(task_run)
    db.flush()

    db.add(
        TaskLogModel(
            task_run_id=task_run.id,
            level="INFO",
            message="Fetching 120 orders from store DB",
        )
    )
    task_run.status = TaskStatus.SUCCESS.value
    task_run.finished_at = utcnow()
    dag_run.status = RunStatus.SUCCESS.value
    dag_run.finished_at = utcnow()
    db.commit()

    saved_run = db.get(DagRunModel, run_id)
    assert saved_run is not None
    assert saved_run.dag.id == "sales_report"
    assert saved_run.status == "success"
    assert len(saved_run.task_runs) == 1
    assert saved_run.task_runs[0].task_id == "fetch_orders"
    assert saved_run.task_runs[0].logs[0].message == "Fetching 120 orders from store DB"
    db.close()


def test_task_states_supported():
    expected = {"queued", "running", "success", "failed", "retrying"}
    actual = {state.value for state in TaskStatus}
    assert actual == expected


def test_save_failed_and_retrying_task():
    db = _new_session()
    db.add(DagModel(id="billing"))
    db.add(DagRunModel(id="run-1", dag_id="billing", status=RunStatus.RUNNING.value))
    task = TaskRunModel(
        dag_run_id="run-1",
        task_id="charge_card",
        status=TaskStatus.RETRYING.value,
        attempt=1,
        max_retries=3,
        error="timeout",
    )
    db.add(task)
    db.commit()

    fetched = db.query(TaskRunModel).filter_by(dag_run_id="run-1").one()
    assert fetched.status == "retrying"
    assert fetched.attempt == 1
    assert fetched.error == "timeout"

    fetched.status = TaskStatus.FAILED.value
    db.commit()
    assert db.get(TaskRunModel, fetched.id).status == "failed"
    db.close()
