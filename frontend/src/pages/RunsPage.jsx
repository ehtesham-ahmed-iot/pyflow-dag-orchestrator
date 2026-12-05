import { useMemo, useState } from "react";
import { Activity, Filter, RotateCw, X } from "lucide-react";
import RunDetailDrawer from "../components/RunDetailDrawer";
import StatusBadge from "../components/StatusBadge";
import { EmptyState } from "../components/UiPrimitives";
import { formatDuration, formatTimestamp } from "../utils/format";

export default function RunsPage({
  runs,
  dags,
  drawerRun,
  drawerOpen,
  logs,
  selectedTaskId,
  searchQuery,
  onOpenRun,
  onCloseDrawer,
  onSelectTask,
}) {
  const [statusFilter, setStatusFilter] = useState("all");
  const [dagFilter, setDagFilter] = useState("all");
  const [triggerFilter, setTriggerFilter] = useState("all");

  const dagOptions = useMemo(() => {
    const ids = new Set(dags.map((d) => d.dag_id));
    for (const r of runs) ids.add(r.dag_id);
    return Array.from(ids).sort();
  }, [dags, runs]);

  const q = searchQuery.trim().toLowerCase();

  const filteredRuns = useMemo(() => {
    return runs.filter((run) => {
      if (statusFilter !== "all" && run.status !== statusFilter) return false;
      if (dagFilter !== "all" && run.dag_id !== dagFilter) return false;
      if (triggerFilter !== "all" && run.trigger_type !== triggerFilter) return false;
      if (q) {
        const matchRun =
          run.run_id.toLowerCase().includes(q) ||
          run.dag_id.toLowerCase().includes(q) ||
          (run.tasks || []).some((t) => t.task_id.toLowerCase().includes(q));
        if (!matchRun) return false;
      }
      return true;
    });
  }, [runs, statusFilter, dagFilter, triggerFilter, q]);

  const hasFilters =
    statusFilter !== "all" || dagFilter !== "all" || triggerFilter !== "all" || Boolean(q);

  return (
    <div className="space-y-4">
      {/* Filter bar */}
      <section
        className="rounded-[var(--radius-lg)] border p-4 flex flex-wrap items-center justify-between gap-3"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--border)",
          boxShadow: "var(--shadow-sm)",
        }}
      >
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)]">
            <Filter size={13} aria-hidden="true" />
            Filters:
          </span>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter runs by status"
            className="h-8 px-2.5 rounded-[var(--radius-sm)] border text-xs"
            style={{
              backgroundColor: "var(--bg-subtle)",
              borderColor: "var(--border)",
              color: "var(--text-primary)",
            }}
          >
            <option value="all">All Statuses</option>
            <option value="success">Success</option>
            <option value="failed">Failed</option>
            <option value="running">Running</option>
            <option value="queued">Queued</option>
          </select>

          <select
            value={dagFilter}
            onChange={(e) => setDagFilter(e.target.value)}
            aria-label="Filter runs by DAG"
            className="h-8 px-2.5 rounded-[var(--radius-sm)] border text-xs"
            style={{
              backgroundColor: "var(--bg-subtle)",
              borderColor: "var(--border)",
              color: "var(--text-primary)",
            }}
          >
            <option value="all">All DAGs</option>
            {dagOptions.map((id) => (
              <option key={id} value={id}>
                {id}
              </option>
            ))}
          </select>

          <select
            value={triggerFilter}
            onChange={(e) => setTriggerFilter(e.target.value)}
            aria-label="Filter runs by trigger type"
            className="h-8 px-2.5 rounded-[var(--radius-sm)] border text-xs"
            style={{
              backgroundColor: "var(--bg-subtle)",
              borderColor: "var(--border)",
              color: "var(--text-primary)",
            }}
          >
            <option value="all">All Triggers</option>
            <option value="manual">Manual</option>
            <option value="backfill">Backfill</option>
            <option value="schedule">Schedule</option>
          </select>

          {hasFilters && (
            <button
              type="button"
              onClick={() => {
                setStatusFilter("all");
                setDagFilter("all");
                setTriggerFilter("all");
              }}
              className="h-8 px-2.5 rounded-[var(--radius-sm)] border inline-flex items-center gap-1 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
              style={{ borderColor: "var(--border)" }}
            >
              <X size={12} />
              Reset
            </button>
          )}
        </div>

        <div className="text-xs text-[var(--text-muted)] tabular-nums">
          Showing {filteredRuns.length} of {runs.length} run(s)
        </div>
      </section>

      {/* Runs table */}
      <section
        className="rounded-[var(--radius-lg)] border overflow-hidden"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--border)",
          boxShadow: "var(--shadow-sm)",
        }}
      >
        {filteredRuns.length === 0 ? (
          <EmptyState
            icon={Activity}
            title="No matching runs"
            description="Adjust the status, DAG, or trigger filters, or trigger a new DAG run."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr
                  className="border-b text-[var(--text-muted)]"
                  style={{
                    backgroundColor: "var(--bg-subtle)",
                    borderColor: "var(--border)",
                  }}
                >
                  <th className="py-3 px-4 font-medium">Run ID</th>
                  <th className="py-3 px-4 font-medium">DAG</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 font-medium">Trigger</th>
                  <th className="py-3 px-4 font-medium">Retries</th>
                  <th className="py-3 px-4 font-medium">Exec Date</th>
                  <th className="py-3 px-4 font-medium">Started</th>
                  <th className="py-3 px-4 font-medium text-right">Duration</th>
                </tr>
              </thead>
              <tbody>
                {filteredRuns.map((run) => {
                  const totalRetries = (run.tasks || []).reduce(
                    (acc, t) => acc + Math.max(0, (t.attempt || 1) - 1),
                    0
                  );
                  const isActiveDrawer = drawerOpen && drawerRun?.run_id === run.run_id;

                  return (
                    <tr
                      key={run.run_id}
                      onClick={() => onOpenRun(run.run_id)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          onOpenRun(run.run_id);
                        }
                      }}
                      tabIndex={0}
                      className="border-b border-[var(--border)] last:border-0 cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                      style={{
                        backgroundColor: isActiveDrawer
                          ? "var(--brand-soft)"
                          : "transparent",
                      }}
                    >
                      <td className="py-3 px-4 font-mono font-semibold text-[var(--text-primary)]">
                        {run.run_id}
                      </td>
                      <td className="py-3 px-4 font-mono text-[var(--text-secondary)]">
                        {run.dag_id}
                      </td>
                      <td className="py-3 px-4">
                        <StatusBadge status={run.status} />
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className="px-2 py-0.5 rounded text-[12px] font-medium capitalize"
                          style={{
                            backgroundColor: "var(--bg-elevated)",
                            color: "var(--text-secondary)",
                          }}
                        >
                          {run.trigger_type}
                        </span>
                      </td>
                      <td className="py-3 px-4 tabular-nums">
                        {totalRetries > 0 ? (
                          <span
                            className="inline-flex items-center gap-1 font-medium"
                            style={{ color: "var(--status-ready)" }}
                          >
                            <RotateCw size={11} aria-hidden="true" />
                            {totalRetries}
                          </span>
                        ) : (
                          <span className="text-[var(--text-muted)]">0</span>
                        )}
                      </td>
                      <td className="py-3 px-4 font-mono text-[var(--text-secondary)]">
                        {run.execution_date ? run.execution_date.slice(0, 10) : "-"}
                      </td>
                      <td className="py-3 px-4 text-[var(--text-muted)] whitespace-nowrap">
                        {formatTimestamp(run.started_at)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-[var(--text-primary)]">
                        {formatDuration(run.duration_seconds)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {drawerOpen && (
        <RunDetailDrawer
          run={drawerRun}
          logs={logs}
          selectedTaskId={selectedTaskId}
          onSelectTask={onSelectTask}
          onClose={onCloseDrawer}
        />
      )}
    </div>
  );
}
