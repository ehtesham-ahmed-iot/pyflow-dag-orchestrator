import time
from app.dag import DAG

dag = DAG(
    dag_id="sales_report",
    description="Daily sales ETL pipeline",
    schedule="0 9 * * *",
)


@dag.task("fetch_orders")
def fetch_orders(context=None):
    time.sleep(0.08)
    exec_date = context.get("execution_date") if context else None
    if exec_date:
        print(f"Fetching orders from store DB for {exec_date}...")
    else:
        print("Fetching orders from store DB...")
    return {"orders": 120}


@dag.task("fetch_customers")
def fetch_customers():
    time.sleep(0.1)
    print("Fetching customer records...")
    return {"customers": 45}


@dag.task("clean_and_merge", depends_on=["fetch_orders", "fetch_customers"])
def clean_and_merge():
    time.sleep(0.08)
    print("Cleaning and joining orders with customers...")
    return {"rows": 120}


@dag.task("calc_daily_totals", depends_on=["clean_and_merge"], retries=2)
def calc_daily_totals():
    time.sleep(0.07)
    print("Calculating daily revenue totals...")
    return {"total_revenue": 8450.50}


@dag.task("send_summary", depends_on=["calc_daily_totals"])
def send_summary():
    time.sleep(0.05)
    print("Sending daily sales report summary...")
    return "sent"


if __name__ == "__main__":
    dag.validate()
    dag.print_tasks()
