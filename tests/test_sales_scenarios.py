import json
from pathlib import Path
import shutil
from sqlalchemy.orm import sessionmaker
from app.db import init_db, make_engine
from app.models import DagRunModel, TaskLogModel
from app.queue import MemoryTaskQueue
from app.scheduler import create_dag_run
from app.worker import process_one
from dags import sales_report
from scripts import run_scenario as scenario_cli

SAMPLES_DIR = Path("data/samples")
CUSTOMERS_SRC = Path("data/customers.csv")


def _make_session_factory():
    engine = make_engine("sqlite:///:memory:")
    init_db(engine)
    return sessionmaker(autocommit=False, autoflush=False, bind=engine)


def _prepare_data_dir(tmp_path: Path, sample_name: str | None) -> Path:
    shutil.copyfile(CUSTOMERS_SRC, tmp_path / "customers.csv")
    if sample_name is not None:
        shutil.copyfile(SAMPLES_DIR / sample_name, tmp_path / "orders.csv")
    return tmp_path


def _run_sales_dag(
    tmp_path: Path,
    monkeypatch,
    sample_name: str | None,
    sleep_fn=None,
    alert_fn=None,
):
    _prepare_data_dir(tmp_path, sample_name)
    monkeypatch.setattr(sales_report, "DATA_DIR", tmp_path)

    Session = _make_session_factory()
    queue = MemoryTaskQueue()

    db = Session()
    dag_run = create_dag_run(db, sales_report.dag, queue)
    run_id = dag_run.id
    db.close()

    dags = {"sales_report": sales_report.dag}
    while process_one(
        queue,
        dags,
        session_factory=Session,
        timeout=0,
        sleep_fn=sleep_fn or (lambda _d: None),
        alert_fn=alert_fn,
    ):
        pass

    db = Session()
    saved = db.get(DagRunModel, run_id)
    tasks = {t.task_id: t for t in saved.task_runs}
    logs = (
        db.query(TaskLogModel)
        .filter(TaskLogModel.task_run_id.in_([t.id for t in saved.task_runs]))
        .all()
    )
    status = saved.status
    db.close()
    return run_id, status, tasks, logs


def test_good_orders_scenario(tmp_path, monkeypatch):
    run_id, status, tasks, logs = _run_sales_dag(
        tmp_path, monkeypatch, "orders_good.csv"
    )
    assert status == "success"
    assert all(t.status == "success" for t in tasks.values())

    totals_files = list((tmp_path / "output").glob(f"*{run_id}_totals.json"))
    assert len(totals_files) == 1
    totals = json.loads(totals_files[0].read_text(encoding="utf-8"))
    assert totals["total_revenue"] == 1000.0
    assert totals["order_count"] == 3

    messages = "\n".join(l.message for l in logs)
    assert "total_revenue=1000.00" in messages
    assert "order_count=3" in messages


def test_changed_orders_scenario(tmp_path, monkeypatch):
    run_id, status, tasks, logs = _run_sales_dag(
        tmp_path, monkeypatch, "orders_changed.csv"
    )
    assert status == "success"
    assert all(t.status == "success" for t in tasks.values())

    totals_files = list((tmp_path / "output").glob(f"*{run_id}_totals.json"))
    totals = json.loads(totals_files[0].read_text(encoding="utf-8"))
    assert totals["total_revenue"] == 1400.0
    assert totals["order_count"] == 4


def test_bad_amount_retries_alerts_and_marks_upstream_failed(tmp_path, monkeypatch):
    delays = []
    alerts = []
    _run_id, status, tasks, logs = _run_sales_dag(
        tmp_path,
        monkeypatch,
        "orders_bad_amount.csv",
        sleep_fn=lambda d: delays.append(d),
        alert_fn=lambda **kw: alerts.append(kw) or {"channels": ["mock"]},
    )

    assert status == "failed"
    assert tasks["fetch_orders"].status == "success"
    assert tasks["fetch_customers"].status == "success"

    clean = tasks["clean_and_merge"]
    assert clean.status == "failed"
    assert clean.attempt == 3
    assert "O102" in clean.error
    assert "abc" in clean.error
    assert delays == [2.0, 4.0]

    assert tasks["calc_daily_totals"].status == "upstream_failed"
    assert tasks["calc_daily_totals"].attempt == 0
    assert tasks["send_summary"].status == "upstream_failed"
    assert tasks["send_summary"].attempt == 0

    assert len(alerts) == 1
    assert alerts[0]["task_id"] == "clean_and_merge"
    assert alerts[0]["attempt"] == 3
    assert any("ALERT dispatched" in l.message for l in logs)


def test_duplicate_orders_dropped_cleanly(tmp_path, monkeypatch):
    run_id, status, tasks, _logs = _run_sales_dag(
        tmp_path, monkeypatch, "orders_duplicates.csv"
    )
    assert status == "success"
    assert all(t.status == "success" for t in tasks.values())

    totals_files = list((tmp_path / "output").glob(f"*{run_id}_totals.json"))
    totals = json.loads(totals_files[0].read_text(encoding="utf-8"))
    assert totals["total_revenue"] == 1000.0
    assert totals["order_count"] == 3


def test_empty_orders_csv_handles_zero_rows(tmp_path, monkeypatch):
    run_id, status, tasks, logs = _run_sales_dag(
        tmp_path, monkeypatch, "orders_empty.csv"
    )
    assert status == "success"
    assert all(t.status == "success" for t in tasks.values())

    totals_files = list((tmp_path / "output").glob(f"*{run_id}_totals.json"))
    totals = json.loads(totals_files[0].read_text(encoding="utf-8"))
    assert totals["total_revenue"] == 0.0
    assert totals["order_count"] == 0
    assert any("total_revenue=0.00" in l.message for l in logs)


def test_missing_orders_file_fails_with_retries_and_alert(tmp_path, monkeypatch):
    delays = []
    alerts = []
    _run_id, status, tasks, logs = _run_sales_dag(
        tmp_path,
        monkeypatch,
        None,
        sleep_fn=lambda d: delays.append(d),
        alert_fn=lambda **kw: alerts.append(kw) or {"channels": ["mock"]},
    )

    assert status == "failed"
    fetch = tasks["fetch_orders"]
    assert fetch.status == "failed"
    assert fetch.attempt == 3
    assert "not found" in fetch.error.lower()
    assert delays == [2.0, 4.0]

    assert tasks["clean_and_merge"].status == "upstream_failed"
    assert tasks["calc_daily_totals"].status == "upstream_failed"
    assert tasks["send_summary"].status == "upstream_failed"

    assert len(alerts) == 1
    assert alerts[0]["task_id"] == "fetch_orders"
    assert any("ALERT dispatched" in l.message for l in logs)


def test_per_run_output_files_do_not_overwrite_each_other(tmp_path, monkeypatch):
    run1, status1, _, _ = _run_sales_dag(tmp_path, monkeypatch, "orders_good.csv")
    run2, status2, _, _ = _run_sales_dag(tmp_path, monkeypatch, "orders_changed.csv")

    assert status1 == "success"
    assert status2 == "success"
    assert run1 != run2

    merged_files = list((tmp_path / "output").glob("*_merged.csv"))
    assert len(merged_files) == 2

    t1 = json.loads(list((tmp_path / "output").glob(f"*{run1}_totals.json"))[0].read_text())
    t2 = json.loads(list((tmp_path / "output").glob(f"*{run2}_totals.json"))[0].read_text())
    assert t1["total_revenue"] == 1000.0
    assert t2["total_revenue"] == 1400.0


def test_run_scenario_script_helpers(tmp_path, monkeypatch):
    target_orders = tmp_path / "orders.csv"
    monkeypatch.setattr(scenario_cli, "ORDERS_FILE", target_orders)

    scenario_cli.prepare_scenario("good")
    assert target_orders.exists()
    assert "500" in target_orders.read_text(encoding="utf-8")

    scenario_cli.prepare_scenario("missing_file")
    assert not target_orders.exists()

    logs = [
        {"message": "Sending daily sales report summary: total_revenue=1400.00, order_count=4"},
        {"message": "ALERT dispatched (log) for sales_report.clean_and_merge: boom"},
    ]
    assert scenario_cli.extract_revenue(logs) == "1400.00"
    assert scenario_cli.has_alert(logs) is True
