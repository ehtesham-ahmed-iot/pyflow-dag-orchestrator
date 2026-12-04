import time
from app.dag import DAG

dag = DAG(
    dag_id="daily_metrics",
    description="Aggregate product usage metrics",
    schedule="0 1 * * *",
)


@dag.task("collect_events")
def collect_events():
    time.sleep(0.06)
    print("Collected 4,200 user events")
    return {"events": 4200}


@dag.task("aggregate_sessions", depends_on=["collect_events"])
def aggregate_sessions():
    time.sleep(0.08)
    print("Aggregated 890 active sessions")
    return {"sessions": 890}


@dag.task("publish_dashboard", depends_on=["aggregate_sessions"])
def publish_dashboard():
    time.sleep(0.05)
    print("Published metrics snapshot")
    return "published"
