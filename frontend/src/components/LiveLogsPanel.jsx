import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDownToLine, Pause, Play, X } from "lucide-react";
import { formatDuration, formatIstDate, formatIstTime } from "../utils/format";

const STATUS_BADGE_STYLES = {
  STARTED: {
    color: "#c7d2fe",
    bg: "rgba(99, 102, 241, 0.14)",
    border: "rgba(99, 102, 241, 0.28)",
  },
  QUEUED: {
    color: "#fde68a",
    bg: "rgba(245, 158, 11, 0.12)",
    border: "rgba(245, 158, 11, 0.25)",
  },
  RUNNING: {
    color: "#93c5fd",
    bg: "rgba(59, 130, 246, 0.14)",
    border: "rgba(59, 130, 246, 0.28)",
  },
  SUCCESS: {
    color: "#86efac",
    bg: "rgba(16, 185, 129, 0.14)",
    border: "rgba(16, 185, 129, 0.28)",
  },
  FAILED: {
    color: "#fca5a5",
    bg: "rgba(239, 68, 68, 0.14)",
    border: "rgba(239, 68, 68, 0.28)",
  },
  RETRYING: {
    color: "#fcd34d",
    bg: "rgba(245, 158, 11, 0.16)",
    border: "rgba(245, 158, 11, 0.3)",
  },
  INFO: {
    color: "#cbd5e1",
    bg: "rgba(148, 163, 184, 0.12)",
    border: "rgba(148, 163, 184, 0.22)",
  },
};

function classifyLogStatus(entry) {
  const msg = entry.message || "";
  const level = (entry.level || "INFO").toUpperCase();

  if (msg.startsWith("Workflow run started")) return "STARTED";
  if (msg.includes("entered the Redis task queue")) return "QUEUED";
  if (msg.includes("status=waiting")) return "QUEUED";
  if (msg.startsWith("Worker picked up task")) return "RUNNING";
  if (msg.includes("completed successfully") || /^Task '.+' completed$/.test(msg)) {
    return "SUCCESS";
  }
  if (level === "WARNING" && msg.includes("Retrying in")) return "RETRYING";
  if (level === "ERROR" || msg.includes("upstream_failed") || msg.includes("failed permanently")) {
    return "FAILED";
  }
  return "INFO";
}

function simplifyLogMessage(entry) {
  const msg = entry.message || "";
  const taskId = entry.task_id || "";

  let m = msg.match(/^Workflow run started for '([^']+)'; scheduler is checking dependencies for task '([^']+)'$/);
  if (m) return `Workflow ${m[1]} started; scheduler checking dependencies for ${m[2]}`;

  m = msg.match(/^Scheduler checked dependencies for task '([^']+)': ([^;]+); status=(satisfied|waiting)$/);
  if (m) {
    if (m[3] === "waiting") return `${m[1]} is waiting for upstream tasks (${m[2]})`;
    return m[2] === "none"
      ? `Dependencies satisfied for ${m[1]} (no upstream tasks)`
      : `Dependencies satisfied for ${m[1]} (${m[2]})`;
  }

  m = msg.match(/^Task '([^']+)' entered the Redis task queue$/);
  if (m) return `${m[1]} queued in Redis for worker execution`;

  m = msg.match(/^Worker picked up task '([^']+)' from the Redis queue; attempt (\d+)$/);
  if (m) return `Worker picked up ${m[1]} from Redis queue (attempt ${m[2]})`;

  m = msg.match(/^Fetching orders from .+ \((\d+) row\(s\)/);
  if (m) return `fetch_orders loaded ${m[1]} order record(s) from orders.csv`;

  m = msg.match(/^Fetching customer records from .+ \((\d+) row\(s\)\)/);
  if (m) return `fetch_customers loaded ${m[1]} customer record(s) from customers.csv`;

  m = msg.match(/^Cleaned and merged (\d+) order\(s\) into .+ \(dropped (\d+) empty, (\d+) duplicate\)$/);
  if (m) return `clean_and_merge processed ${m[1]} order(s) (${m[2]} empty, ${m[3]} duplicate dropped)`;

  m = msg.match(/^Calculated daily totals: total_revenue=([0-9.]+), order_count=(\d+)$/);
  if (m) return `calc_daily_totals computed ${m[2]} order(s), total revenue ${m[1]}`;

  m = msg.match(/^Sending daily sales report summary: total_revenue=([0-9.]+), order_count=(\d+)$/);
  if (m) return `send_summary published summary: ${m[2]} order(s), total revenue ${m[1]}`;

  m = msg.match(/^Task '([^']+)' completed(?: successfully)?$/);
  if (m) return `${m[1]} completed successfully`;

  m = msg.match(/^Task '([^']+)' failed \(attempt (\d+\/\d+)\): (.+)\. Retrying in ([0-9.]+s)$/);
  if (m) return `${m[1]} failed (attempt ${m[2]}): ${m[3]} — retrying in ${m[4]}`;

  m = msg.match(/^Task '([^']+)' failed permanently after (\d+) attempt\(s\): (.+)$/);
  if (m) return `${m[1]} failed permanently after ${m[2]} attempt(s): ${m[3]}`;

  m = msg.match(/^ALERT dispatched \(([^)]+)\) for ([^:]+): (.+)$/);
  if (m) return `Failure alert sent via ${m[1]} for ${m[2]}`;

  m = msg.match(/^Task '([^']+)' marked upstream_failed/);
  if (m) return `${m[1]} skipped because an upstream dependency failed`;

  return taskId ? `${taskId}: ${msg}` : msg;
}

export default function LiveLogsPanel({
  logs,
  run = null,
  taskIds = [],
  taskFilter,
  onTaskFilterChange,
  runId,
  maxHeightClass = "h-80",
}) {
  const [viewMode, setViewMode] = useState("simplified");
  const [streamPaused, setStreamPaused] = useState(false);
  const [autoScroll, setAutoScroll] = useState(true);
  const [frozenLogs, setFrozenLogs] = useState(logs);
  const scrollRef = useRef(null);

  useEffect(() => {
    if (!streamPaused) {
      setFrozenLogs(logs);
    }
  }, [logs, streamPaused]);

  useEffect(() => {
    setStreamPaused(false);
    setFrozenLogs(logs);
  }, [runId]);

  const visibleLogs = useMemo(() => {
    const base = streamPaused ? frozenLogs : logs;
    if (!taskFilter) return base;
    return base.filter((entry) => entry.task_id === taskFilter);
  }, [streamPaused, frozenLogs, logs, taskFilter]);

  useEffect(() => {
    if (autoScroll && !streamPaused && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [visibleLogs, autoScroll, streamPaused]);

  const summary = useMemo(() => {
    const tasks = run?.tasks || [];
    const total = tasks.length;
    const completed = tasks.filter((t) => t.status === "success").length;
    const failed = tasks.filter((t) => t.status === "failed").length;
    const skipped = tasks.filter((t) => t.status === "upstream_failed").length;
    return { total, completed, failed, skipped };
  }, [run]);

  return (
    <section
      className="rounded-[var(--radius-lg)] border overflow-hidden"
      style={{
        backgroundColor: "var(--bg-surface)",
        borderColor: "var(--border)",
        boxShadow: "var(--shadow-sm)",
      }}
    >
      {/* Header */}
      <div
        className="px-4 py-3 border-b flex flex-wrap items-center justify-between gap-3"
        style={{ borderColor: "var(--border)" }}
      >
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            Live Logs
          </h3>
          {runId && (
            <span className="text-xs font-mono text-[var(--text-muted)]">
              {runId}
            </span>
          )}
          {taskFilter && (
            <button
              type="button"
              onClick={() => onTaskFilterChange(null)}
              className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[12px] font-medium"
              style={{
                backgroundColor: "var(--brand-soft)",
                color: "var(--brand)",
              }}
            >
              <span>task: {taskFilter}</span>
              <X size={12} />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Simplified / Technical Toggle */}
          <div
            className="inline-flex rounded-[var(--radius-sm)] border p-0.5"
            style={{
              backgroundColor: "var(--bg-subtle)",
              borderColor: "var(--border)",
            }}
            role="group"
            aria-label="Log detail mode"
          >
            {[
              { id: "simplified", label: "Simplified" },
              { id: "technical", label: "Technical" },
            ].map((mode) => {
              const active = viewMode === mode.id;
              return (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => setViewMode(mode.id)}
                  className="px-2.5 py-1 rounded text-xs font-medium transition-colors"
                  style={{
                    backgroundColor: active ? "var(--bg-elevated)" : "transparent",
                    color: active ? "var(--text-primary)" : "var(--text-muted)",
                  }}
                  aria-pressed={active}
                >
                  {mode.label}
                </button>
              );
            })}
          </div>

          <select
            value={taskFilter || ""}
            onChange={(e) => onTaskFilterChange(e.target.value || null)}
            aria-label="Filter logs by task"
            className="h-8 px-2.5 rounded-[var(--radius-sm)] border text-xs"
            style={{
              backgroundColor: "var(--bg-subtle)",
              borderColor: "var(--border)",
              color: "var(--text-primary)",
            }}
          >
            <option value="">All tasks</option>
            {taskIds.map((id) => (
              <option key={id} value={id}>
                {id}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setAutoScroll((v) => !v)}
            className="h-8 px-2.5 rounded-[var(--radius-sm)] border inline-flex items-center gap-1.5 text-xs font-medium transition-colors"
            style={{
              backgroundColor: autoScroll ? "var(--brand-soft)" : "var(--bg-subtle)",
              borderColor: autoScroll ? "var(--brand)" : "var(--border)",
              color: autoScroll ? "var(--brand)" : "var(--text-secondary)",
            }}
            aria-pressed={autoScroll}
          >
            <ArrowDownToLine size={13} aria-hidden="true" />
            <span>Auto-scroll</span>
          </button>

          <button
            type="button"
            onClick={() => setStreamPaused((p) => !p)}
            className="h-8 px-2.5 rounded-[var(--radius-sm)] border inline-flex items-center gap-1.5 text-xs font-medium transition-colors"
            style={{
              backgroundColor: streamPaused ? "var(--status-ready-bg)" : "var(--bg-subtle)",
              borderColor: streamPaused ? "var(--status-ready)" : "var(--border)",
              color: streamPaused ? "var(--status-ready)" : "var(--text-secondary)",
            }}
            aria-pressed={streamPaused}
          >
            {streamPaused ? (
              <>
                <Play size={12} aria-hidden="true" />
                <span>Resume stream</span>
              </>
            ) : (
              <>
                <Pause size={12} aria-hidden="true" />
                <span>Pause stream</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Compact Workflow Summary */}
      {run && summary.total > 0 && (
        <div
          className="px-4 py-2 border-b flex flex-wrap items-center gap-x-6 gap-y-1 text-xs"
          style={{
            backgroundColor: "var(--bg-subtle)",
            borderColor: "var(--border)",
          }}
        >
          <span className="text-[var(--text-secondary)]">
            Completed:{" "}
            <strong className="text-[var(--text-primary)] tabular-nums">
              {summary.completed}/{summary.total}
            </strong>
          </span>
          <span className="text-[var(--text-secondary)]">
            Failed:{" "}
            <strong
              className="tabular-nums"
              style={{
                color: summary.failed > 0 ? "var(--status-failed)" : "var(--text-primary)",
              }}
            >
              {summary.failed}
            </strong>
          </span>
          {summary.skipped > 0 && (
            <span className="text-[var(--text-secondary)]">
              Skipped (upstream):{" "}
              <strong className="text-[var(--text-primary)] tabular-nums">
                {summary.skipped}
              </strong>
            </span>
          )}
          <span className="text-[var(--text-secondary)]">
            Duration:{" "}
            <strong className="font-mono text-[var(--text-primary)] tabular-nums">
              {run.duration_seconds != null ? formatDuration(run.duration_seconds) : "in progress"}
            </strong>
          </span>
        </div>
      )}

      {/* Structured Log Table */}
      <div
        ref={scrollRef}
        className={`${maxHeightClass} overflow-y-auto`}
        style={{ backgroundColor: "var(--bg-terminal)", color: "#e2e8f0" }}
      >
        {visibleLogs.length === 0 ? (
          <div className="h-full min-h-[140px] flex items-center justify-center text-slate-400 text-xs px-4">
            {runId
              ? "No log entries recorded for this selection yet."
              : "Select or trigger a DAG run to view live execution logs."}
          </div>
        ) : (
          <table className="w-full text-left border-collapse text-xs">
            <thead
              className="sticky top-0 z-10 border-b"
              style={{
                backgroundColor: "#0b111c",
                borderColor: "rgba(148, 163, 184, 0.16)",
              }}
            >
              <tr className="text-[12px] uppercase tracking-wider text-slate-400">
                <th className="py-2.5 px-4 font-medium w-32 whitespace-nowrap">Date</th>
                <th className="py-2.5 px-3 font-medium w-36 whitespace-nowrap">Time (IST)</th>
                <th className="py-2.5 px-3 font-medium w-28 whitespace-nowrap">Status</th>
                <th className="py-2.5 px-4 font-medium">Activity</th>
              </tr>
            </thead>
            <tbody>
              {visibleLogs.map((entry) => {
                const status = classifyLogStatus(entry);
                const st = STATUS_BADGE_STYLES[status] || STATUS_BADGE_STYLES.INFO;
                const activity =
                  viewMode === "simplified"
                    ? simplifyLogMessage(entry)
                    : `[${entry.task_id}] ${entry.message}`;

                return (
                  <tr
                    key={entry.id}
                    className="border-b transition-colors hover:bg-white/[0.03]"
                    style={{ borderColor: "rgba(148, 163, 184, 0.1)" }}
                  >
                    <td className="py-2.5 px-4 font-mono text-slate-400 whitespace-nowrap align-top">
                      {entry.created_at ? formatIstDate(entry.created_at) : "-"}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-slate-400 whitespace-nowrap align-top">
                      {entry.created_at ? formatIstTime(entry.created_at) : "-"}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap align-top">
                      <span
                        className="inline-block px-2 py-0.5 rounded border text-[11px] font-semibold tracking-wide"
                        style={{
                          color: st.color,
                          backgroundColor: st.bg,
                          borderColor: st.border,
                        }}
                      >
                        {status}
                      </span>
                    </td>
                    <td
                      className={`py-2.5 px-4 align-top break-words ${
                        viewMode === "technical" ? "font-mono text-slate-200" : "text-slate-100"
                      }`}
                    >
                      {activity}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}
