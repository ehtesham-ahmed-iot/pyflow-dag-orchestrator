const API_BASE = import.meta.env.VITE_API_URL || "http://localhost:8000";

async function request(path, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.detail || `Request failed (${res.status})`);
  }
  return data;
}

export const api = {
  getApiBase: () => API_BASE,
  getRoot: () => request("/"),
  getHealth: () => request("/health"),
  getDags: () => request("/dags"),
  getDag: (dagId) => request(`/dags/${dagId}`),
  registerDag: (payload) =>
    request("/dags", { method: "POST", body: JSON.stringify(payload) }),
  triggerDag: (dagId) => request(`/dags/${dagId}/trigger`, { method: "POST" }),
  pauseDag: (dagId) => request(`/dags/${dagId}/pause`, { method: "POST" }),
  resumeDag: (dagId) => request(`/dags/${dagId}/resume`, { method: "POST" }),
  backfillDag: (dagId, startDate, endDate) =>
    request(`/dags/${dagId}/backfill`, {
      method: "POST",
      body: JSON.stringify({ start_date: startDate, end_date: endDate }),
    }),
  getRuns: (dagId, limit = 100) => {
    const params = new URLSearchParams();
    if (dagId) params.set("dag_id", dagId);
    if (limit) params.set("limit", String(limit));
    const q = params.toString();
    return request(q ? `/runs?${q}` : "/runs");
  },
  getRun: (runId) => request(`/runs/${runId}`),
  getRunLogs: (runId, taskId) => {
    const q = taskId ? `?task_id=${encodeURIComponent(taskId)}` : "";
    return request(`/runs/${runId}/logs${q}`);
  },
  getMetrics: () => request("/metrics"),
  getSamples: () => request("/samples"),
  getSample: (name) => request(`/samples/${encodeURIComponent(name)}`),
  runSample: (name) =>
    request(`/samples/${encodeURIComponent(name)}/run`, { method: "POST" }),
};
