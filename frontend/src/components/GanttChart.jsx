export default function GanttChart({ run, selectedTaskId, onSelectTask }) {
  if (!run || !run.tasks || run.tasks.length === 0) {
    return (
      <div className="card">
        <div className="card-header">
          <h2>Task Timeline (Gantt)</h2>
        </div>
        <p className="muted">Select a run to inspect task timings.</p>
      </div>
    );
  }

  const runStart = run.started_at ? new Date(run.started_at).getTime() : Date.now();
  const taskEnds = run.tasks
    .map((t) => (t.finished_at ? new Date(t.finished_at).getTime() : Date.now()))
    .filter(Boolean);
  const runEnd = Math.max(
    run.finished_at ? new Date(run.finished_at).getTime() : Date.now(),
    ...taskEnds
  );
  const totalMs = Math.max(runEnd - runStart, 10);

  return (
    <div className="card">
      <div className="card-header">
        <h2>Task Timeline (Gantt) — {run.run_id}</h2>
        <span className="muted">
          Total: {(totalMs / 1000).toFixed(3)}s (click a task to filter logs)
        </span>
      </div>

      <div className="gantt-list">
        {run.tasks.map((task) => {
          const tStart = task.started_at
            ? new Date(task.started_at).getTime()
            : runStart;
          const tEnd = task.finished_at
            ? new Date(task.finished_at).getTime()
            : task.status === "running"
              ? Date.now()
              : tStart;

          const leftPct = Math.max(
            0,
            Math.min(96, ((tStart - runStart) / totalMs) * 100)
          );
          const widthPct = Math.max(
            3,
            Math.min(100 - leftPct, ((tEnd - tStart) / totalMs) * 100)
          );

          return (
            <div
              key={task.id}
              className="gantt-row"
              onClick={() =>
                onSelectTask(selectedTaskId === task.task_id ? null : task.task_id)
              }
            >
              <div>
                <strong>{task.task_id}</strong>
                {task.attempt > 1 && (
                  <span className="muted"> (try {task.attempt})</span>
                )}
              </div>
              <div className="gantt-track">
                <div
                  className={`gantt-bar bar-${task.status}`}
                  style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                  title={`${task.task_id}: ${task.status}`}
                />
              </div>
              <div className="muted">
                {task.duration_seconds != null
                  ? `${Math.round(task.duration_seconds * 1000)}ms`
                  : task.status}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
