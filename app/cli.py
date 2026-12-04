import argparse
import os
import sys
import time
import httpx


def _default_api_url() -> str:
    return os.getenv("PYFLOW_API_URL", "http://localhost:8000")


def _request(client: httpx.Client, method: str, path: str, **kwargs) -> dict:
    resp = client.request(method, path, **kwargs)
    if resp.status_code >= 400:
        try:
            detail = resp.json().get("detail", resp.text)
        except Exception:
            detail = resp.text
        raise SystemExit(f"Error ({resp.status_code}): {detail}")
    return resp.json()


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="pyflow", description="PyFlow Orchestrator CLI"
    )
    parser.add_argument(
        "--api-url",
        default=_default_api_url(),
        help="PyFlow API base URL (default: PYFLOW_API_URL or http://localhost:8000)",
    )

    sub = parser.add_subparsers(dest="command", required=True)

    sub.add_parser("list", help="List available DAGs")

    p_trig = sub.add_parser("trigger", help="Trigger a DAG run")
    p_trig.add_argument("dag_id", help="DAG ID to trigger")
    p_trig.add_argument(
        "--watch", action="store_true", help="Poll until the run finishes"
    )

    p_status = sub.add_parser("status", help="Show status of a DAG run")
    p_status.add_argument("run_id", help="Run ID to inspect")

    p_logs = sub.add_parser("logs", help="Show logs for a DAG run")
    p_logs.add_argument("run_id", help="Run ID")
    p_logs.add_argument("--task", dest="task_id", default=None, help="Filter by task ID")

    p_pause = sub.add_parser("pause", help="Pause a DAG")
    p_pause.add_argument("dag_id", help="DAG ID")

    p_resume = sub.add_parser("resume", help="Resume a paused DAG")
    p_resume.add_argument("dag_id", help="DAG ID")

    p_bf = sub.add_parser("backfill", help="Run historical backfill for a date range")
    p_bf.add_argument("dag_id", help="DAG ID")
    p_bf.add_argument("--start", required=True, help="Start date (YYYY-MM-DD)")
    p_bf.add_argument("--end", required=True, help="End date (YYYY-MM-DD)")

    p_runs = sub.add_parser("runs", help="List recent runs")
    p_runs.add_argument("dag_id", nargs="?", default=None, help="Optional DAG ID filter")

    return parser


def _print_status(data: dict) -> None:
    print(f"Run {data['run_id']}  dag={data['dag_id']}  status={data['status']}")
    if data.get("duration_seconds") is not None:
        print(f"Duration: {data['duration_seconds']}s")
    for t in data.get("tasks", []):
        print(f"  - {t['task_id']:20s} {t['status']:10s} attempt={t['attempt']}")


def main(argv=None, client: httpx.Client | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)

    owns_client = client is None
    if client is None:
        client = httpx.Client(base_url=args.api_url, timeout=15.0)

    try:
        if args.command == "list":
            data = _request(client, "GET", "/dags")
            for d in data["dags"]:
                state = "PAUSED" if d["is_paused"] else "ACTIVE"
                print(f"{d['dag_id']:20s} [{state}] tasks={d['task_count']}")

        elif args.command == "trigger":
            data = _request(client, "POST", f"/dags/{args.dag_id}/trigger")
            print(f"Triggered run: {data['run_id']} (status={data['status']})")
            if args.watch:
                while data["status"] in ("queued", "running"):
                    time.sleep(0.5)
                    data = _request(client, "GET", f"/runs/{data['run_id']}")
                _print_status(data)

        elif args.command == "status":
            data = _request(client, "GET", f"/runs/{args.run_id}")
            _print_status(data)

        elif args.command == "logs":
            params = {"task_id": args.task_id} if args.task_id else {}
            data = _request(client, "GET", f"/runs/{args.run_id}/logs", params=params)
            for entry in data["logs"]:
                print(f"[{entry['level']}] {entry['task_id']}: {entry['message']}")

        elif args.command == "pause":
            data = _request(client, "POST", f"/dags/{args.dag_id}/pause")
            print(f"DAG '{data['dag_id']}' paused={data['is_paused']}")

        elif args.command == "resume":
            data = _request(client, "POST", f"/dags/{args.dag_id}/resume")
            print(f"DAG '{data['dag_id']}' paused={data['is_paused']}")

        elif args.command == "backfill":
            data = _request(
                client,
                "POST",
                f"/dags/{args.dag_id}/backfill",
                json={"start_date": args.start, "end_date": args.end},
            )
            print(f"Created {data['count']} backfill run(s) for '{data['dag_id']}':")
            for r in data["runs"]:
                print(f"  - {r['run_id']}  date={r['execution_date']}  status={r['status']}")

        elif args.command == "runs":
            params = {"dag_id": args.dag_id} if args.dag_id else {}
            data = _request(client, "GET", "/runs", params=params)
            for r in data["runs"]:
                print(
                    f"{r['run_id']}  {r['dag_id']:18s} {r['status']:10s} {r['trigger_type']}"
                )
    finally:
        if owns_client:
            client.close()

    return 0


if __name__ == "__main__":
    sys.exit(main())
