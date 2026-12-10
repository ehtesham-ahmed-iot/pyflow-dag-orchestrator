from datetime import datetime
from typing import Optional
import uuid
from sqlalchemy.orm import Session
from app.dag import DAG
from app.models import (
    DagModel,
    DagRunModel,
    RunStatus,
    TaskLogModel,
    TaskRunModel,
    TaskStatus,
    UPSTREAM_FAILED_STATUS,
    utcnow,
)
from app.resolver import topological_sort


class DagPausedError(RuntimeError):
    """Raised when trying to trigger a paused DAG."""


def ensure_dag_record(db: Session, dag: DAG) -> DagModel:
    row = db.get(DagModel, dag.dag_id)
    if row is None:
        row = DagModel(
            id=dag.dag_id,
            description=dag.description,
            schedule=dag.schedule,
            is_paused=dag.is_paused,
        )
        db.add(row)
        db.flush()
    return row


def pause_dag(db: Session, dag_id: str) -> DagModel:
    row = db.get(DagModel, dag_id)
    if row is None:
        raise ValueError(f"DAG '{dag_id}' not found")
    row.is_paused = True
    db.commit()
    db.refresh(row)
    return row


def resume_dag(db: Session, dag_id: str) -> DagModel:
    row = db.get(DagModel, dag_id)
    if row is None:
        raise ValueError(f"DAG '{dag_id}' not found")
    row.is_paused = False
    db.commit()
    db.refresh(row)
    return row


def create_dag_run(
    db: Session,
    dag: DAG,
    queue,
    trigger_type: str = "manual",
    execution_date: Optional[datetime] = None,
) -> DagRunModel:
    # Validate graph & check for cycles before creating DB rows
    order = topological_sort(dag)
    dag_row = ensure_dag_record(db, dag)
    if dag_row.is_paused:
        raise DagPausedError(f"DAG '{dag.dag_id}' is paused")

    run_id = uuid.uuid4().hex[:12]
    exec_dt = execution_date or utcnow()
    dag_run = DagRunModel(
        id=run_id,
        dag_id=dag.dag_id,
        status=RunStatus.RUNNING.value,
        trigger_type=trigger_type,
        execution_date=exec_dt,
        started_at=utcnow(),
    )
    db.add(dag_run)

    for task_id in order:
        task = dag.tasks[task_id]
        db.add(
            TaskRunModel(
                dag_run_id=run_id,
                task_id=task_id,
                status=TaskStatus.QUEUED.value,
                attempt=0,
                max_retries=task.retries,
            )
        )

    db.commit()
    db.refresh(dag_run)

    task_runs = (
        db.query(TaskRunModel)
        .filter(TaskRunModel.dag_run_id == run_id)
        .all()
    )
    for task_run in task_runs:
        db.add(
            TaskLogModel(
                task_run_id=task_run.id,
                level="INFO",
                message=f"Workflow run started for '{dag.dag_id}'; scheduler is checking dependencies for task '{task_run.task_id}'",
            )
        )
    db.commit()

    enqueue_ready_tasks(db, run_id, dag, queue)
    return dag_run


def enqueue_ready_tasks(db: Session, dag_run_id: str, dag: DAG, queue) -> list[str]:
    """Push tasks whose upstream parents are all 'success' and finalize run status if done."""
    dag_run = db.get(DagRunModel, dag_run_id)
    if dag_run is None:
        return []

    task_rows = (
        db.query(TaskRunModel).filter(TaskRunModel.dag_run_id == dag_run_id).all()
    )
    by_task_id = {row.task_id: row for row in task_rows}

    statuses = {row.status for row in task_rows}

    # Check if all tasks finished successfully
    if task_rows and all(row.status == TaskStatus.SUCCESS.value for row in task_rows):
        dag_run.status = RunStatus.SUCCESS.value
        dag_run.finished_at = utcnow()
        db.commit()
        return []

    # Mark downstream tasks of any failed task as upstream_failed and finish once active ones stop
    if TaskStatus.FAILED.value in statuses or UPSTREAM_FAILED_STATUS in statuses:
        changed = True
        while changed:
            changed = False
            for row in task_rows:
                if row.status != TaskStatus.QUEUED.value or row.attempt > 0:
                    continue
                task_def = dag.tasks.get(row.task_id)
                if task_def is None:
                    continue
                if any(
                    by_task_id[parent_id].status
                    in (TaskStatus.FAILED.value, UPSTREAM_FAILED_STATUS)
                    for parent_id in task_def.depends_on
                ):
                    row.status = UPSTREAM_FAILED_STATUS
                    db.add(
                        TaskLogModel(
                            task_run_id=row.id,
                            level="ERROR",
                            message=f"Task '{row.task_id}' marked upstream_failed because a dependency failed",
                        )
                    )
                    changed = True

        has_active = any(
            row.status in (TaskStatus.RUNNING.value, TaskStatus.RETRYING.value)
            for row in task_rows
        )
        if not has_active:
            dag_run.status = RunStatus.FAILED.value
            dag_run.finished_at = utcnow()
        db.commit()
        return []

    enqueued: list[str] = []
    for row in task_rows:
        if row.status != TaskStatus.QUEUED.value or row.attempt > 0:
            continue

        task_def = dag.tasks.get(row.task_id)
        if task_def is None:
            continue

        parents_done = all(
            by_task_id[parent_id].status == TaskStatus.SUCCESS.value
            for parent_id in task_def.depends_on
        )
        dependency_names = ", ".join(task_def.depends_on) if task_def.depends_on else "none"
        dependency_status = "satisfied" if parents_done else "waiting"
        db.add(
            TaskLogModel(
                task_run_id=row.id,
                level="INFO",
                message=f"Scheduler checked dependencies for task '{row.task_id}': {dependency_names}; status={dependency_status}",
            )
        )
        if parents_done and queue.claim_task(dag_run_id, row.task_id):
            queue.push(
                {
                    "dag_run_id": dag_run_id,
                    "dag_id": dag.dag_id,
                    "task_id": row.task_id,
                    "task_run_id": row.id,
                    "execution_date": (
                        dag_run.execution_date.isoformat()
                        if dag_run.execution_date
                        else None
                    ),
                }
            )
            db.add(
                TaskLogModel(
                    task_run_id=row.id,
                    level="INFO",
                    message=f"Task '{row.task_id}' entered the Redis task queue",
                )
            )
            enqueued.append(row.task_id)

    db.commit()
    return enqueued
