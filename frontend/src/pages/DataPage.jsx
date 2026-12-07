import { useCallback, useEffect, useMemo, useState } from "react";
import { Database, FileSpreadsheet, PlayCircle, Table2 } from "lucide-react";
import { api } from "../api";
import { EmptyState, SkeletonTable } from "../components/UiPrimitives";

function formatBytes(bytes) {
  if (bytes == null) return "-";
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

export default function DataPage({ searchQuery, onToast, onInspectRun, onRefreshAll }) {
  const [samples, setSamples] = useState([]);
  const [demoMode, setDemoMode] = useState(false);
  const [loadingList, setLoadingList] = useState(true);
  const [selectedName, setSelectedName] = useState(null);
  const [preview, setPreview] = useState(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [runningSample, setRunningSample] = useState(false);

  const loadSamples = useCallback(async () => {
    setLoadingList(true);
    try {
      const res = await api.getSamples();
      const list = res.samples || [];
      setSamples(list);
      setDemoMode(Boolean(res.demo_mode));
      setSelectedName((prev) => {
        if (prev && list.some((s) => s.name === prev)) return prev;
        return list[0]?.name || null;
      });
    } catch (err) {
      onToast("Failed to load samples", err.message, "error");
    } finally {
      setLoadingList(false);
    }
  }, [onToast]);

  const loadPreview = useCallback(
    async (name) => {
      if (!name) {
        setPreview(null);
        return;
      }
      setLoadingPreview(true);
      try {
        const data = await api.getSample(name);
        setPreview(data);
      } catch (err) {
        onToast("Preview failed", err.message, "error");
      } finally {
        setLoadingPreview(false);
      }
    },
    [onToast]
  );

  useEffect(() => {
    loadSamples();
  }, [loadSamples]);

  useEffect(() => {
    loadPreview(selectedName);
  }, [selectedName, loadPreview]);

  const q = searchQuery.trim().toLowerCase();
  const filteredSamples = useMemo(() => {
    if (!q) return samples;
    return samples.filter((s) => s.name.toLowerCase().includes(q));
  }, [samples, q]);

  async function handleRunScenario() {
    if (!selectedName || runningSample) return;
    setRunningSample(true);
    try {
      const res = await api.runSample(selectedName);
      const run = res.run;
      onToast(
        `Scenario started: ${res.sample}`,
        `Copied to orders.csv and triggered sales_report (${run.run_id})`,
        "success",
        {
          actionLabel: `View run ${run.run_id}`,
          onAction: () => onInspectRun(run.run_id),
        }
      );
      if (onRefreshAll) await onRefreshAll();
    } catch (err) {
      onToast("Scenario run failed", err.message, "error");
    } finally {
      setRunningSample(false);
    }
  }

  if (loadingList) {
    return <SkeletonTable rows={5} />;
  }

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
      {/* Left: Samples List */}
      <aside
        className="xl:col-span-4 rounded-[var(--radius-lg)] border p-4 space-y-3 h-fit"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--border)",
          boxShadow: "var(--shadow-sm)",
        }}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Database size={16} style={{ color: "var(--brand)" }} aria-hidden="true" />
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Sample Scenarios ({filteredSamples.length})
            </h2>
          </div>
          <span className="text-xs text-[var(--text-muted)] font-mono">
            data/samples
          </span>
        </div>

        {filteredSamples.length === 0 ? (
          <EmptyState
            icon={FileSpreadsheet}
            title="No CSV samples found"
            description="Add .csv files under data/samples/ to inspect and run them here."
          />
        ) : (
          <div className="space-y-2">
            {filteredSamples.map((sample) => {
              const isSelected = sample.name === selectedName;
              return (
                <button
                  key={sample.name}
                  type="button"
                  onClick={() => setSelectedName(sample.name)}
                  className="w-full text-left rounded-[var(--radius-md)] border p-3.5 transition-all"
                  style={{
                    backgroundColor: isSelected
                      ? "var(--brand-soft)"
                      : "var(--bg-subtle)",
                    borderColor: isSelected ? "var(--brand)" : "var(--border)",
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold font-mono text-[var(--text-primary)] truncate">
                      {sample.name}
                    </span>
                    <span className="text-[12px] text-[var(--text-muted)] tabular-nums shrink-0">
                      {formatBytes(sample.size_bytes)}
                    </span>
                  </div>
                  <div className="mt-1.5 text-[12px] text-[var(--text-secondary)] tabular-nums">
                    {sample.row_count} {sample.row_count === 1 ? "row" : "rows"}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </aside>

      {/* Right: Preview Table + Run Scenario */}
      <section
        className="xl:col-span-8 rounded-[var(--radius-lg)] border overflow-hidden min-w-0"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--border)",
          boxShadow: "var(--shadow-sm)",
        }}
      >
        {!selectedName ? (
          <EmptyState
            icon={Table2}
            title="Select a CSV file"
            description="Choose a sample file from the left to preview its rows and run it against sales_report."
          />
        ) : (
          <>
            <div
              className="px-5 py-4 border-b flex flex-wrap items-center justify-between gap-3"
              style={{ borderColor: "var(--border)" }}
            >
              <div className="min-w-0">
                <h2 className="text-base font-bold font-mono text-[var(--text-primary)] truncate">
                  {selectedName}
                </h2>
                <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                  {preview
                    ? `${preview.total_rows} total row(s) (${formatBytes(
                        preview.size_bytes
                      )})${preview.total_rows > 50 ? " — showing first 50" : ""}`
                    : "Loading preview..."}
                </p>
              </div>

              <button
                type="button"
                onClick={handleRunScenario}
                disabled={runningSample || !demoMode}
                title={
                  demoMode
                    ? "Copy this file to data/orders.csv and trigger sales_report"
                    : "Enable DEMO_MODE=true on the API to run scenarios from UI"
                }
                className="h-9 px-4 rounded-[var(--radius-sm)] inline-flex items-center gap-2 text-xs font-semibold transition-opacity hover:opacity-90 disabled:opacity-50"
                style={{
                  backgroundColor: "var(--brand)",
                  color: "var(--brand-fg)",
                }}
              >
                <PlayCircle size={15} aria-hidden="true" />
                <span>{runningSample ? "Running..." : "Run this scenario"}</span>
              </button>
            </div>

            {!demoMode && (
              <div
                className="px-5 py-2.5 border-b text-xs"
                style={{
                  backgroundColor: "var(--status-ready-bg)",
                  borderColor: "var(--border)",
                  color: "var(--status-ready)",
                }}
              >
                Read-only mode: set <code>DEMO_MODE=true</code> on the backend to enable running scenarios from the console.
              </div>
            )}

            {loadingPreview ? (
              <div className="p-5">
                <SkeletonTable rows={4} />
              </div>
            ) : !preview || preview.rows.length === 0 ? (
              <EmptyState
                icon={Table2}
                title="Header-only CSV (0 data rows)"
                description={
                  preview?.columns?.length
                    ? `Columns present: ${preview.columns.join(", ")}`
                    : "This file contains no rows."
                }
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
                      <th className="py-3 px-4 font-medium w-12">#</th>
                      {preview.columns.map((col) => (
                        <th key={col} className="py-3 px-4 font-mono font-medium">
                          {col}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {preview.rows.map((row, idx) => (
                      <tr
                        key={idx}
                        className="border-b border-[var(--border)] last:border-0 hover:bg-[var(--bg-hover)] transition-colors"
                      >
                        <td className="py-2.5 px-4 text-[var(--text-muted)] tabular-nums">
                          {idx + 1}
                        </td>
                        {preview.columns.map((col) => (
                          <td
                            key={col}
                            className="py-2.5 px-4 font-mono text-[var(--text-primary)]"
                          >
                            {row[col] ?? ""}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}
