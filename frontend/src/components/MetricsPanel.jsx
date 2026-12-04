export default function MetricsPanel({ metrics }) {
  if (!metrics) return null;

  const successRate =
    metrics.total_runs > 0
      ? Math.round((metrics.success_runs / metrics.total_runs) * 100)
      : 0;

  return (
    <>
      <div className="metrics-grid">
        <div className="metric-card">
          <div className="metric-label">Total DAGs</div>
          <div className="metric-value">{metrics.total_dags}</div>
        </div>
        <div className="metric-card">
          <div className="metric-label">Total Runs</div>
          <div className="metric-value">{metrics.total_runs}</div>
        </div>
        <div className="metric-card">
          <div className="metric-label">Success Rate</div>
          <div className="metric-value">{successRate}%</div>
        </div>
        <div className="metric-card">
          <div className="metric-label">Failed Runs</div>
          <div className="metric-value">{metrics.failed_runs}</div>
        </div>
        <div className="metric-card">
          <div className="metric-label">Avg Run Duration</div>
          <div className="metric-value">{metrics.avg_run_duration_seconds}s</div>
        </div>
      </div>

      {metrics.task_metrics && metrics.task_metrics.length > 0 && (
        <div className="card">
          <div className="card-header">
            <h2>Task Duration Metrics</h2>
            <span className="muted">Average and max duration per task</span>
          </div>
          <table>
            <thead>
              <tr>
                <th>Task ID</th>
                <th>Executions</th>
                <th>Avg Duration</th>
                <th>Max Duration</th>
              </tr>
            </thead>
            <tbody>
              {metrics.task_metrics.map((m) => (
                <tr key={m.task_id}>
                  <td>
                    <strong>{m.task_id}</strong>
                  </td>
                  <td>{m.runs}</td>
                  <td>{Math.round(m.avg_duration_seconds * 1000)} ms</td>
                  <td>{Math.round(m.max_duration_seconds * 1000)} ms</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
