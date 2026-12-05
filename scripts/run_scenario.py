import argparse
import os
from pathlib import Path
import re
import shutil
import sys
import time
import httpx

ROOT_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT_DIR / "data"
SAMPLES_DIR = DATA_DIR / "samples"
ORDERS_FILE = DATA_DIR / "orders.csv"

SCENARIOS = {
    "good": SAMPLES_DIR / "orders_good.csv",
    "changed": SAMPLES_DIR / "orders_changed.csv",
    "bad_amount": SAMPLES_DIR / "orders_bad_amount.csv",
    "duplicates": SAMPLES_DIR / "orders_duplicates.csv",
    "empty": SAMPLES_DIR / "orders_empty.csv",
    "missing_file": None,
}


def prepare_scenario(scenario: str) -> None:
    if scenario not in SCENARIOS:
        valid = ", ".join(SCENARIOS.keys())
        raise SystemExit(f"Unknown scenario '{scenario}'. Choose from: {valid}")

    src = SCENARIOS[scenario]
    if src is None:
        if ORDERS_FILE.exists():
            ORDERS_FILE.unlink()
        print(f"Prepared scenario '{scenario}': removed {ORDERS_FILE}")
        return

    if not src.exists():
        raise SystemExit(f"Sample file not found: {src}")

    shutil.copyfile(src, ORDERS_FILE)
    print(f"Prepared scenario '{scenario}': copied {src.name} -> {ORDERS_FILE}")


def extract_revenue(logs: list[dict]) -> str:
    for entry in reversed(logs):
        match = re.search(r"total_revenue=([0-9]+(?:\.[0-9]+)?)", entry.get("message", ""))
        if match:
            return match.group(1)
    return "N/A"


def has_alert(logs: list[dict]) -> bool:
    return any("ALERT dispatched" in entry.get("message", "") for entry in logs)


def run_scenario(scenario: str, api_url: str, timeout_s: float) -> int:
    prepare_scenario(scenario)

    with httpx.Client(base_url=api_url, timeout=15.0) as client:
        resp = client.post("/dags/sales_report/trigger")
        if resp.status_code >= 400:
            raise SystemExit(f"Trigger failed ({resp.status_code}): {resp.text}")

        run = resp.json()
        run_id = run["run_id"]
        print(f"Triggered sales_report run: {run_id}")

        deadline = time.monotonic() + timeout_s
        while run["status"] in ("queued", "running"):
            if time.monotonic() > deadline:
                raise SystemExit(f"Timed out waiting for run {run_id} after {timeout_s}s")
            time.sleep(0.5)
            run = client.get(f"/runs/{run_id}").json()

        logs = client.get(f"/runs/{run_id}/logs").json().get("logs", [])

    revenue = extract_revenue(logs)
    alert_recorded = has_alert(logs)

    print("-" * 50)
    print(f"Scenario:       {scenario}")
    print(f"Run ID:         {run_id}")
    print(f"Run Status:     {run['status'].upper()}")
    print(f"Total Revenue:  {revenue}")
    print(f"Alert Recorded: {'YES' if alert_recorded else 'NO'}")
    print("Task Attempts:")
    for t in run.get("tasks", []):
        err = f" | error={t['error']}" if t.get("error") else ""
        print(f"  - {t['task_id']:18s} status={t['status']:16s} attempts={t['attempt']}{err}")

    return 0


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(
        description="Run a demo CSV scenario against the sales_report DAG."
    )
    parser.add_argument(
        "scenario",
        choices=list(SCENARIOS.keys()),
        help="Scenario name to run",
    )
    parser.add_argument(
        "--api-url",
        default=os.getenv("PYFLOW_API_URL", "http://localhost:8000"),
        help="PyFlow API URL (default: http://localhost:8000)",
    )
    parser.add_argument(
        "--timeout",
        type=float,
        default=45.0,
        help="Max seconds to wait for run completion",
    )
    args = parser.parse_args(argv)
    return run_scenario(args.scenario, args.api_url, args.timeout)


if __name__ == "__main__":
    sys.exit(main())
