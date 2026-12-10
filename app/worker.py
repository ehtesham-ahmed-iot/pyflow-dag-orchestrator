from concurrent.futures import ThreadPoolExecutor
from contextlib import redirect_stderr, redirect_stdout
import io
import signal
import sys
import threading
import time
from typing import Callable, Optional
from sqlalchemy.orm import sessionmaker
from app.alerts import send_failure_alert
from app.config import settings
from app.dag import DAG
from app.db import SessionLocal, init_db
from app.models import TaskLogModel, TaskRunModel, TaskStatus, utcnow
from app.queue import RedisTaskQueue
from app.registry import load_dags, sync_dags_to_db
from app.scheduler import enqueue_ready_tasks


def compute_backoff(base_delay: float, attempt: int) -> float:
    """Exponential backoff formula: base * (2 ^ attempt)."""
    return base_delay * (2**attempt)


class _ThreadLocalStream:
    """Routes stdout/stderr per worker thread so parallel tasks do not mix logs."""

    def __init__(self, fallback):
        self._fallback = fallback
        self._local = threading.local()

    def set_buffer(self, buf: Optional[io.StringIO]) -> None:
        self._local.buf = buf

    def write(self, data: str) -> int:
        buf = getattr(self._local, "buf", None)
        if buf is not None:
            return buf.write(data)
        return self._fallback.write(data)

    def flush(self) -> None:
        buf = getattr(self._local, "buf", None)
        if buf is not None:
            buf.flush()
        else:
            self._fallback.flush()


def execute_task_job(
    job: dict,
    dags: dict[str, DAG],
    queue,
    session_factory: sessionmaker = SessionLocal,
    sleep_fn: Callable[[float], None] = time.sleep,
    alert_fn: Optional[Callable] = None,
) -> bool:
    db = session_factory()
    alert_handler = alert_fn or send_failure_alert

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
        db.add(
            TaskLogModel(
                task_run_id=task_run.id,
                level="INFO",
                message=f"Worker picked up task '{task.task_id}' from the Redis queue; attempt {task_run.attempt}",
            )
        )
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
            if isinstance(sys.stdout, _ThreadLocalStream):
                sys.stdout.set_buffer(buf)
                if isinstance(sys.stderr, _ThreadLocalStream):
                    sys.stderr.set_buffer(buf)
                try:
                    task.run(context)
                finally:
                    sys.stdout.set_buffer(None)
                    if isinstance(sys.stderr, _ThreadLocalStream):
                        sys.stderr.set_buffer(None)
            else:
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
            task_run.error = None
            task_run.finished_at = utcnow()
            db.add(
                TaskLogModel(
                    task_run_id=task_run.id,
                    level="INFO",
                    message=f"Task '{task.task_id}' completed successfully",
                )
            )
            db.commit()

            enqueue_ready_tasks(db, job["dag_run_id"], dag, queue)
            return True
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

            total_allowed = 1 + task_run.max_retries
            if task_run.attempt <= task_run.max_retries:
                delay = compute_backoff(task.retry_delay, task_run.attempt)
                task_run.status = TaskStatus.RETRYING.value
                task_run.error = str(exc)
                db.add(
                    TaskLogModel(
                        task_run_id=task_run.id,
                        level="WARNING",
                        message=(
                            f"Task '{task.task_id}' failed (attempt {task_run.attempt}/"
                            f"{total_allowed}): {exc}. Retrying in {delay:.2f}s"
                        ),
                    )
                )
                db.commit()

                if delay > 0:
                    sleep_fn(delay)
                queue.push(job)
                return True

            # Retries exhausted -> mark failed and fire alert
            db.add(
                TaskLogModel(
                    task_run_id=task_run.id,
                    level="ERROR",
                    message=(
                        f"Task '{task.task_id}' failed permanently after "
                        f"{task_run.attempt} attempt(s): {exc}"
                    ),
                )
            )
            task_run.status = TaskStatus.FAILED.value
            task_run.error = str(exc)
            task_run.finished_at = utcnow()
            db.commit()

            alert_result = alert_handler(
                dag_id=dag.dag_id,
                dag_run_id=job["dag_run_id"],
                task_id=task.task_id,
                attempt=task_run.attempt,
                error=str(exc),
            )
            channels = (
                ", ".join(alert_result.get("channels", ["log"]))
                if isinstance(alert_result, dict)
                else "mock"
            )
            db.add(
                TaskLogModel(
                    task_run_id=task_run.id,
                    level="ERROR",
                    message=(
                        f"ALERT dispatched ({channels}) for "
                        f"{dag.dag_id}.{task.task_id}: {exc}"
                    ),
                )
            )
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
    sleep_fn: Callable[[float], None] = time.sleep,
    alert_fn: Optional[Callable] = None,
) -> bool:
    job = queue.pop(timeout=timeout)
    if job is None:
        return False
    return execute_task_job(
        job,
        dags,
        queue,
        session_factory=session_factory,
        sleep_fn=sleep_fn,
        alert_fn=alert_fn,
    )


def run_worker_forever(
    max_workers: int = 4, stop_event: Optional[threading.Event] = None
) -> None:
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

    if threading.current_thread() is threading.main_thread():
        signal.signal(signal.SIGINT, _stop)
        signal.signal(signal.SIGTERM, _stop)

    if not isinstance(sys.stdout, _ThreadLocalStream):
        sys.stdout = _ThreadLocalStream(sys.stdout)
    if not isinstance(sys.stderr, _ThreadLocalStream):
        sys.stderr = _ThreadLocalStream(sys.stderr)

    print(f"PyFlow worker started (max_workers={max_workers}, dags={list(dags.keys())})")
    with ThreadPoolExecutor(max_workers=max_workers) as pool:
        while running and not (stop_event and stop_event.is_set()):
            job = queue.pop(timeout=1)
            if job is None:
                continue
            pool.submit(execute_task_job, job, dags, queue, SessionLocal)
            time.sleep(0.01)


if __name__ == "__main__":
    run_worker_forever()
