import { useCallback, useEffect, useState } from "react";
import { api } from "./api";
import DagList from "./components/DagList";
import GanttChart from "./components/GanttChart";
import MetricsPanel from "./components/MetricsPanel";
import RunHistory from "./components/RunHistory";
import TaskLogs from "./components/TaskLogs";

export default function App() {
  const [dags, setDags] = useState([]);
  const [selectedDagId, setSelectedDagId] = useState(null);
  const [runs, setRuns] = useState([]);
  const [selectedRunId, setSelectedRunId] = useState(null);
  const [selectedRun, setSelectedRun] = useState(null);
  const [selectedTaskId, setSelectedTaskId] = useState(null);
  const [logs, setLogs] = useState([]);
  const [metrics, setMetrics] = useState(null);
  const [error, setError] = useState("");

  const loadOverview = useCallback(async () => {
    try {
      const [dagRes, runRes, metricsRes] = await Promise.all([
        api.getDags(),
        api.getRuns(selectedDagId),
        api.getMetrics(),
      ]);

      setDags(dagRes.dags);
      setRuns(runRes.runs);
      setMetrics(metricsRes);

      if (!selectedDagId && dagRes.dags.length > 0) {
        setSelectedDagId(dagRes.dags[0].dag_id);
      }

      if (runRes.runs.length > 0) {
        const stillExists = runRes.runs.some((r) => r.run_id === selectedRunId);
        if (!selectedRunId || !stillExists) {
          setSelectedRunId(runRes.runs[0].run_id);
        }
      } else {
        setSelectedRunId(null);
        setSelectedRun(null);
        setLogs([]);
      }
    } catch (err) {
      setError(err.message);
    }
  }, [selectedDagId, selectedRunId]);

  const loadRunDetails = useCallback(async () => {
    if (!selectedRunId) return;
    try {
      const [runData, logData] = await Promise.all([
        api.getRun(selectedRunId),
        api.getRunLogs(selectedRunId, selectedTaskId),
      ]);
      setSelectedRun(runData);
      setLogs(logData.logs);
    } catch (err) {
      setError(err.message);
    }
  }, [selectedRunId, selectedTaskId]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    loadRunDetails();
  }, [loadRunDetails]);

  // Poll every 1.5s so live running tasks update automatically
  useEffect(() => {
    const timer = setInterval(() => {
      loadOverview();
      loadRunDetails();
    }, 1500);
    return () => clearInterval(timer);
  }, [loadOverview, loadRunDetails]);

  async function handleTrigger(dagId) {
    setError("");
    try {
      const created = await api.triggerDag(dagId);
      setSelectedDagId(dagId);
      setSelectedRunId(created.run_id);
      setSelectedTaskId(null);
      await loadOverview();
      await loadRunDetails();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleTogglePause(dag) {
    setError("");
    try {
      if (dag.is_paused) {
        await api.resumeDag(dag.dag_id);
      } else {
        await api.pauseDag(dag.dag_id);
      }
      await loadOverview();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleBackfill(dagId, start, end) {
    setError("");
    try {
      const res = await api.backfillDag(dagId, start, end);
      if (res.runs && res.runs.length > 0) {
        setSelectedRunId(res.runs[0].run_id);
      }
      await loadOverview();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div>
      <header className="topbar">
        <div>
          <h1>PyFlow Orchestrator</h1>
          <div className="topbar-sub">
            DAG Scheduling, Retries, Backfills & Operations Console
          </div>
        </div>
        <button className="btn" onClick={loadOverview}>
          Refresh
        </button>
      </header>

      <main className="container">
        {error && (
          <div className="banner-error">
            <span>{error}</span>
            <button className="btn" onClick={() => setError("")}>
              Dismiss
            </button>
          </div>
        )}

        <MetricsPanel metrics={metrics} />

        <div className="grid-2">
          <DagList
            dags={dags}
            selectedDagId={selectedDagId}
            onSelect={(id) => {
              setSelectedDagId(id);
              setSelectedRunId(null);
              setSelectedTaskId(null);
            }}
            onTrigger={handleTrigger}
            onTogglePause={handleTogglePause}
            onBackfill={handleBackfill}
          />
          <RunHistory
            runs={runs}
            selectedRunId={selectedRunId}
            onSelectRun={(id) => {
              setSelectedRunId(id);
              setSelectedTaskId(null);
            }}
          />
        </div>

        <GanttChart
          run={selectedRun}
          selectedTaskId={selectedTaskId}
          onSelectTask={setSelectedTaskId}
        />

        <TaskLogs
          logs={logs}
          taskFilter={selectedTaskId}
          onClearFilter={() => setSelectedTaskId(null)}
        />
      </main>
    </div>
  );
}
