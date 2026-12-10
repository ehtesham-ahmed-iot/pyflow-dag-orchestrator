import { useMemo, useState } from "react";
import { CalendarRange, GitBranch, Pause, Play, PlayCircle } from "lucide-react";
import DagGraph from "../components/DagGraph";
import LiveLogsPanel from "../components/LiveLogsPanel";
import StatusBadge from "../components/StatusBadge";
import { EmptyState } from "../components/UiPrimitives";
import { formatDuration, formatTimeAgo } from "../utils/format";

export default function DagsPage({
  dags,
  selectedDagId,
  dagDetail,
  runs,
  activeRun,
  logs,
  selectedTaskId,
  searchQuery,
  onSelectDag,
  onSelectRun,
  onSelectTask,
  onTrigger,
  onTogglePause,
  onBackfill,
}) {
  const [startDate, setStartDate] = useState("2026-01-01");
  const [endDate, setEndDate] = useState("2026-01-07");

  const q = searchQuery.trim().toLowerCase();
  const filteredDags = useMemo(() => {
    if (!q) return dags;
    return dags.filter(
      (d) =>
        d.dag_id.toLowerCase().includes(q) ||
        (d.description || "").toLowerCase().includes(q)
    );
  }, [dags, q]);

  const selectedDag = dags.find((d) => d.dag_id === selectedDagId);
  const dagRuns = useMemo(
    () => runs.filter((r) => r.dag_id === selectedDagId),
    [runs, selectedDagId]
  );

  const taskIds = useMemo(
    () => (dagDetail?.tasks || []).map((t) => t.task_id),
    [dagDetail]
  );

  if (dags.length === 0) {
    return (
      <div
        className="rounded-[var(--radius-lg)] border p-6"
        style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--border)" }}
      >
        <EmptyState
          icon={GitBranch}
          title="No DAGs found"
          description="Add a Python DAG file inside the dags/ folder or register one via POST /dags."
        />
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
      {/* Left: DAG List */}
      <aside
        className="xl:col-span-4 rounded-[var(--radius-lg)] border p-4 space-y-3 h-fit"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--border)",
          boxShadow: "var(--shadow-sm)",
        }}
      >
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">
            Pipelines ({filteredDags.length})
          </h2>
          <span className="text-xs text-[var(--text-muted)]">Select to inspect</span>
        </div>

        {filteredDags.length === 0 ? (
          <EmptyState
            icon={GitBranch}
            title="No matching DAGs"
            description={`No DAG matches "${searchQuery}".`}
          />
        ) : (
          <div className="space-y-2">
            {filteredDags.map((dag) => {
              const isSelected = dag.dag_id === selectedDagId;
              return (
                <div
                  key={dag.dag_id}
                  onClick={() => onSelectDag(dag.dag_id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onSelectDag(dag.dag_id);
                    }
                  }}
                  role="button"
                  tabIndex={0}
                  className="rounded-[var(--radius-md)] border p-3.5 transition-all cursor-pointer"
                  style={{
                    backgroundColor: isSelected
                      ? "var(--brand-soft)"
                      : "var(--bg-subtle)",
                    borderColor: isSelected ? "var(--brand)" : "var(--border)",
                  }}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[var(--text-primary)] font-mono truncate">
                        {dag.dag_id}
                      </div>
                      {dag.description && (
                        <p className="text-xs text-[var(--text-secondary)] mt-0.5 line-clamp-2">
                          {dag.description}
                        </p>
                      )}
                    </div>
                    <StatusBadge status={dag.is_paused ? "paused" : "active"} />
                  </div>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[12px] text-[var(--text-muted)]">
                    <span>
                      {dag.task_count} tasks • {dag.schedule || "manual"}
                    </span>
                    {dag.latest_run ? (
                      <div className="flex items-center gap-1.5">
                        <StatusBadge status={dag.latest_run.status} />
                        <span>{formatTimeAgo(dag.latest_run.started_at)}</span>
                      </div>
                    ) : (
                      <span>No runs yet</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </aside>

      {/* Right: Graph + Controls + Logs */}
      <div className="xl:col-span-8 space-y-5 min-w-0">
        {selectedDag && (
          <section
            className="rounded-[var(--radius-lg)] border p-4 sm:p-5 space-y-4"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--border)",
              boxShadow: "var(--shadow-sm)",
            }}
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-bold font-mono text-[var(--text-primary)]">
                    {selectedDag.dag_id}
                  </h2>
                  <StatusBadge
                    status={selectedDag.is_paused ? "paused" : "active"}
                  />
                </div>
                <p className="text-xs text-[var(--text-secondary)] mt-1">
                  {selectedDag.description || "Python workflow DAG"}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {dagRuns.length > 0 && (
                  <select
                    value={activeRun?.run_id || ""}
                    onChange={(e) => {
                      onSelectRun(e.target.value);
                      onSelectTask(null);
                    }}
                    aria-label="Select run to display on DAG graph"
                    className="h-8 px-2.5 rounded-[var(--radius-sm)] border text-xs font-mono"
                    style={{
                      backgroundColor: "var(--bg-subtle)",
                      borderColor: "var(--border)",
                      color: "var(--text-primary)",
                    }}
                  >
                    {dagRuns.slice(0, 15).map((r) => (
                      <option key={r.run_id} value={r.run_id}>
                        {r.run_id} ({r.status})
                      </option>
                    ))}
                  </select>
                )}

                <button
                  type="button"
                  onClick={() => onTogglePause(selectedDag)}
                  className="h-8 px-3 rounded-[var(--radius-sm)] border inline-flex items-center gap-1.5 text-xs font-medium transition-colors hover:bg-[var(--bg-hover)]"
                  style={{
                    borderColor: "var(--border)",
                    color: "var(--text-primary)",
                  }}
                >
                  {selectedDag.is_paused ? (
                    <>
                      <Play size={13} aria-hidden="true" />
                      <span>Resume</span>
                    </>
                  ) : (
                    <>
                      <Pause size={13} aria-hidden="true" />
                      <span>Pause</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => onTrigger(selectedDag.dag_id)}
                  className="h-8 px-3.5 rounded-[var(--radius-sm)] inline-flex items-center gap-1.5 text-xs font-semibold transition-opacity hover:opacity-90"
                  style={{
                    backgroundColor: "var(--brand)",
                    color: "var(--brand-fg)",
                  }}
                >
                  <PlayCircle size={14} aria-hidden="true" />
                  <span>Trigger Run</span>
                </button>
              </div>
            </div>

            {/* Active run summary strip + Backfill form */}
            <div
              className="flex flex-wrap items-center justify-between gap-3 py-2.5 px-3 rounded-[var(--radius-md)] border text-xs"
              style={{
                backgroundColor: "var(--bg-subtle)",
                borderColor: "var(--border)",
              }}
            >
              <div className="flex flex-wrap items-center gap-3">
                {activeRun ? (
                  <>
                    <span className="text-[var(--text-muted)]">Viewing run:</span>
                    <code className="font-mono font-semibold text-[var(--text-primary)]">
                      {activeRun.run_id}
                    </code>
                    <StatusBadge status={activeRun.status} />
                    <span className="text-[var(--text-muted)]">
                      Duration: {formatDuration(activeRun.duration_seconds)}
                    </span>
                  </>
                ) : (
                  <span className="text-[var(--text-muted)]">
                    No runs yet — trigger to watch live node states
                  </span>
                )}
              </div>

              <form
                className="flex flex-wrap items-center gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  onBackfill(selectedDag.dag_id, startDate, endDate);
                }}
              >
                <span className="inline-flex items-center gap-1 text-[var(--text-secondary)] font-medium">
                  <CalendarRange size={13} aria-hidden="true" />
                  Backfill:
                </span>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  aria-label="Backfill start date"
                  className="h-8 px-2 rounded-[var(--radius-sm)] border text-xs"
                  style={{
                    backgroundColor: "var(--bg-surface)",
                    borderColor: "var(--border)",
                    color: "var(--text-primary)",
                  }}
                />
                <span className="text-[var(--text-muted)]">to</span>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  aria-label="Backfill end date"
                  className="h-8 px-2 rounded-[var(--radius-sm)] border text-xs"
                  style={{
                    backgroundColor: "var(--bg-surface)",
                    borderColor: "var(--border)",
                    color: "var(--text-primary)",
                  }}
                />
                <button
                  type="submit"
                  className="h-8 px-3 rounded-[var(--radius-sm)] border text-xs font-medium hover:bg-[var(--bg-hover)] transition-colors"
                  style={{
                    backgroundColor: "var(--bg-surface)",
                    borderColor: "var(--border)",
                    color: "var(--text-primary)",
                  }}
                >
                  Run Backfill
                </button>
              </form>
            </div>

            <DagGraph
              dagDetail={dagDetail}
              activeRun={activeRun}
              selectedTaskId={selectedTaskId}
              onSelectTask={onSelectTask}
            />
          </section>
        )}

        <LiveLogsPanel
          logs={logs}
          run={activeRun}
          taskIds={taskIds}
          taskFilter={selectedTaskId}
          onTaskFilterChange={onSelectTask}
          runId={activeRun?.run_id}
        />
      </div>
    </div>
  );
}
