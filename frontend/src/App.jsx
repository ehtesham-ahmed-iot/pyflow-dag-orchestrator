import { useCallback, useEffect, useMemo, useState } from "react";
import { Search, X } from "lucide-react";
import { api } from "./api";
import Sidebar from "./components/Sidebar";
import TopBar from "./components/TopBar";
import {
  SkeletonCard,
  SkeletonTable,
  ToastContainer,
} from "./components/UiPrimitives";
import AlertsPage from "./pages/AlertsPage";
import DagsPage from "./pages/DagsPage";
import DataPage from "./pages/DataPage";
import OverviewPage from "./pages/OverviewPage";
import RunsPage from "./pages/RunsPage";
import SettingsPage from "./pages/SettingsPage";

const PAGE_TITLES = {
  overview: "Overview",
  dags: "DAGs",
  runs: "Runs",
  data: "Data",
  alerts: "Alerts",
  settings: "Settings",
};

export default function App() {
  const [activePage, setActivePage] = useState("overview");
  const [theme, setTheme] = useState(() => {
    try {
      return localStorage.getItem("pyflow-theme") || "dark";
    } catch {
      return "dark";
    }
  });
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [pollIntervalMs, setPollIntervalMs] = useState(1500);

  const [dags, setDags] = useState([]);
  const [selectedDagId, setSelectedDagId] = useState(null);
  const [dagDetail, setDagDetail] = useState(null);
  const [runs, setRuns] = useState([]);
  const [selectedRunId, setSelectedRunId] = useState(null);
  const [selectedRun, setSelectedRun] = useState(null);
  const [runDrawerOpen, setRunDrawerOpen] = useState(false);
  const [selectedTaskId, setSelectedTaskId] = useState(null);
  const [logs, setLogs] = useState([]);
  const [metrics, setMetrics] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isConnected, setIsConnected] = useState(true);
  const [toasts, setToasts] = useState([]);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    try {
      localStorage.setItem("pyflow-theme", theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  const addToast = useCallback((title, message = "", type = "success", extra = {}) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { id, title, message, type, ...extra }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 5500);
  }, []);

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const loadAll = useCallback(async (showErrorToast = false) => {
    try {
      const [dagRes, runRes, metricsRes] = await Promise.all([
        api.getDags(),
        api.getRuns(null, 100),
        api.getMetrics(),
      ]);

      setDags(dagRes.dags || []);
      setRuns(runRes.runs || []);
      setMetrics(metricsRes);
      setIsConnected(true);

      setSelectedDagId((prev) => {
        if (prev && (dagRes.dags || []).some((d) => d.dag_id === prev)) return prev;
        return dagRes.dags?.[0]?.dag_id || null;
      });

      setSelectedRunId((prev) => {
        const allRuns = runRes.runs || [];
        if (prev && allRuns.some((r) => r.run_id === prev)) return prev;
        return allRuns[0]?.run_id || null;
      });
      return true;
    } catch (err) {
      setIsConnected(false);
      if (showErrorToast) addToast("Connection error", err.message, "error");
      return false;
    } finally {
      setIsLoading(false);
    }
  }, [addToast]);

  const loadDagDetail = useCallback(async () => {
    if (!selectedDagId) {
      setDagDetail(null);
      return;
    }
    try {
      const detail = await api.getDag(selectedDagId);
      setDagDetail(detail);
    } catch {
      // handled on next poll
    }
  }, [selectedDagId]);

  const loadRunDetails = useCallback(async () => {
    const activeRunIdForPage =
      activePage === "dags"
        ? runs.find((r) => r.run_id === selectedRunId && r.dag_id === selectedDagId)?.run_id ||
          runs.find((r) => r.dag_id === selectedDagId)?.run_id ||
          null
        : selectedRunId;

    if (!activeRunIdForPage) {
      setSelectedRun(null);
      setLogs([]);
      return;
    }
    try {
      const [runData, logData] = await Promise.all([
        api.getRun(activeRunIdForPage),
        api.getRunLogs(activeRunIdForPage),
      ]);
      setSelectedRun(runData);
      setLogs(logData.logs || []);
    } catch {
      // handled on next poll
    }
  }, [activePage, runs, selectedDagId, selectedRunId]);

  useEffect(() => {
    loadAll(false);
  }, [loadAll]);

  useEffect(() => {
    loadDagDetail();
  }, [loadDagDetail]);

  useEffect(() => {
    loadRunDetails();
  }, [loadRunDetails]);

  useEffect(() => {
    if (!pollIntervalMs) return undefined;
    const timer = setInterval(() => {
      loadAll(false);
      loadDagDetail();
      loadRunDetails();
    }, pollIntervalMs);
    return () => clearInterval(timer);
  }, [loadAll, loadDagDetail, loadRunDetails, pollIntervalMs]);

  async function handleManualRefresh() {
    if (isRefreshing) return;
    setIsRefreshing(true);
    const minSpin = new Promise((resolve) => setTimeout(resolve, 400));
    const [ok] = await Promise.all([
      loadAll(true),
      loadDagDetail(),
      loadRunDetails(),
      minSpin,
    ]);
    setIsRefreshing(false);
    if (ok) {
      addToast("Refreshed", "DAGs, runs, logs, and metrics updated", "success");
    }
  }

  async function handleTrigger(dagId) {
    try {
      const created = await api.triggerDag(dagId);
      setSelectedDagId(dagId);
      setSelectedRunId(created.run_id);
      setSelectedTaskId(null);
      addToast("DAG triggered", `${dagId} run ${created.run_id} started`, "success");
      await loadAll(false);
      await loadDagDetail();
      await loadRunDetails();
    } catch (err) {
      addToast("Trigger failed", err.message, "error");
    }
  }

  async function handleTogglePause(dag) {
    try {
      if (dag.is_paused) {
        await api.resumeDag(dag.dag_id);
        addToast("DAG resumed", `${dag.dag_id} can now be triggered`, "success");
      } else {
        await api.pauseDag(dag.dag_id);
        addToast("DAG paused", `${dag.dag_id} triggers are now paused`, "warning");
      }
      await loadAll(false);
      await loadDagDetail();
    } catch (err) {
      addToast("Action failed", err.message, "error");
    }
  }

  async function handleBackfill(dagId, start, end) {
    try {
      const res = await api.backfillDag(dagId, start, end);
      if (res.runs && res.runs.length > 0) {
        setSelectedRunId(res.runs[0].run_id);
      }
      addToast(
        "Backfill started",
        `Created ${res.count} run(s) for ${dagId} (${start} to ${end})`,
        "success"
      );
      await loadAll(false);
      await loadDagDetail();
      await loadRunDetails();
    } catch (err) {
      addToast("Backfill failed", err.message, "error");
    }
  }

  const derivedAlerts = useMemo(() => {
    const items = [];
    for (const run of runs) {
      for (const task of run.tasks || []) {
        if (task.status === "failed" || (task.error && task.attempt > 0)) {
          items.push({
            id: `${run.run_id}-${task.id}`,
            dag_id: run.dag_id,
            run_id: run.run_id,
            task_id: task.task_id,
            status: task.status,
            attempt: task.attempt,
            max_retries: task.max_retries,
            error: task.error || "Task execution failed",
            timestamp: task.finished_at || task.started_at || run.started_at,
          });
        }
      }
    }
    return items;
  }, [runs]);

  const runningCount = useMemo(
    () => runs.filter((r) => r.status === "running" || r.status === "queued").length,
    [runs]
  );

  function inspectRunInDrawer(runId, taskId = null) {
    setSelectedRunId(runId);
    setSelectedTaskId(taskId);
    setRunDrawerOpen(true);
    setActivePage("runs");
  }

  return (
    <div className="min-h-screen flex bg-[var(--bg-app)] text-[var(--text-primary)]">
      <Sidebar
        activePage={activePage}
        onNavigate={setActivePage}
        alertCount={derivedAlerts.filter((a) => a.status === "failed").length}
        runningCount={runningCount}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 flex flex-col min-w-0">
        <TopBar
          pageTitle={PAGE_TITLES[activePage] || "PyFlow"}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          isConnected={isConnected}
          isRefreshing={isRefreshing}
          onRefresh={handleManualRefresh}
          theme={theme}
          onToggleTheme={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
        />

        <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto space-y-5">
          {/* Mobile search input */}
          <div className="relative sm:hidden">
            <Search
              size={14}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search DAGs, runs, tasks..."
              aria-label="Search DAGs, runs, or tasks"
              className="w-full h-9 pl-8 pr-8 rounded-[var(--radius-sm)] border text-xs"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: "var(--border)",
                color: "var(--text-primary)",
              }}
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"
                aria-label="Clear search"
              >
                <X size={13} />
              </button>
            )}
          </div>

          {isLoading ? (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <SkeletonCard />
                <SkeletonCard />
                <SkeletonCard />
                <SkeletonCard />
              </div>
              <SkeletonTable rows={5} />
            </div>
          ) : activePage === "overview" ? (
            <OverviewPage
              metrics={metrics}
              runs={runs}
              alerts={derivedAlerts}
              searchQuery={searchQuery}
              onInspectRun={(runId) => inspectRunInDrawer(runId)}
              onNavigate={setActivePage}
            />
          ) : activePage === "dags" ? (
            <DagsPage
              dags={dags}
              selectedDagId={selectedDagId}
              dagDetail={dagDetail}
              runs={runs}
              activeRun={
                selectedRun?.dag_id === selectedDagId
                  ? selectedRun
                  : runs.find((r) => r.dag_id === selectedDagId) || null
              }
              logs={logs}
              selectedTaskId={selectedTaskId}
              searchQuery={searchQuery}
              onSelectDag={(dagId) => {
                setSelectedDagId(dagId);
                const latestForDag = runs.find((r) => r.dag_id === dagId);
                setSelectedRunId(latestForDag ? latestForDag.run_id : null);
                setSelectedTaskId(null);
              }}
              onSelectRun={(runId) => setSelectedRunId(runId)}
              onSelectTask={setSelectedTaskId}
              onTrigger={handleTrigger}
              onTogglePause={handleTogglePause}
              onBackfill={handleBackfill}
            />
          ) : activePage === "runs" ? (
            <RunsPage
              runs={runs}
              dags={dags}
              drawerRun={
                selectedRun?.run_id === selectedRunId
                  ? selectedRun
                  : runs.find((r) => r.run_id === selectedRunId) || null
              }
              drawerOpen={runDrawerOpen}
              logs={logs}
              selectedTaskId={selectedTaskId}
              searchQuery={searchQuery}
              onOpenRun={(runId) => {
                setSelectedRunId(runId);
                setSelectedTaskId(null);
                setRunDrawerOpen(true);
              }}
              onCloseDrawer={() => setRunDrawerOpen(false)}
              onSelectTask={setSelectedTaskId}
            />
          ) : activePage === "data" ? (
            <DataPage
              searchQuery={searchQuery}
              onToast={addToast}
              onInspectRun={(runId) => inspectRunInDrawer(runId)}
              onRefreshAll={() => loadAll(false)}
            />
          ) : activePage === "alerts" ? (
            <AlertsPage
              alerts={derivedAlerts}
              dags={dags}
              searchQuery={searchQuery}
              onInspectRun={inspectRunInDrawer}
            />
          ) : (
            <SettingsPage
              theme={theme}
              onSetTheme={setTheme}
              pollIntervalMs={pollIntervalMs}
              onSetPollInterval={setPollIntervalMs}
              isConnected={isConnected}
              metrics={metrics}
            />
          )}
        </main>
      </div>

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
