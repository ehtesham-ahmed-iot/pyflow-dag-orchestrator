import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDownToLine, Pause, Play, Terminal, X } from "lucide-react";
import { formatTimestamp } from "../utils/format";

function getLevelStyle(level) {
  const upper = (level || "INFO").toUpperCase();
  if (upper === "ERROR") {
    return {
      label: "ERROR",
      badgeColor: "#fca5a5",
      badgeBg: "rgba(239, 68, 68, 0.2)",
      textColor: "#fecaca",
    };
  }
  if (upper === "WARNING" || upper === "WARN") {
    return {
      label: "WARN",
      badgeColor: "#fcd34d",
      badgeBg: "rgba(245, 158, 11, 0.2)",
      textColor: "#fef08a",
    };
  }
  return {
    label: "INFO",
    badgeColor: "#93c5fd",
    badgeBg: "rgba(59, 130, 246, 0.16)",
    textColor: "#e2e8f0",
  };
}

export default function LiveLogsPanel({
  logs,
  taskIds = [],
  taskFilter,
  onTaskFilterChange,
  runId,
  maxHeightClass = "h-72",
}) {
  const [streamPaused, setStreamPaused] = useState(false);
  const [autoScroll, setAutoScroll] = useState(true);
  const [frozenLogs, setFrozenLogs] = useState(logs);
  const scrollRef = useRef(null);

  // Sync live logs unless user paused the stream
  useEffect(() => {
    if (!streamPaused) {
      setFrozenLogs(logs);
    }
  }, [logs, streamPaused]);

  // Reset pause buffer when switching runs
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

  return (
    <section
      className="rounded-[var(--radius-lg)] border overflow-hidden"
      style={{
        backgroundColor: "var(--bg-surface)",
        borderColor: "var(--border)",
        boxShadow: "var(--shadow-sm)",
      }}
    >
      <div
        className="px-4 py-3 border-b flex flex-wrap items-center justify-between gap-2"
        style={{ borderColor: "var(--border)" }}
      >
        <div className="flex items-center gap-2 min-w-0">
          <Terminal size={15} style={{ color: "var(--brand)" }} aria-hidden="true" />
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            Live Logs
          </h3>
          {runId && (
            <span className="text-xs font-mono text-[var(--text-muted)] truncate">
              {runId}
            </span>
          )}
          {taskFilter && (
            <button
              type="button"
              onClick={() => onTaskFilterChange(null)}
              className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[12px] font-medium transition-colors"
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

      <div
        ref={scrollRef}
        className={`${maxHeightClass} overflow-y-auto p-3 font-mono text-xs leading-relaxed space-y-1`}
        style={{ backgroundColor: "var(--bg-terminal)", color: "#e2e8f0" }}
      >
        {visibleLogs.length === 0 ? (
          <div className="h-full flex items-center justify-center text-slate-400 text-xs">
            {runId
              ? "No log entries recorded for this selection yet."
              : "Select or trigger a DAG run to view live task logs."}
          </div>
        ) : (
          visibleLogs.map((entry) => {
            const lvl = getLevelStyle(entry.level);
            return (
              <div
                key={entry.id}
                className="flex items-start gap-2 px-1.5 py-0.5 rounded hover:bg-white/5"
              >
                <span className="text-slate-500 shrink-0 select-none">
                  {entry.created_at ? formatTimestamp(entry.created_at) : ""}
                </span>
                <span
                  className="px-1.5 py-0.2 rounded text-[11px] font-semibold shrink-0 mt-0.5"
                  style={{ color: lvl.badgeColor, backgroundColor: lvl.badgeBg }}
                >
                  {lvl.label}
                </span>
                <span className="text-indigo-300 shrink-0 font-semibold">
                  [{entry.task_id}]
                </span>
                <span className="break-all" style={{ color: lvl.textColor }}>
                  {entry.message}
                </span>
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
