import csv
from datetime import datetime
import os
from pathlib import Path
import shutil
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.orm import Session
from app.backfill import run_backfill
from app.config import settings
from app.dag import DAG, Task
from app.db import get_db
from app.models import DagModel, DagRunModel, TaskLogModel, TaskRunModel
from app.queue import RedisTaskQueue
from app.resolver import CycleError, execution_layers
from app.schemas import BackfillInput, DagCreateInput, TriggerInput
from app.scheduler import DagPausedError, create_dag_run, pause_dag, resume_dag

router = APIRouter()


def get_queue():
    return RedisTaskQueue(settings.redis_url)


def get_dag_registry(request: Request) -> dict[str, DAG]:
    if not hasattr(request.app.state, "dags"):
        request.app.state.dags = {}
    return request.app.state.dags


def _duration_seconds(
    start: Optional[datetime], end: Optional[datetime]
) -> Optional[float]:
    if start is None or end is None:
        return None
    return round((end - start).total_seconds(), 3)


def _serialize_run(run: DagRunModel, include_tasks: bool = False) -> dict:
    data = {
        "run_id": run.id,
        "dag_id": run.dag_id,
        "status": run.status,
        "trigger_type": run.trigger_type,
        "execution_date": run.execution_date.isoformat() if run.execution_date else None,
        "started_at": run.started_at.isoformat() if run.started_at else None,
        "finished_at": run.finished_at.isoformat() if run.finished_at else None,
        "duration_seconds": _duration_seconds(run.started_at, run.finished_at),
    }
    if include_tasks:
        tasks = sorted(run.task_runs, key=lambda t: t.id)
        data["tasks"] = [
            {
                "id": t.id,
                "task_id": t.task_id,
                "status": t.status,
                "attempt": t.attempt,
                "max_retries": t.max_retries,
                "error": t.error,
                "started_at": t.started_at.isoformat() if t.started_at else None,
                "finished_at": t.finished_at.isoformat() if t.finished_at else None,
                "duration_seconds": _duration_seconds(t.started_at, t.finished_at),
            }
            for t in tasks
        ]
    return data


@router.get("/dags")
def list_dags(
    request: Request,
    db: Session = Depends(get_db),
):
    dags = get_dag_registry(request)
    db_rows = {row.id: row for row in db.query(DagModel).all()}

    items = []
    for dag_id, dag in sorted(dags.items()):
        db_row = db_rows.get(dag_id)
        latest = (
            db.query(DagRunModel)
            .filter(DagRunModel.dag_id == dag_id)
            .order_by(DagRunModel.created_at.desc())
            .first()
        )
        items.append(
            {
                "dag_id": dag.dag_id,
                "description": dag.description,
                "schedule": dag.schedule,
                "is_paused": db_row.is_paused if db_row else dag.is_paused,
                "task_count": len(dag.tasks),
                "layers": execution_layers(dag),
                "latest_run": _serialize_run(latest) if latest else None,
            }
        )
    return {"dags": items}


@router.get("/dags/{dag_id}")
def get_dag(dag_id: str, request: Request, db: Session = Depends(get_db)):
    dags = get_dag_registry(request)
    dag = dags.get(dag_id)
    if dag is None:
        raise HTTPException(status_code=404, detail=f"DAG '{dag_id}' not found")

    db_row = db.get(DagModel, dag_id)
    runs = (
        db.query(DagRunModel)
        .filter(DagRunModel.dag_id == dag_id)
        .order_by(DagRunModel.created_at.desc())
        .limit(25)
        .all()
    )
    return {
        "dag_id": dag.dag_id,
        "description": dag.description,
        "schedule": dag.schedule,
        "is_paused": db_row.is_paused if db_row else dag.is_paused,
        "layers": execution_layers(dag),
        "tasks": [
            {
                "task_id": t.task_id,
                "depends_on": t.depends_on,
                "retries": t.retries,
                "retry_delay": t.retry_delay,
            }
            for t in dag.tasks.values()
        ],
        "runs": [_serialize_run(r) for r in runs],
    }


@router.post("/dags", status_code=status.HTTP_201_CREATED)
def register_dag(
    body: DagCreateInput,
    request: Request,
    db: Session = Depends(get_db),
):
    dags = get_dag_registry(request)
    dag = DAG(dag_id=body.dag_id, description=body.description, schedule=body.schedule)

    for item in body.tasks:
        msg = item.message or f"Running task {item.task_id}"

        def _make_fn(text: str):
            return lambda: print(text)

        dag.add_task(
            Task(
                task_id=item.task_id,
                fn=_make_fn(msg),
                depends_on=item.depends_on,
                retries=item.retries,
                retry_delay=item.retry_delay,
            )
        )

    try:
        layers = execution_layers(dag)
    except (CycleError, ValueError) as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    dags[dag.dag_id] = dag
    row = db.get(DagModel, dag.dag_id)
    if row is None:
        row = DagModel(
            id=dag.dag_id,
            description=dag.description,
            schedule=dag.schedule,
            is_paused=False,
        )
        db.add(row)
    else:
        row.description = dag.description
        row.schedule = dag.schedule
    db.commit()

    return {
        "dag_id": dag.dag_id,
        "task_count": len(dag.tasks),
        "layers": layers,
    }


@router.post("/dags/{dag_id}/trigger", status_code=status.HTTP_201_CREATED)
def trigger_dag(
    dag_id: str,
    request: Request,
    body: Optional[TriggerInput] = None,
    db: Session = Depends(get_db),
    queue=Depends(get_queue),
):
    dag = get_dag_registry(request).get(dag_id)
    if dag is None:
        raise HTTPException(status_code=404, detail=f"DAG '{dag_id}' not found")

    exec_dt = body.execution_date if body else None
    try:
        run = create_dag_run(db, dag, queue, trigger_type="manual", execution_date=exec_dt)
    except DagPausedError as exc:
        raise HTTPException(status_code=409, detail=str(exc))
    except (CycleError, ValueError) as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    return _serialize_run(run, include_tasks=True)


@router.post("/dags/{dag_id}/pause")
def pause_dag_endpoint(dag_id: str, request: Request, db: Session = Depends(get_db)):
    if dag_id not in get_dag_registry(request):
        raise HTTPException(status_code=404, detail=f"DAG '{dag_id}' not found")
    try:
        row = pause_dag(db, dag_id)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    return {"dag_id": row.id, "is_paused": row.is_paused}


@router.post("/dags/{dag_id}/resume")
def resume_dag_endpoint(dag_id: str, request: Request, db: Session = Depends(get_db)):
    if dag_id not in get_dag_registry(request):
        raise HTTPException(status_code=404, detail=f"DAG '{dag_id}' not found")
    try:
        row = resume_dag(db, dag_id)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    return {"dag_id": row.id, "is_paused": row.is_paused}


@router.post("/dags/{dag_id}/backfill", status_code=status.HTTP_201_CREATED)
def backfill_dag_endpoint(
    dag_id: str,
    body: BackfillInput,
    request: Request,
    db: Session = Depends(get_db),
    queue=Depends(get_queue),
):
    dag = get_dag_registry(request).get(dag_id)
    if dag is None:
        raise HTTPException(status_code=404, detail=f"DAG '{dag_id}' not found")

    try:
        runs = run_backfill(db, dag, queue, body.start_date, body.end_date)
    except DagPausedError as exc:
        raise HTTPException(status_code=409, detail=str(exc))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    return {
        "dag_id": dag_id,
        "count": len(runs),
        "runs": [_serialize_run(r) for r in runs],
    }


@router.get("/runs")
def list_runs(
    dag_id: Optional[str] = None,
    limit: int = 30,
    db: Session = Depends(get_db),
):
    query = db.query(DagRunModel)
    if dag_id:
        query = query.filter(DagRunModel.dag_id == dag_id)
    runs = query.order_by(DagRunModel.created_at.desc()).limit(limit).all()
    return {"runs": [_serialize_run(r, include_tasks=True) for r in runs]}


@router.get("/runs/{run_id}")
def get_run_status(run_id: str, db: Session = Depends(get_db)):
    run = db.get(DagRunModel, run_id)
    if run is None:
        raise HTTPException(status_code=404, detail=f"Run '{run_id}' not found")
    return _serialize_run(run, include_tasks=True)


@router.get("/runs/{run_id}/logs")
def get_run_logs(
    run_id: str,
    task_id: Optional[str] = None,
    db: Session = Depends(get_db),
):
    run = db.get(DagRunModel, run_id)
    if run is None:
        raise HTTPException(status_code=404, detail=f"Run '{run_id}' not found")

    query = (
        db.query(TaskLogModel, TaskRunModel.task_id)
        .join(TaskRunModel, TaskLogModel.task_run_id == TaskRunModel.id)
        .filter(TaskRunModel.dag_run_id == run_id)
    )
    if task_id:
        query = query.filter(TaskRunModel.task_id == task_id)

    rows = query.order_by(TaskLogModel.created_at.asc(), TaskLogModel.id.asc()).all()
    return {
        "run_id": run_id,
        "logs": [
            {
                "id": log.id,
                "task_id": t_id,
                "level": log.level,
                "message": log.message,
                "created_at": log.created_at.isoformat() if log.created_at else None,
            }
            for log, t_id in rows
        ],
    }


@router.get("/metrics")
def get_metrics(request: Request, db: Session = Depends(get_db)):
    dags = get_dag_registry(request)
    runs = db.query(DagRunModel).all()
    task_rows = db.query(TaskRunModel).all()

    durations = [
        _duration_seconds(r.started_at, r.finished_at)
        for r in runs
        if r.started_at and r.finished_at
    ]
    avg_run_duration = (
        round(sum(durations) / len(durations), 3) if durations else 0.0
    )

    by_task: dict[str, list[float]] = {}
    for t in task_rows:
        dur = _duration_seconds(t.started_at, t.finished_at)
        if dur is not None:
            by_task.setdefault(t.task_id, []).append(dur)

    task_metrics = [
        {
            "task_id": tid,
            "runs": len(vals),
            "avg_duration_seconds": round(sum(vals) / len(vals), 3),
            "max_duration_seconds": round(max(vals), 3),
        }
        for tid, vals in sorted(by_task.items())
    ]

    return {
        "total_dags": len(dags),
        "total_runs": len(runs),
        "success_runs": sum(1 for r in runs if r.status == "success"),
        "failed_runs": sum(1 for r in runs if r.status == "failed"),
        "running_runs": sum(1 for r in runs if r.status == "running"),
        "avg_run_duration_seconds": avg_run_duration,
        "task_metrics": task_metrics,
    }


def _is_demo_mode() -> bool:
    env_val = os.getenv("DEMO_MODE")
    if env_val is not None:
        return env_val.lower() in ("1", "true", "yes")
    return settings.demo_mode


def _data_dir() -> Path:
    return Path(os.getenv("PYFLOW_DATA_DIR", settings.data_dir))


def _resolve_sample_path(name: str) -> Path:
    if (
        not name
        or "\x00" in name
        or "/" in name
        or "\\" in name
        or ".." in name
        or not name.lower().endswith(".csv")
        or Path(name).name != name
    ):
        raise HTTPException(status_code=400, detail="Invalid sample file name")

    samples_dir = (_data_dir() / "samples").resolve()
    target = (samples_dir / name).resolve()
    if target.parent != samples_dir:
        raise HTTPException(status_code=400, detail="Invalid sample file path")
    if not target.is_file():
        raise HTTPException(status_code=404, detail=f"Sample '{name}' not found")
    return target


@router.get("/samples")
def list_samples():
    samples_dir = _data_dir() / "samples"
    items = []
    if samples_dir.is_dir():
        for file_path in sorted(samples_dir.glob("*.csv")):
            if not file_path.is_file():
                continue
            with file_path.open("r", encoding="utf-8", newline="") as f:
                total_lines = sum(1 for _ in csv.reader(f))
            items.append(
                {
                    "name": file_path.name,
                    "row_count": max(0, total_lines - 1),
                    "size_bytes": file_path.stat().st_size,
                }
            )
    return {"demo_mode": _is_demo_mode(), "samples": items}


@router.get("/samples/{name:path}")
def preview_sample(name: str):
    target = _resolve_sample_path(name)
    with target.open("r", encoding="utf-8", newline="") as f:
        reader = csv.DictReader(f)
        columns = list(reader.fieldnames or [])
        preview_rows: list[dict] = []
        total_rows = 0
        for row in reader:
            total_rows += 1
            if len(preview_rows) < 50:
                preview_rows.append(dict(row))

    return {
        "name": target.name,
        "size_bytes": target.stat().st_size,
        "columns": columns,
        "total_rows": total_rows,
        "rows": preview_rows,
    }


@router.post("/samples/{name:path}/run", status_code=status.HTTP_201_CREATED)
def run_sample_scenario(
    name: str,
    request: Request,
    db: Session = Depends(get_db),
    queue=Depends(get_queue),
):
    if not _is_demo_mode():
        raise HTTPException(
            status_code=403, detail="Running samples requires DEMO_MODE=true"
        )

    target = _resolve_sample_path(name)
    dag = get_dag_registry(request).get("sales_report")
    if dag is None:
        raise HTTPException(status_code=404, detail="DAG 'sales_report' not found")

    orders_dest = _data_dir() / "orders.csv"
    orders_dest.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(target, orders_dest)

    try:
        run = create_dag_run(db, dag, queue, trigger_type="manual")
    except DagPausedError as exc:
        raise HTTPException(status_code=409, detail=str(exc))
    except (CycleError, ValueError) as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    return {
        "sample": target.name,
        "run": _serialize_run(run, include_tasks=True),
    }
