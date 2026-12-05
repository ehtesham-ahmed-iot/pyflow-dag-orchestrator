import { useMemo, useState } from "react";
import { ArrowUpRight, Bell, CheckCircle2, Clock, RotateCw } from "lucide-react";
import StatusBadge from "../components/StatusBadge";
import { EmptyState } from "../components/UiPrimitives";
import { formatTimeAgo, formatTimestamp } from "../utils/format";

export default function AlertsPage({
  alerts,
  dags,
  searchQuery,
  onInspectRun,
}) {
  const [dagFilter, setDagFilter] = useState("all");
  const [kindFilter, setKindFilter] = useState("all");

  const dagOptions = useMemo(() => {
    const set = new Set(dags.map((d) => d.dag_id));
    for (const a of alerts) set.add(a.dag_id);
    return Array.from(set).sort();
  }, [dags, alerts]);

  const q = searchQuery.trim().toLowerCase();

  const filteredAlerts = useMemo(() => {
    return alerts.filter((a) => {
      if (dagFilter !== "all" && a.dag_id !== dagFilter) return false;
      if (kindFilter !== "all" && a.status !== kindFilter) return false;
      if (q) {
        const hit =
          a.dag_id.toLowerCase().includes(q) ||
          a.task_id.toLowerCase().includes(q) ||
          a.error.toLowerCase().includes(q) ||
          a.run_id.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [alerts, dagFilter, kindFilter, q]);

  return (
    <div className="space-y-4">
      {/* Header / Filters */}
      <section
        className="rounded-[var(--radius-lg)] border p-4 flex flex-wrap items-center justify-between gap-3"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--border)",
          boxShadow: "var(--shadow-sm)",
        }}
      >
        <div className="flex items-center gap-2.5">
          <Bell size={16} style={{ color: "var(--status-failed)" }} aria-hidden="true" />
          <div>
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Failure Alerts
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Tasks that exhausted retries or reported execution errors
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={dagFilter}
            onChange={(e) => setDagFilter(e.target.value)}
            aria-label="Filter alerts by DAG"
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
            value={kindFilter}
            onChange={(e) => setKindFilter(e.target.value)}
            aria-label="Filter alerts by severity"
            className="h-8 px-2.5 rounded-[var(--radius-sm)] border text-xs"
            style={{
              backgroundColor: "var(--bg-subtle)",
              borderColor: "var(--border)",
              color: "var(--text-primary)",
            }}
          >
            <option value="all">All Severities</option>
            <option value="failed">Failed</option>
            <option value="retrying">Retrying</option>
          </select>
        </div>
      </section>

      {/* Alerts table */}
      <section
        className="rounded-[var(--radius-lg)] border overflow-hidden"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--border)",
          boxShadow: "var(--shadow-sm)",
        }}
      >
        {filteredAlerts.length === 0 ? (
          <EmptyState
            icon={CheckCircle2}
            title="No failure alerts"
            description="When a task fails or exhausts retries, the alert details and error message will appear here."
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
                  <th className="py-3 px-4 font-medium">Time</th>
                  <th className="py-3 px-4 font-medium">DAG</th>
                  <th className="py-3 px-4 font-medium">Task</th>
                  <th className="py-3 px-4 font-medium">State</th>
                  <th className="py-3 px-4 font-medium">Error</th>
                  <th className="py-3 px-4 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {filteredAlerts.map((alert) => (
                  <tr
                    key={alert.id}
                    className="border-b border-[var(--border)] last:border-0 hover:bg-[var(--bg-hover)] transition-colors"
                  >
                    <td className="py-3 px-4 whitespace-nowrap text-[var(--text-secondary)]">
                      <div className="inline-flex items-center gap-1.5" title={formatTimestamp(alert.timestamp)}>
                        <Clock size={12} className="text-[var(--text-muted)]" aria-hidden="true" />
                        <span>{formatTimestamp(alert.timestamp)}</span>
                      </div>
                      <div className="text-[12px] text-[var(--text-muted)] mt-0.5">
                        {formatTimeAgo(alert.timestamp)}
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono font-semibold text-[var(--text-primary)]">
                      {alert.dag_id}
                      <div className="text-[12px] font-normal text-[var(--text-muted)]">
                        run: {alert.run_id}
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono text-[var(--text-primary)]">
                      {alert.task_id}
                      <div className="text-[12px] text-[var(--text-muted)] inline-flex items-center gap-1 ml-2">
                        <RotateCw size={10} aria-hidden="true" />
                        {alert.attempt}/{1 + (alert.max_retries || 0)}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <StatusBadge status={alert.status} />
                    </td>
                    <td className="py-3 px-4 font-mono text-[var(--status-failed)] max-w-md break-words">
                      {alert.error}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => onInspectRun(alert.run_id, alert.task_id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[var(--radius-sm)] border text-xs font-medium hover:bg-[var(--bg-elevated)] transition-colors"
                        style={{
                          borderColor: "var(--border)",
                          color: "var(--brand)",
                        }}
                      >
                        <span>Inspect</span>
                        <ArrowUpRight size={12} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
