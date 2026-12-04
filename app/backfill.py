from datetime import date, datetime, timedelta, timezone
from typing import Union
from sqlalchemy.orm import Session
from app.dag import DAG
from app.models import DagRunModel
from app.scheduler import DagPausedError, create_dag_run, ensure_dag_record

DateInput = Union[str, date, datetime]


def parse_date(value: DateInput) -> date:
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    return date.fromisoformat(value)


def iter_dates(start_date: DateInput, end_date: DateInput) -> list[date]:
    start = parse_date(start_date)
    end = parse_date(end_date)
    if start > end:
        raise ValueError("start_date cannot be after end_date")

    days: list[date] = []
    cur = start
    while cur <= end:
        days.append(cur)
        cur += timedelta(days=1)
    return days


def run_backfill(
    db: Session,
    dag: DAG,
    queue,
    start_date: DateInput,
    end_date: DateInput,
) -> list[DagRunModel]:
    """Create one DAG run per day between start_date and end_date (inclusive)."""
    dates = iter_dates(start_date, end_date)
    dag_row = ensure_dag_record(db, dag)
    if dag_row.is_paused:
        raise DagPausedError(f"DAG '{dag.dag_id}' is paused")

    runs: list[DagRunModel] = []
    for day in dates:
        exec_dt = datetime(day.year, day.month, day.day, tzinfo=timezone.utc)
        run = create_dag_run(
            db=db,
            dag=dag,
            queue=queue,
            trigger_type="backfill",
            execution_date=exec_dt,
        )
        runs.append(run)

    return runs
