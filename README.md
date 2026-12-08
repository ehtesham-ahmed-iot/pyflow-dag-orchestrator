# PyFlow Orchestrator

A lightweight Python workflow orchestration platform for defining data pipelines as DAGs, executing tasks concurrently with Redis and PostgreSQL, handling retries and alerts, running historical backfills, and monitoring runs from a React console or CLI.

## Features

- **Python DAGs**: Define tasks with `@dag.task(...)` or `Task(...)` and express dependencies via `depends_on`.
- **Topological Resolution**: Kahn's algorithm validates graphs, rejects cycles (`CycleError`), and groups independent tasks into parallel waves.
- **Distributed Queue & Workers**: FastAPI scheduler pushes ready tasks to Redis; a multi-threaded worker pool executes parallel branches concurrently and records run state and logs in PostgreSQL.
- **Retries, Alerts & Pause/Resume**: Exponential backoff (`base * 2^attempt`), failure alerts via logs/Slack webhook/SMTP email, and per-DAG pause/resume controls.
- **Historical Backfills**: Re-run a DAG across any date range (`start_date` to `end_date`), creating one tracked run per day.
- **Operations Console & CLI**: React dashboard (DAG list, live status colors, Gantt timeline, task logs, duration metrics) plus the `pyflow` CLI.

## Architecture

```text
+------------------+       HTTP / JSON       +-------------------+
|  React Console   | <---------------------> |    FastAPI API    |
|  (port 5173)     |                         |    (port 8000)    |
+------------------+                         +---------+---------+
                                                       |
+------------------+       HTTP / JSON                 | reads/writes
|    pyflow CLI    | ----------------------------------+
+------------------+                                   |
                                                       v
                  +--------------+             +---------------+
                  |    Redis     | <---------> |  PostgreSQL   |
                  | (task queue) |             | (state & logs)|
                  +------+-------+             +-------^-------+
                         |                             |
                         | pops jobs                   | updates status & logs
                         v                             |
                  +------------------------------------+--+
                  |         PyFlow Worker Pool            |
                  |     (ThreadPoolExecutor, 4 workers)   |
                  +---------------------------------------+
```

See [docs/architecture.md](docs/architecture.md) for Mermaid diagrams, database schema, and API details.

## Quick Start (Docker)

1. Clone the repository and move into the folder:
   ```bash
   cd "capston project"
   ```
2. (Optional) Copy `.env.example` to `.env` if you want to configure Slack webhook or SMTP alerts:
   ```bash
   cp .env.example .env
   ```
3. Start all services (`api`, `worker`, `frontend`, `postgres`, `redis`):
   ```bash
   docker compose up --build
   ```
4. Open the apps:
   - **Operations Console**: http://localhost:5173
   - **API & Swagger Docs**: http://localhost:8000/docs

## Writing a DAG

Create a Python file inside `dags/`:

```python
from app.dag import DAG

dag = DAG(dag_id="example_etl", description="Sample pipeline")

@dag.task("extract_a")
def extract_a():
    print("Extracting source A")

@dag.task("extract_b")
def extract_b():
    print("Extracting source B")

@dag.task("merge", depends_on=["extract_a", "extract_b"], retries=2)
def merge():
    print("Merging A and B")
```

Run a quick check on the sample `sales_report` DAG:
```bash
docker compose exec api python -m dags.sales_report
```

## Demo Scenarios

The `sales_report` DAG reads `data/orders.csv` and `data/customers.csv`, validates and merges rows into per-run files under `data/output/`, calculates total revenue and order count, and logs the summary.

Use `scripts/run_scenario.py` to switch sample files in `data/samples/`, trigger `sales_report` via the REST API, wait for completion, and print the status, task attempts, total revenue, and alert status:

| Scenario | Command | Expected Result |
| --- | --- | --- |
| `good` | `python scripts/run_scenario.py good` | Run `SUCCESS`, 3 orders, total revenue `1000.00`, no alert |
| `changed` | `python scripts/run_scenario.py changed` | Run `SUCCESS`, 4 orders, total revenue `1400.00`, no alert |
| `bad_amount` | `python scripts/run_scenario.py bad_amount` | `clean_and_merge` fails (`ValueError` for `O102` / `abc`), retries 2 times (3 attempts), alert dispatched, `calc_daily_totals` & `send_summary` marked `upstream_failed` |
| `duplicates` | `python scripts/run_scenario.py duplicates` | Duplicate `order_id` dropped, run `SUCCESS`, 3 orders, total revenue `1000.00` |
| `empty` | `python scripts/run_scenario.py empty` | Header-only CSV handled cleanly, run `SUCCESS`, 0 orders, total revenue `0.00` |
| `missing_file` | `python scripts/run_scenario.py missing_file` | `fetch_orders` fails with `FileNotFoundError`, retries 2 times (3 attempts), alert dispatched, downstream tasks marked `upstream_failed` |

## CLI Usage

Run `pyflow` inside the `api` container (or install locally with `pip install -e .`):

```bash
# List discovered DAGs
docker compose exec api pyflow list

# Trigger a run and watch until completion
docker compose exec api pyflow trigger sales_report --watch

# Check run status and task logs
docker compose exec api pyflow status <run_id>
docker compose exec api pyflow logs <run_id>

# Pause / resume a DAG
docker compose exec api pyflow pause sales_report
docker compose exec api pyflow resume sales_report

# Backfill Jan 1 to Jan 7
docker compose exec api pyflow backfill sales_report --start 2026-01-01 --end 2026-01-07
```

## REST API Endpoints

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/dags` | List DAGs, execution waves, pause state, and latest run |
| `GET` | `/dags/{dag_id}` | Get DAG tasks, dependencies, and recent runs |
| `POST` | `/dags` | Register a DAG programmatically via JSON |
| `POST` | `/dags/{dag_id}/trigger` | Trigger a manual DAG run |
| `POST` | `/dags/{dag_id}/pause` | Pause a DAG |
| `POST` | `/dags/{dag_id}/resume` | Resume a paused DAG |
| `POST` | `/dags/{dag_id}/backfill` | Create daily backfill runs for `start_date`..`end_date` |
| `GET` | `/runs` | List recent runs (optional `?dag_id=`) |
| `GET` | `/runs/{run_id}` | Get run status, task timings, and attempts |
| `GET` | `/runs/{run_id}/logs` | Get task logs (optional `?task_id=`) |
| `GET` | `/metrics` | Aggregate run counts and per-task duration metrics |
| `GET` | `/samples` | List sample CSV files in `data/samples` with row count and size |
| `GET` | `/samples/{name}` | Preview up to 50 rows of a sample CSV file |
| `POST` | `/samples/{name}/run` | Copy sample to `data/orders.csv` and trigger `sales_report` (`DEMO_MODE=true`) |

## Test & Benchmark Results

Run the full test suite:
```bash
docker compose exec api pytest -v
```

Latest verified run:
- **Unit & integration tests**: `45 passed` in `7.39s` (DAG validation, topological sort & cycle detection, DB models, parallel & sequential execution, exponential backoff retries, alerting, pause/resume, 7-day backfill, REST API, CLI, CSV scenario runs, and `/samples` path-traversal/demo-mode tests).
- **Frontend production build**: `npm run build` (`vite build`) completed in `5.98s` with 1624 modules bundled.
- **Single `sales_report` run** (5 tasks across 4 waves, `fetch_orders` & `fetch_customers` in parallel): `0.51s` DB duration (`0.564s` end-to-end API trigger to completion).
- **7-day backfill** (`2026-01-01` to `2026-01-07`, 7 DAG runs / 35 task runs): completed in `0.86s` across the 4-worker pool.
