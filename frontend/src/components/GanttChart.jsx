import { Timer } from "lucide-react";
import { EmptyState } from "./UiPrimitives";
import { formatDuration } from "../utils/format";

const BAR_COLORS = {
  success: "var(--status-success)",
  failed: "var(--status-failed)",
  running: "var(--status-running)",
  retrying: "var(--status-ready)",
  queued: "var(--status-waiting)",
};

export default function GanttChart({ run, selectedTaskId, onSelectTask }) {
  if (!run || !run.tasks || run.tasks.length === 0) {
    return (
      <EmptyState
        icon={Timer}
        title="No task timings"
        description="Select a run with task records to view its execution Gantt timeline."
      />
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
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
        <span>Click any bar to filter task logs</span>
        <span className="font-mono tabular-nums text-[var(--text-muted)]">
          Window: {formatDuration(totalMs / 1000)}
        </span>
      </div>

      <div className="space-y-2">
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
          const isSelected = selectedTaskId === task.task_id;
          const barColor = BAR_COLORS[task.status] || BAR_COLORS.queued;

          return (
            <button
              key={task.id}
              type="button"
              onClick={() =>
                onSelectTask(isSelected ? null : task.task_id)
              }
              className="w-full grid grid-cols-12 items-center gap-3 p-1.5 rounded-[var(--radius-sm)] text-left transition-colors hover:bg-[var(--bg-hover)]"
              style={{
                backgroundColor: isSelected ? "var(--brand-soft)" : "transparent",
              }}
            >
              <div className="col-span-5 sm:col-span-4 min-w-0">
                <div className="text-xs font-mono font-medium text-[var(--text-primary)] truncate">
                  {task.task_id}
                </div>
                {task.attempt > 1 && (
                  <div className="text-[11px] text-[var(--status-ready)]">
                    attempt {task.attempt}/{1 + (task.max_retries || 0)}
                  </div>
                )}
              </div>

              <div className="col-span-5 sm:col-span-6">
                <div
                  className="relative h-5 rounded-md overflow-hidden"
                  style={{ backgroundColor: "var(--bg-elevated)" }}
                >
                  <div
                    className={`absolute top-1 bottom-1 rounded transition-all duration-200 ${
                      task.status === "running" ? "animate-pulse" : ""
                    }`}
                    style={{
                      left: `${leftPct}%`,
                      width: `${widthPct}%`,
                      backgroundColor: barColor,
                    }}
                    title={`${task.task_id} (${task.status})`}
                  />
                </div>
              </div>

              <div className="col-span-2 text-right text-xs font-mono tabular-nums text-[var(--text-secondary)]">
                {task.duration_seconds != null
                  ? formatDuration(task.duration_seconds)
                  : task.status}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
