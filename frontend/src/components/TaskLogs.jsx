export default function TaskLogs({ logs, taskFilter, onClearFilter }) {
  return (
    <div className="card">
      <div className="card-header">
        <h2>
          Task Logs {taskFilter ? `(${taskFilter})` : "(All Tasks)"}
        </h2>
        {taskFilter && (
          <button className="btn" onClick={onClearFilter}>
            Show All Tasks
          </button>
        )}
      </div>

      <div className="logs-box">
        {logs.length === 0 ? (
          <div className="muted">No logs recorded yet for this selection.</div>
        ) : (
          logs.map((entry) => (
            <div key={entry.id} className={`log-${entry.level}`}>
              [{entry.level}] {entry.task_id}: {entry.message}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
