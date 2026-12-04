import { StatusBadge } from "./DagList";

export default function RunHistory({ runs, selectedRunId, onSelectRun }) {
  return (
    <div className="card">
      <div className="card-header">
        <h2>Run History ({runs.length})</h2>
        <span className="muted">Green = success, Red = failed, Yellow = active</span>
      </div>

      {runs.length === 0 ? (
        <p className="muted">No runs yet. Click Trigger to run a DAG.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Run ID</th>
              <th>DAG</th>
              <th>Trigger</th>
              <th>Exec Date</th>
              <th>Duration</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {runs.map((run) => (
              <tr
                key={run.run_id}
                className={`selectable ${
                  run.run_id === selectedRunId ? "selected-row" : ""
                }`}
                onClick={() => onSelectRun(run.run_id)}
              >
                <td>
                  <code>{run.run_id}</code>
                </td>
                <td>{run.dag_id}</td>
                <td>{run.trigger_type}</td>
                <td>
                  {run.execution_date
                    ? run.execution_date.slice(0, 10)
                    : "-"}
                </td>
                <td>
                  {run.duration_seconds != null
                    ? `${run.duration_seconds}s`
                    : "..."}
                </td>
                <td>
                  <StatusBadge status={run.status} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
