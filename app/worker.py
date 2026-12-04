from concurrent.futures import ThreadPoolExecutor
from contextlib import redirect_stderr, redirect_stdout
import io
import signal
import time
from sqlalchemy.orm import sessionmaker
from app.config import settings
from app.dag import DAG
from app.db import SessionLocal, init_db
from app.models import TaskLogModel, TaskRunModel, TaskStatus, utcnow
from app.queue import RedisTaskQueue
from app.registry import load_dags, sync_dags_to_db
from app.scheduler import enqueue_ready_tasks


def execute_task_job(
    job: dict,
    dags: dict[str, DAG],
    queue,
    session_factory: sessionmaker = SessionLocal,
) -> bool:
    db = session_factory()
    try:
        task_run = db.get(TaskRunModel, job["task_run_id"])
        dag = dags.get(job["dag_id"])
        if task_run is None or dag is None:
            return False

        task = dag.tasks.get(job["task_id"])
        if task is None:
            return False

        task_run.status = TaskStatus.RUNNING.value
        task_run.attempt += 1
        task_run.started_at = task_run.started_at or utcnow()
        db.commit()

        buf = io.StringIO()
        context = {
            "dag_id": dag.dag_id,
            "dag_run_id": job["dag_run_id"],
            "task_id": task.task_id,
            "execution_date": job.get("execution_date"),
            "attempt": task_run.attempt,
        }

        try:
            with redirect_stdout(buf), redirect_stderr(buf):
                task.run(context)

            output = buf.getvalue().strip()
            if output:
                for line in output.splitlines():
                    db.add(
                        TaskLogModel(
                            task_run_id=task_run.id,
                            level="INFO",
                            message=line,
                        )
                    )
            else:
                db.add(
                    TaskLogModel(
                        task_run_id=task_run.id,
                        level="INFO",
                        message=f"Task '{task.task_id}' completed",
                    )
                )

            task_run.status = TaskStatus.SUCCESS.value
            task_run.finished_at = utcnow()
            db.commit()
        except Exception as exc:
            output = buf.getvalue().strip()
            if output:
                for line in output.splitlines():
                    db.add(
                        TaskLogModel(
                            task_run_id=task_run.id,
                            level="INFO",
                            message=line,
                        )
                    )
            db.add(
                TaskLogModel(
                    task_run_id=task_run.id,
                    level="ERROR",
                    message=f"Task '{task.task_id}' failed: {exc}",
                )
            )
            task_run.status = TaskStatus.FAILED.value
            task_run.error = str(exc)
            task_run.finished_at = utcnow()
            db.commit()

        enqueue_ready_tasks(db, job["dag_run_id"], dag, queue)
        return True
    finally:
        db.close()


def process_one(
    queue,
    dags: dict[str, DAG],
    session_factory: sessionmaker = SessionLocal,
    timeout: int = 1,
) -> bool:
    job = queue.pop(timeout=timeout)
    if job is None:
        return False
    return execute_task_job(job, dags, queue, session_factory=session_factory)


def run_worker_forever(max_workers: int = 4) -> None:
    init_db()
    dags = load_dags()
    db = SessionLocal()
    try:
        sync_dags_to_db(db, dags)
    finally:
        db.close()

    queue = RedisTaskQueue(settings.redis_url)
    running = True

    def _stop(_signum, _frame):
        nonlocal running
        running = False

    signal.signal(signal.SIGINT, _stop)
    signal.signal(signal.SIGTERM, _stop)

    print(f"PyFlow worker started (max_workers={max_workers}, dags={list(dags.keys())})")
    with ThreadPoolExecutor(max_workers=max_workers) as pool:
        while running:
            job = queue.pop(timeout=1)
            if job is None:
                continue
            pool.submit(execute_task_job, job, dags, queue, SessionLocal)
            # Reload dags periodically or keep loop responsive
            time.sleep(0.01)


if __name__ == "__main__":
    run_worker_forever()
