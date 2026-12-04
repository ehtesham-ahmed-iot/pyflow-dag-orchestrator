import { useState } from "react";

export function StatusBadge({ status }) {
  const cls =
    status === "success"
      ? "badge-success"
      : status === "failed"
        ? "badge-failed"
        : status === "paused"
          ? "badge-paused"
          : `badge-${status || "queued"}`;

  return <span className={`badge ${cls}`}>{status}</span>;
}

export default function DagList({
  dags,
  selectedDagId,
  onSelect,
  onTrigger,
  onTogglePause,
  onBackfill,
}) {
  const [startDate, setStartDate] = useState("2026-01-01");
  const [endDate, setEndDate] = useState("2026-01-03");

  const activeDag = dags.find((d) => d.dag_id === selectedDagId);

  return (
    <div className="card">
      <div className="card-header">
        <h2>DAGs ({dags.length})</h2>
        <span className="muted">Click a DAG to view runs and dependencies</span>
      </div>

      <table>
        <thead>
          <tr>
            <th>DAG ID</th>
            <th>Tasks</th>
            <th>State</th>
            <th>Latest Run</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {dags.map((dag) => (
            <tr
              key={dag.dag_id}
              className={`selectable ${
                dag.dag_id === selectedDagId ? "selected-row" : ""
              }`}
              onClick={() => onSelect(dag.dag_id)}
            >
              <td>
                <strong>{dag.dag_id}</strong>
                {dag.description && (
                  <div className="muted">{dag.description}</div>
                )}
              </td>
              <td>{dag.task_count}</td>
              <td>
                <StatusBadge status={dag.is_paused ? "paused" : "active"} />
              </td>
              <td>
                {dag.latest_run ? (
                  <StatusBadge status={dag.latest_run.status} />
                ) : (
                  <span className="muted">none</span>
                )}
              </td>
              <td onClick={(e) => e.stopPropagation()}>
                <div className="btn-row">
                  <button
                    className="btn btn-primary"
                    onClick={() => onTrigger(dag.dag_id)}
                  >
                    Trigger
                  </button>
                  <button
                    className="btn"
                    onClick={() => onTogglePause(dag)}
                  >
                    {dag.is_paused ? "Resume" : "Pause"}
                  </button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {activeDag && (
        <>
          <div className="layers-strip">
            {activeDag.layers.map((layer, idx) => (
              <div className="layer-box" key={idx}>
                <div className="layer-title">Wave {idx + 1}</div>
                <div>{layer.join(", ")}</div>
              </div>
            ))}
          </div>

          <form
            className="backfill-form"
            onSubmit={(e) => {
              e.preventDefault();
              onBackfill(activeDag.dag_id, startDate, endDate);
            }}
          >
            <strong>Backfill {activeDag.dag_id}:</strong>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
            />
            <span>to</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
            />
            <button className="btn" type="submit">
              Run Backfill
            </button>
          </form>
        </>
      )}
    </div>
  );
}
