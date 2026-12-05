from concurrent.futures import ThreadPoolExecutor
import time
from sqlalchemy.orm import sessionmaker
from app.dag import DAG, Task
from app.db import init_db, make_engine
from app.models import DagRunModel, TaskLogModel, TaskRunModel
from app.queue import MemoryTaskQueue
from app.scheduler import create_dag_run
from app.worker import execute_task_job, process_one
from dags.sales_report import dag as sales_dag


def _make_session_factory(db_url: str = "sqlite:///:memory:"):
    engine = make_engine(db_url)
    init_db(engine)
    return sessionmaker(autocommit=False, autoflush=False, bind=engine)


def test_sequential_dag_execution_updates_db_and_logs():
    Session = _make_session_factory()
    queue = MemoryTaskQueue()
    order_log = []

    dag = DAG("seq_pipeline")
    dag.add_task(Task("first", fn=lambda: order_log.append("first") or print("ran 1")))
    dag.add_task(
        Task(
            "second",
            fn=lambda: order_log.append("second") or print("ran 2"),
            depends_on=["first"],
        )
    )
    dag.add_task(
        Task(
            "third",
            fn=lambda: order_log.append("third") or print("ran 3"),
            depends_on=["second"],
        )
    )

    db = Session()
    dag_run = create_dag_run(db, dag, queue)
    run_id = dag_run.id
    db.close()

    dags = {"seq_pipeline": dag}
    while process_one(queue, dags, session_factory=Session, timeout=0):
        pass

    assert order_log == ["first", "second", "third"]

    db = Session()
    saved = db.get(DagRunModel, run_id)
    assert saved.status == "success"
    assert all(t.status == "success" for t in saved.task_runs)
    logs = db.query(TaskLogModel).all()
    messages = [l.message for l in logs]
    assert "ran 1" in messages
    assert "ran 2" in messages
    assert "ran 3" in messages
    db.close()


def test_parallel_tasks_run_concurrently(tmp_path):
    Session = _make_session_factory(f"sqlite:///{tmp_path / 'parallel.db'}")
    queue = MemoryTaskQueue()

    def slow_branch(name):
        def _run():
            time.sleep(0.15)
            print(f"done {name}")

        return _run

    dag = DAG("parallel_test")
    dag.add_task(Task("start", fn=lambda: print("start")))
    dag.add_task(Task("branch_a", fn=slow_branch("a"), depends_on=["start"]))
    dag.add_task(Task("branch_b", fn=slow_branch("b"), depends_on=["start"]))
    dag.add_task(
        Task("join", fn=lambda: print("joined"), depends_on=["branch_a", "branch_b"])
    )

    db = Session()
    dag_run = create_dag_run(db, dag, queue)
    run_id = dag_run.id
    db.close()

    dags = {"parallel_test": dag}
    start_t = time.monotonic()
    with ThreadPoolExecutor(max_workers=2) as pool:
        while True:
            db = Session()
            current = db.get(DagRunModel, run_id)
            done = current.status in ("success", "failed")
            db.close()
            if done:
                break

            jobs = []
            while True:
                job = queue.pop(timeout=0)
                if job is None:
                    break
                jobs.append(job)

            if jobs:
                futures = [
                    pool.submit(execute_task_job, job, dags, queue, Session)
                    for job in jobs
                ]
                for f in futures:
                    f.result()
            else:
                time.sleep(0.01)

    elapsed = time.monotonic() - start_t
    # Two 0.15s branches ran in parallel, so total time stays well below 0.30s
    assert elapsed < 0.28

    db = Session()
    saved = db.get(DagRunModel, run_id)
    assert saved.status == "success"
    assert len(saved.task_runs) == 4
    db.close()


def test_sales_report_full_run():
    Session = _make_session_factory()
    queue = MemoryTaskQueue()

    db = Session()
    dag_run = create_dag_run(db, sales_dag, queue)
    run_id = dag_run.id
    db.close()

    dags = {"sales_report": sales_dag}
    while process_one(queue, dags, session_factory=Session, timeout=0):
        pass

    db = Session()
    saved = db.get(DagRunModel, run_id)
    assert saved.status == "success"
    statuses = {t.task_id: t.status for t in saved.task_runs}
    assert statuses == {
        "fetch_orders": "success",
        "fetch_customers": "success",
        "clean_and_merge": "success",
        "calc_daily_totals": "success",
        "send_summary": "success",
    }
    db.close()


def test_failed_task_stops_downstream():
    Session = _make_session_factory()
    queue = MemoryTaskQueue()
    ran_downstream = False

    def boom():
        raise RuntimeError("db connection lost")

    def after():
        nonlocal ran_downstream
        ran_downstream = True

    dag = DAG("fail_test")
    dag.add_task(Task("broken", fn=boom))
    dag.add_task(Task("after", fn=after, depends_on=["broken"]))

    db = Session()
    dag_run = create_dag_run(db, dag, queue)
    run_id = dag_run.id
    db.close()

    dags = {"fail_test": dag}
    while process_one(queue, dags, session_factory=Session, timeout=0):
        pass

    assert ran_downstream is False

    db = Session()
    saved = db.get(DagRunModel, run_id)
    assert saved.status == "failed"
    rows = {t.task_id: t for t in saved.task_runs}
    assert rows["broken"].status == "failed"
    assert "db connection lost" in rows["broken"].error
    assert rows["after"].status == "upstream_failed"
    db.close()
