import {
  Ban,
  CheckCircle2,
  Clock,
  Loader2,
  PauseCircle,
  PlayCircle,
  RotateCw,
  XCircle,
} from "lucide-react";

const STATUS_STYLES = {
  success: {
    color: "var(--status-success)",
    bg: "var(--status-success-bg)",
    Icon: CheckCircle2,
  },
  failed: {
    color: "var(--status-failed)",
    bg: "var(--status-failed-bg)",
    Icon: XCircle,
  },
  upstream_failed: {
    color: "var(--status-waiting)",
    bg: "var(--status-waiting-bg)",
    Icon: Ban,
  },
  running: {
    color: "var(--status-running)",
    bg: "var(--status-running-bg)",
    Icon: Loader2,
    spin: true,
  },
  retrying: {
    color: "var(--status-ready)",
    bg: "var(--status-ready-bg)",
    Icon: RotateCw,
    spin: true,
  },
  ready: {
    color: "var(--status-ready)",
    bg: "var(--status-ready-bg)",
    Icon: Clock,
  },
  queued: {
    color: "var(--status-ready)",
    bg: "var(--status-ready-bg)",
    Icon: Clock,
  },
  waiting: {
    color: "var(--status-waiting)",
    bg: "var(--status-waiting-bg)",
    Icon: Clock,
  },
  paused: {
    color: "var(--status-waiting)",
    bg: "var(--status-waiting-bg)",
    Icon: PauseCircle,
  },
  active: {
    color: "var(--status-success)",
    bg: "var(--status-success-bg)",
    Icon: PlayCircle,
  },
};

export default function StatusBadge({ status }) {
  const key = (status || "waiting").toLowerCase();
  const cfg = STATUS_STYLES[key] || STATUS_STYLES.waiting;
  const Icon = cfg.Icon;

  return (
    <span
      className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium capitalize whitespace-nowrap"
      style={{
        color: cfg.color,
        backgroundColor: cfg.bg,
      }}
    >
      <Icon
        size={12}
        className={cfg.spin ? "animate-spin" : ""}
        aria-hidden="true"
      />
      <span>{key}</span>
    </span>
  );
}
