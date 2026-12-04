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

## Test & Benchmark Results

Run the full test suite:
```bash
docker compose exec api pytest -v
```

Latest verified run:
- **Unit & integration tests**: `33 passed` in `5.96s` (DAG validation, topological sort & cycle detection, DB models, parallel & sequential execution, exponential backoff retries, alerting, pause/resume, 7-day backfill, REST API, and CLI).
- **Frontend production build**: `npm run build` (`vite build`) completed in `772ms` with 37 modules bundled.
- **Single `sales_report` run** (5 tasks across 4 waves, `fetch_orders` & `fetch_customers` in parallel): `0.51s` DB duration (`0.564s` end-to-end API trigger to completion).
- **7-day backfill** (`2026-01-01` to `2026-01-07`, 7 DAG runs / 35 task runs): completed in `0.86s` across the 4-worker pool.
