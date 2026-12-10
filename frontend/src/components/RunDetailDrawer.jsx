import { useEffect } from "react";
import { RotateCw, X } from "lucide-react";
import GanttChart from "./GanttChart";
import LiveLogsPanel from "./LiveLogsPanel";
import StatusBadge from "./StatusBadge";
import { formatDuration, formatTimestamp } from "../utils/format";

export default function RunDetailDrawer({
  run,
  logs,
  selectedTaskId,
  onSelectTask,
  onClose,
}) {
  useEffect(() => {
    if (!run) return undefined;
    const onKeyDown = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [run, onClose]);

  if (!run) return null;

  const taskIds = (run.tasks || []).map((t) => t.task_id);

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        className="fixed inset-0 bg-black/60 backdrop-blur-xs transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />

      <aside
        role="dialog"
        aria-modal="true"
        aria-label={`Run details for ${run.run_id}`}
        className="relative z-10 w-full max-w-3xl h-full border-l flex flex-col overflow-hidden"
        style={{
          backgroundColor: "var(--bg-app)",
          borderColor: "var(--border)",
          boxShadow: "var(--shadow-drawer)",
        }}
      >
        {/* Header */}
        <div
          className="px-5 py-4 border-b flex items-center justify-between gap-3 shrink-0"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border)",
          }}
        >
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold font-mono text-[var(--text-primary)] truncate">
                {run.run_id}
              </h2>
              <StatusBadge status={run.status} />
            </div>
            <div className="text-xs text-[var(--text-secondary)] mt-0.5">
              DAG: <span className="font-mono font-medium">{run.dag_id}</span> • Trigger:{" "}
              <span className="capitalize">{run.trigger_type}</span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-[var(--radius-sm)] border text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors"
            style={{ borderColor: "var(--border)" }}
            aria-label="Close run details"
          >
            <X size={16} />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Metadata strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { label: "Execution Date", val: run.execution_date ? run.execution_date.slice(0, 10) : "-" },
              { label: "Started", val: formatTimestamp(run.started_at) },
              { label: "Finished", val: formatTimestamp(run.finished_at) },
              { label: "Total Duration", val: formatDuration(run.duration_seconds) },
            ].map((meta) => (
              <div
                key={meta.label}
                className="rounded-[var(--radius-md)] border p-3"
                style={{
                  backgroundColor: "var(--bg-surface)",
                  borderColor: "var(--border)",
                }}
              >
                <div className="text-[12px] text-[var(--text-muted)]">{meta.label}</div>
                <div className="text-xs font-semibold text-[var(--text-primary)] mt-1 truncate">
                  {meta.val}
                </div>
              </div>
            ))}
          </div>

          {/* Gantt Timeline */}
          <section
            className="rounded-[var(--radius-lg)] border p-4"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--border)",
            }}
          >
            <h3 className="text-sm font-semibold text-[var(--text-primary)] mb-3">
              Execution Gantt Chart
            </h3>
            <GanttChart
              run={run}
              selectedTaskId={selectedTaskId}
              onSelectTask={onSelectTask}
            />
          </section>

          {/* Task Attempts & Retries Table */}
          <section
            className="rounded-[var(--radius-lg)] border p-4"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--border)",
            }}
          >
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Tasks & Retry Attempts ({(run.tasks || []).length})
              </h3>
              <span className="text-xs text-[var(--text-muted)]">
                Click a row to filter logs
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[var(--border)] text-[var(--text-muted)]">
                    <th className="py-2 pr-3 font-medium">Task</th>
                    <th className="py-2 px-3 font-medium">Status</th>
                    <th className="py-2 px-3 font-medium">Attempts</th>
                    <th className="py-2 px-3 font-medium">Duration</th>
                    <th className="py-2 pl-3 font-medium">Error</th>
                  </tr>
                </thead>
                <tbody>
                  {(run.tasks || []).map((t) => {
                    const maxAttempts = 1 + (t.max_retries || 0);
                    const isSelected = selectedTaskId === t.task_id;
                    return (
                      <tr
                        key={t.id}
                        onClick={() =>
                          onSelectTask(isSelected ? null : t.task_id)
                        }
                        className="border-b border-[var(--border)] last:border-0 cursor-pointer hover:bg-[var(--bg-hover)] transition-colors"
                        style={{
                          backgroundColor: isSelected
                            ? "var(--brand-soft)"
                            : "transparent",
                        }}
                      >
                        <td className="py-2.5 pr-3 font-mono font-semibold text-[var(--text-primary)]">
                          {t.task_id}
                        </td>
                        <td className="py-2.5 px-3">
                          <StatusBadge status={t.status} />
                        </td>
                        <td className="py-2.5 px-3 tabular-nums">
                          <span className="inline-flex items-center gap-1 text-[var(--text-secondary)]">
                            {t.attempt > 1 && (
                              <RotateCw
                                size={11}
                                style={{ color: "var(--status-ready)" }}
                                aria-hidden="true"
                              />
                            )}
                            {t.attempt} / {maxAttempts}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 font-mono tabular-nums text-[var(--text-secondary)]">
                          {formatDuration(t.duration_seconds)}
                        </td>
                        <td className="py-2.5 pl-3 font-mono text-[var(--status-failed)] max-w-xs truncate">
                          {t.error || "-"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          <LiveLogsPanel
            logs={logs}
            run={run}
            taskIds={taskIds}
            taskFilter={selectedTaskId}
            onTaskFilterChange={onSelectTask}
            runId={run.run_id}
            maxHeightClass="h-64"
          />
        </div>
      </aside>
    </div>
  );
}
