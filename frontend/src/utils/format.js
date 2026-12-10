export function formatDuration(seconds) {
  if (seconds == null) return "-";
  if (seconds < 1) return `${Math.round(seconds * 1000)} ms`;
  if (seconds < 60) return `${seconds.toFixed(2)}s`;
  const mins = Math.floor(seconds / 60);
  const rem = (seconds % 60).toFixed(1);
  return `${mins}m ${rem}s`;
}

export function formatTimestamp(iso) {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  });
}

export function formatIstDate(iso) {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "-";
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(d);
}

export function formatIstTime(iso) {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "-";
  return `${new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  }).format(d)} IST`;
}

export function formatTimeAgo(iso) {
  if (!iso) return "-";
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86400)}d ago`;
}

export function getDayKey(iso) {
  if (!iso) return null;
  return iso.slice(0, 10);
}

/**
 * Maps a task in a DAG run to one of 5 visual states:
 * - "running" (blue with pulse)
 * - "success" (green)
 * - "failed"  (red)
 * - "ready"   (amber: retrying or queued with all upstream tasks succeeded)
 * - "waiting" (grey: queued waiting on parents, or no run selected)
 */
export function getTaskDisplayStatus(taskId, runTasksById, dagTaskDefById) {
  const runTask = runTasksById?.[taskId];
  if (!runTask) return "waiting";
  if (runTask.status === "running") return "running";
  if (runTask.status === "success") return "success";
  if (runTask.status === "failed") return "failed";
  if (runTask.status === "retrying") return "ready";

  const def = dagTaskDefById?.[taskId];
  const deps = def?.depends_on || [];
  if (deps.length === 0) return "ready";
  const allParentsSucceeded = deps.every(
    (parentId) => runTasksById?.[parentId]?.status === "success"
  );
  return allParentsSucceeded ? "ready" : "waiting";
}
