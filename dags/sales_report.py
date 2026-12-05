import csv
import json
import math
import os
from pathlib import Path
import time
from app.dag import DAG

DATA_DIR = Path(os.getenv("PYFLOW_DATA_DIR", "data"))

dag = DAG(
    dag_id="sales_report",
    description="Daily sales ETL pipeline",
    schedule="0 9 * * *",
)


def _output_dir() -> Path:
    out_dir = DATA_DIR / "output"
    out_dir.mkdir(parents=True, exist_ok=True)
    return out_dir


def _run_tag(context: dict | None) -> str:
    if not context:
        return "manual"
    run_id = str(context.get("dag_run_id") or "manual")
    exec_date = context.get("execution_date")
    if exec_date:
        day = str(exec_date)[:10].replace(":", "-")
        return f"{day}_{run_id}"
    return run_id


@dag.task("fetch_orders", retries=2, retry_delay=1.0)
def fetch_orders(context=None):
    orders_path = DATA_DIR / "orders.csv"
    if not orders_path.exists():
        raise FileNotFoundError(f"Orders CSV file not found: {orders_path}")

    with orders_path.open("r", encoding="utf-8", newline="") as f:
        rows = list(csv.DictReader(f))

    tag = _run_tag(context)
    staged_path = _output_dir() / f"{tag}_orders.json"
    staged_path.write_text(json.dumps(rows), encoding="utf-8")

    time.sleep(0.05)
    print(f"Fetching orders from {orders_path} ({len(rows)} row(s), run={tag})")
    return {"orders": len(rows), "staged_file": str(staged_path)}


@dag.task("fetch_customers", retries=2, retry_delay=1.0)
def fetch_customers(context=None):
    customers_path = DATA_DIR / "customers.csv"
    if not customers_path.exists():
        raise FileNotFoundError(f"Customers CSV file not found: {customers_path}")

    with customers_path.open("r", encoding="utf-8", newline="") as f:
        rows = list(csv.DictReader(f))

    tag = _run_tag(context)
    staged_path = _output_dir() / f"{tag}_customers.json"
    staged_path.write_text(json.dumps(rows), encoding="utf-8")

    time.sleep(0.05)
    print(f"Fetching customer records from {customers_path} ({len(rows)} row(s))")
    return {"customers": len(rows), "staged_file": str(staged_path)}


@dag.task("clean_and_merge", depends_on=["fetch_orders", "fetch_customers"], retries=2, retry_delay=1.0)
def clean_and_merge(context=None):
    tag = _run_tag(context)
    out_dir = _output_dir()
    orders_rows = json.loads((out_dir / f"{tag}_orders.json").read_text(encoding="utf-8"))
    customer_rows = json.loads(
        (out_dir / f"{tag}_customers.json").read_text(encoding="utf-8")
    )

    customers_by_id = {
        str(c.get("customer_id", "")).strip(): {
            "name": str(c.get("name", "")).strip() or "Unknown",
            "city": str(c.get("city", "")).strip() or "Unknown",
        }
        for c in customer_rows
        if str(c.get("customer_id", "")).strip()
    }

    seen_orders: set[str] = set()
    merged_rows: list[dict] = []
    empty_dropped = 0
    duplicates_dropped = 0

    for row in orders_rows:
        order_id = str(row.get("order_id") or "").strip()
        customer_id = str(row.get("customer_id") or "").strip()
        raw_amount = str(row.get("amount") or "").strip()

        if not order_id and not customer_id and not raw_amount:
            empty_dropped += 1
            continue

        if order_id in seen_orders:
            duplicates_dropped += 1
            continue
        seen_orders.add(order_id)

        try:
            amount = float(raw_amount)
            if not math.isfinite(amount):
                raise ValueError("non-finite")
        except ValueError as exc:
            raise ValueError(
                f"Invalid amount '{raw_amount}' for order_id '{order_id}'"
            ) from exc

        cust = customers_by_id.get(customer_id, {"name": "Unknown", "city": "Unknown"})
        merged_rows.append(
            {
                "order_id": order_id,
                "customer_id": customer_id,
                "customer_name": cust["name"],
                "city": cust["city"],
                "amount": amount,
            }
        )

    merged_path = out_dir / f"{tag}_merged.csv"
    fieldnames = ["order_id", "customer_id", "customer_name", "city", "amount"]
    with merged_path.open("w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(merged_rows)

    time.sleep(0.05)
    print(
        f"Cleaned and merged {len(merged_rows)} order(s) into {merged_path} "
        f"(dropped {empty_dropped} empty, {duplicates_dropped} duplicate)"
    )
    return {"rows": len(merged_rows), "merged_file": str(merged_path)}


@dag.task("calc_daily_totals", depends_on=["clean_and_merge"], retries=2, retry_delay=1.0)
def calc_daily_totals(context=None):
    tag = _run_tag(context)
    out_dir = _output_dir()
    merged_path = out_dir / f"{tag}_merged.csv"

    with merged_path.open("r", encoding="utf-8", newline="") as f:
        rows = list(csv.DictReader(f))

    total_revenue = round(sum(float(r["amount"]) for r in rows), 2)
    order_count = len(rows)

    totals_path = out_dir / f"{tag}_totals.json"
    totals_path.write_text(
        json.dumps(
            {
                "total_revenue": total_revenue,
                "order_count": order_count,
                "merged_file": str(merged_path),
            }
        ),
        encoding="utf-8",
    )

    time.sleep(0.04)
    print(
        f"Calculated daily totals: total_revenue={total_revenue:.2f}, "
        f"order_count={order_count}"
    )
    return {"total_revenue": total_revenue, "order_count": order_count}


@dag.task("send_summary", depends_on=["calc_daily_totals"])
def send_summary(context=None):
    tag = _run_tag(context)
    totals_path = _output_dir() / f"{tag}_totals.json"
    totals = json.loads(totals_path.read_text(encoding="utf-8"))

    total_revenue = float(totals["total_revenue"])
    order_count = int(totals["order_count"])

    time.sleep(0.03)
    print(
        f"Sending daily sales report summary: total_revenue={total_revenue:.2f}, "
        f"order_count={order_count}"
    )
    return {"status": "sent", "total_revenue": total_revenue, "order_count": order_count}


if __name__ == "__main__":
    dag.validate()
    dag.print_tasks()
