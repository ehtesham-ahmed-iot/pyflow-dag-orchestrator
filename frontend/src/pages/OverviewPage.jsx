import { useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Timer,
  XCircle,
} from "lucide-react";
import StatusBadge from "../components/StatusBadge";
import { EmptyState } from "../components/UiPrimitives";
import { formatDuration, formatTimeAgo, formatTimestamp, getDayKey } from "../utils/format";

function Sparkline({ data, color }) {
  const safe = data && data.length >= 2 ? data : [0, ...(data || [0]), 0];
  const min = Math.min(...safe);
  const max = Math.max(...safe);
  const range = max - min || 1;
  const width = 96;
  const height = 30;
  const pad = 3;

  const points = safe.map((v, i) => {
    const x = pad + (i / (safe.length - 1)) * (width - pad * 2);
    const y = height - pad - ((v - min) / range) * (height - pad * 2);
    return [x, y];
  });

  const linePath = points
    .map(([x, y], idx) => `${idx === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`)
    .join(" ");
  const areaPath = `${linePath} L${points[points.length - 1][0].toFixed(1)},${height} L${points[0][0].toFixed(1)},${height} Z`;

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
      <path d={areaPath} fill={color} fillOpacity="0.14" />
      <path
        d={linePath}
        fill="none"
        stroke={color}
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function StatCard({ label, value, subtext, icon: Icon, color, sparkData }) {
  return (
    <div
      className="rounded-[var(--radius-lg)] border p-4 transition-colors hover:border-[var(--border-strong)]"
      style={{
        backgroundColor: "var(--bg-surface)",
        borderColor: "var(--border)",
        boxShadow: "var(--shadow-sm)",
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-[var(--text-secondary)]">
          {label}
        </span>
        <span
          className="w-7 h-7 rounded-[var(--radius-sm)] flex items-center justify-center"
          style={{ backgroundColor: "var(--bg-elevated)", color }}
        >
          <Icon size={14} aria-hidden="true" />
        </span>
      </div>
      <div className="mt-3 flex items-end justify-between gap-2">
        <div>
          <div className="text-2xl font-bold tracking-tight tabular-nums text-[var(--text-primary)]">
            {value}
          </div>
          {subtext && (
            <div className="text-xs text-[var(--text-muted)] mt-0.5">{subtext}</div>
          )}
        </div>
        <Sparkline data={sparkData} color={color} />
      </div>
    </div>
  );
}

function RunsPerDayChart({ dailyBuckets }) {
  const [hoveredIdx, setHoveredIdx] = useState(null);

  if (!dailyBuckets.length) {
    return (
      <EmptyState
        icon={Activity}
        title="No run history yet"
        description="Trigger a DAG or run a backfill to populate the daily execution chart."
      />
    );
  }

  const maxTotal = Math.max(...dailyBuckets.map((b) => b.total), 1);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
        <span>Last {dailyBuckets.length} active day(s)</span>
        <div className="flex items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs inline-block" style={{ backgroundColor: "var(--status-success)" }} />
            Success
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs inline-block" style={{ backgroundColor: "var(--status-failed)" }} />
            Failed
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs inline-block" style={{ backgroundColor: "var(--status-running)" }} />
            Active
          </span>
        </div>
      </div>

      <div className="relative h-48 flex items-end gap-2 sm:gap-3 pt-6 pb-1 px-1 border-b border-[var(--border)]">
        {dailyBuckets.map((day, idx) => {
          const totalPct = (day.total / maxTotal) * 100;
          const successH = day.total > 0 ? (day.success / day.total) * totalPct : 0;
          const failedH = day.total > 0 ? (day.failed / day.total) * totalPct : 0;
          const activeH = day.total > 0 ? (day.active / day.total) * totalPct : 0;

          return (
            <div
              key={day.day}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              className="relative flex-1 h-full flex flex-col justify-end items-center group cursor-default"
            >
              {hoveredIdx === idx && (
                <div
                  className="absolute -top-2 z-10 px-2.5 py-1.5 rounded-[var(--radius-sm)] border text-[11px] whitespace-nowrap pointer-events-none"
                  style={{
                    backgroundColor: "var(--bg-elevated)",
                    borderColor: "var(--border-strong)",
                    boxShadow: "var(--shadow-md)",
                  }}
                >
                  <div className="font-semibold text-[var(--text-primary)]">{day.day}</div>
                  <div className="text-[var(--text-secondary)]">
                    {day.success} ok, {day.failed} failed
                  </div>
                </div>
              )}

              <div className="w-full max-w-[36px] h-full flex flex-col justify-end gap-0.5">
                {activeH > 0 && (
                  <div
                    className="w-full rounded-t-sm transition-all duration-300"
                    style={{
                      height: `${Math.max(4, activeH)}%`,
                      backgroundColor: "var(--status-running)",
                    }}
                  />
                )}
                {failedH > 0 && (
                  <div
                    className="w-full rounded-t-sm transition-all duration-300"
                    style={{
                      height: `${Math.max(4, failedH)}%`,
                      backgroundColor: "var(--status-failed)",
                    }}
                  />
                )}
                {successH > 0 && (
                  <div
                    className="w-full rounded-t-sm transition-all duration-300"
                    style={{
                      height: `${Math.max(4, successH)}%`,
                      backgroundColor: "var(--status-success)",
                    }}
                  />
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div className="flex items-center gap-2 sm:gap-3 px-1">
        {dailyBuckets.map((day) => (
          <div
            key={day.day}
            className="flex-1 text-center text-[11px] text-[var(--text-muted)] tabular-nums truncate"
          >
            {day.day.slice(5)}
          </div>
        ))}
      </div>
    </div>
  );
}

export default function OverviewPage({
  metrics,
  runs,
  alerts,
  searchQuery,
  onInspectRun,
  onNavigate,
}) {
  const dailyBuckets = useMemo(() => {
    const map = new Map();
    for (const run of runs) {
      const day = getDayKey(run.execution_date || run.started_at);
      if (!day) continue;
      if (!map.has(day)) {
        map.set(day, { day, total: 0, success: 0, failed: 0, active: 0, durations: [] });
      }
      const bucket = map.get(day);
      bucket.total += 1;
      if (run.status === "success") bucket.success += 1;
      else if (run.status === "failed") bucket.failed += 1;
      else bucket.active += 1;
      if (run.duration_seconds != null) bucket.durations.push(run.duration_seconds);
    }
    return Array.from(map.values())
      .sort((a, b) => a.day.localeCompare(b.day))
      .slice(-10);
  }, [runs]);

  const sparklines = useMemo(() => {
    const ordered = [...runs].slice(0, 14).reverse();
    const totalSeries = dailyBuckets.map((d) => d.total);
    const rateSeries = dailyBuckets.map((d) =>
      d.total > 0 ? Math.round((d.success / d.total) * 100) : 0
    );
    const failedSeries = dailyBuckets.map((d) => d.failed);
    const durationSeries = ordered
      .map((r) => r.duration_seconds)
      .filter((v) => v != null);

    return { totalSeries, rateSeries, failedSeries, durationSeries };
  }, [runs, dailyBuckets]);

  const totalRuns = metrics?.total_runs ?? runs.length;
  const successRuns = metrics?.success_runs ?? 0;
  const failedRuns = metrics?.failed_runs ?? 0;
  const successRate =
    totalRuns > 0 ? Math.round((successRuns / totalRuns) * 100) : 0;

  const q = searchQuery.trim().toLowerCase();
  const filteredFailures = useMemo(() => {
    const failed = alerts.filter((a) => a.status === "failed");
    if (!q) return failed.slice(0, 6);
    return failed
      .filter(
        (a) =>
          a.dag_id.toLowerCase().includes(q) ||
          a.task_id.toLowerCase().includes(q) ||
          a.error.toLowerCase().includes(q)
      )
      .slice(0, 6);
  }, [alerts, q]);

  const taskMetrics = useMemo(() => {
    const list = metrics?.task_metrics || [];
    if (!q) return list;
    return list.filter((m) => m.task_id.toLowerCase().includes(q));
  }, [metrics, q]);

  const maxTaskAvg = Math.max(
    ...(taskMetrics.map((m) => m.avg_duration_seconds) || [0.001]),
    0.001
  );

  return (
    <div className="space-y-5">
      {/* Stat cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard
          label="Total Runs"
          value={totalRuns}
          subtext={`${metrics?.total_dags ?? 0} registered DAGs`}
          icon={Activity}
          color="var(--brand)"
          sparkData={sparklines.totalSeries}
        />
        <StatCard
          label="Success Rate"
          value={`${successRate}%`}
          subtext={`${successRuns} completed runs`}
          icon={CheckCircle2}
          color="var(--status-success)"
          sparkData={sparklines.rateSeries}
        />
        <StatCard
          label="Failed Runs"
          value={failedRuns}
          subtext={`${metrics?.running_runs ?? 0} currently running`}
          icon={XCircle}
          color="var(--status-failed)"
          sparkData={sparklines.failedSeries}
        />
        <StatCard
          label="Avg Duration"
          value={formatDuration(metrics?.avg_run_duration_seconds ?? 0)}
          subtext="Across completed runs"
          icon={Timer}
          color="var(--status-ready)"
          sparkData={sparklines.durationSeries}
        />
      </div>

      {/* Runs per day + Recent failures */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section
          className="lg:col-span-7 rounded-[var(--radius-lg)] border p-5"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border)",
            boxShadow: "var(--shadow-sm)",
          }}
        >
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                Runs per Day
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                Daily execution volume grouped by execution date
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate("runs")}
              className="text-xs font-medium inline-flex items-center gap-1 hover:underline"
              style={{ color: "var(--brand)" }}
            >
              <span>All runs</span>
              <ArrowUpRight size={13} />
            </button>
          </div>
          <RunsPerDayChart dailyBuckets={dailyBuckets} />
        </section>

        <section
          className="lg:col-span-5 rounded-[var(--radius-lg)] border p-5 flex flex-col"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border)",
            boxShadow: "var(--shadow-sm)",
          }}
        >
          <div className="flex items-center justify-between gap-2 mb-3">
            <div>
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                Recent Failures
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                Latest task failures requiring attention
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate("alerts")}
              className="text-xs font-medium inline-flex items-center gap-1 hover:underline"
              style={{ color: "var(--brand)" }}
            >
              <span>All alerts</span>
              <ArrowUpRight size={13} />
            </button>
          </div>

          {filteredFailures.length === 0 ? (
            <div className="flex-1 flex items-center justify-center">
              <EmptyState
                icon={CheckCircle2}
                title="No recent failures"
                description="All recent task runs completed without permanent failures."
              />
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredFailures.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onInspectRun(item.run_id)}
                  className="w-full text-left rounded-[var(--radius-md)] border p-3 transition-colors hover:bg-[var(--bg-hover)]"
                  style={{
                    backgroundColor: "var(--bg-subtle)",
                    borderColor: "var(--border)",
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <AlertTriangle
                        size={14}
                        style={{ color: "var(--status-failed)" }}
                        className="shrink-0"
                      />
                      <span className="text-xs font-semibold text-[var(--text-primary)] truncate">
                        {item.dag_id} / {item.task_id}
                      </span>
                    </div>
                    <span
                      className="text-[11px] text-[var(--text-muted)] shrink-0 inline-flex items-center gap-1"
                      title={formatTimestamp(item.timestamp)}
                    >
                      <Clock size={11} />
                      {formatTimeAgo(item.timestamp)}
                    </span>
                  </div>
                  <p className="text-xs text-[var(--text-secondary)] mt-1 line-clamp-2 font-mono">
                    {item.error}
                  </p>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Task duration metrics */}
      <section
        className="rounded-[var(--radius-lg)] border p-5"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--border)",
          boxShadow: "var(--shadow-sm)",
        }}
      >
        <div className="flex items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Task Duration Metrics
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Average and peak execution duration per task across all runs
            </p>
          </div>
          <StatusBadge status={metrics?.running_runs > 0 ? "running" : "active"} />
        </div>

        {taskMetrics.length === 0 ? (
          <EmptyState
            icon={Timer}
            title="No task timing data yet"
            description="Run a DAG to collect task duration statistics."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[var(--border)] text-[var(--text-muted)]">
                  <th className="py-2.5 pr-4 font-medium">Task ID</th>
                  <th className="py-2.5 px-4 font-medium">Executions</th>
                  <th className="py-2.5 px-4 font-medium">Avg Duration</th>
                  <th className="py-2.5 px-4 font-medium">Max Duration</th>
                  <th className="py-2.5 pl-4 font-medium w-44">Relative Load</th>
                </tr>
              </thead>
              <tbody>
                {taskMetrics.map((m) => {
                  const pct = Math.max(6, (m.avg_duration_seconds / maxTaskAvg) * 100);
                  return (
                    <tr
                      key={m.task_id}
                      className="border-b border-[var(--border)] last:border-0 hover:bg-[var(--bg-hover)] transition-colors"
                    >
                      <td className="py-2.5 pr-4 font-mono font-medium text-[var(--text-primary)]">
                        {m.task_id}
                      </td>
                      <td className="py-2.5 px-4 tabular-nums text-[var(--text-secondary)]">
                        {m.runs}
                      </td>
                      <td className="py-2.5 px-4 tabular-nums text-[var(--text-primary)]">
                        {formatDuration(m.avg_duration_seconds)}
                      </td>
                      <td className="py-2.5 px-4 tabular-nums text-[var(--text-secondary)]">
                        {formatDuration(m.max_duration_seconds)}
                      </td>
                      <td className="py-2.5 pl-4">
                        <div className="w-full h-2 rounded-full bg-[var(--bg-elevated)] overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all duration-300"
                            style={{
                              width: `${pct}%`,
                              backgroundColor: "var(--brand)",
                            }}
                          />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
