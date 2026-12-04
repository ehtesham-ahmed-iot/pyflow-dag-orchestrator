# Architecture & Data Design

## System Overview

```mermaid
flowchart LR
    UI["React Console (:5173)"] -->|REST JSON| API["FastAPI Server (:8000)"]
    CLI["pyflow CLI"] -->|REST JSON| API
    API -->|Reads/Writes State| PG[("PostgreSQL (:5432)")]
    API -->|Enqueue Ready Tasks| RD[("Redis Queue (:6379)")]
    WK["Worker Pool (4 threads)"] -->|BLPOP Jobs| RD
    WK -->|Update TaskRun & Logs| PG
    WK -->|Trigger Downstream Waves| RD
    WK -.->|On Exhausted Retries| AL["Alerts (Log / Webhook / Email)"]
```

## Database Schema

```mermaid
erDiagram
    dags ||--o{ dag_runs : has
    dag_runs ||--o{ task_runs : contains
    task_runs ||--o{ logs : records

    dags {
        string id PK
        text description
        string schedule
        boolean is_paused
        datetime created_at
        datetime updated_at
    }

    dag_runs {
        string id PK
        string dag_id FK
        string status
        string trigger_type
        datetime execution_date
        datetime started_at
        datetime finished_at
        datetime created_at
    }

    task_runs {
        int id PK
        string dag_run_id FK
        string task_id
        string status
        int attempt
        int max_retries
        text error
        datetime started_at
        datetime finished_at
    }

    logs {
        int id PK
        int task_run_id FK
        string level
        text message
        datetime created_at
    }
```

## Task State Lifecycle

```mermaid
stateDiagram-v2
    [*] --> queued
    queued --> running : Worker pops job
    running --> success : Function returns
    running --> retrying : Exception & attempt <= max_retries
    retrying --> running : After base * 2^attempt delay
    running --> failed : Retries exhausted -> send alert
```

## Key Design Decisions

1. **Kahn's Algorithm for Scheduling Waves**: Grouping tasks by zero in-degree (`execution_layers`) detects cycles upfront and reveals which tasks can safely execute in parallel.
2. **Atomic Task Claiming (`Redis SADD`)**: When two upstream branches finish simultaneously, `claim_task(dag_run_id, task_id)` ensures the downstream join task is enqueued exactly once.
3. **Separate `api` and `worker` Processes**: Keeping task execution out of FastAPI request handlers prevents long-running jobs from blocking API polling or the operations console.
