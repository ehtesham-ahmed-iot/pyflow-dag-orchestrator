import { BellRing, Moon, Radio, Server, Sun } from "lucide-react";
import { api } from "../api";
import StatusBadge from "../components/StatusBadge";

const POLL_OPTIONS = [
  { label: "Fast (1.5s)", value: 1500 },
  { label: "Balanced (3s)", value: 3000 },
  { label: "Relaxed (5s)", value: 5000 },
  { label: "Paused (Manual)", value: 0 },
];

export default function SettingsPage({
  theme,
  onSetTheme,
  pollIntervalMs,
  onSetPollInterval,
  isConnected,
  metrics,
}) {
  return (
    <div className="max-w-3xl space-y-5">
      {/* Appearance */}
      <section
        className="rounded-[var(--radius-lg)] border p-5 space-y-4"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--border)",
          boxShadow: "var(--shadow-sm)",
        }}
      >
        <div>
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">
            Appearance
          </h2>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            Switch between the default dark console and light mode
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {[
            { id: "dark", label: "Dark Theme", desc: "Low-glare slate surface (default)", Icon: Moon },
            { id: "light", label: "Light Theme", desc: "High-contrast daylight surface", Icon: Sun },
          ].map(({ id, label, desc, Icon }) => {
            const active = theme === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onSetTheme(id)}
                className="text-left rounded-[var(--radius-md)] border p-3.5 flex items-start gap-3 transition-colors"
                style={{
                  backgroundColor: active ? "var(--brand-soft)" : "var(--bg-subtle)",
                  borderColor: active ? "var(--brand)" : "var(--border)",
                }}
              >
                <Icon
                  size={16}
                  style={{ color: active ? "var(--brand)" : "var(--text-secondary)" }}
                  className="mt-0.5 shrink-0"
                  aria-hidden="true"
                />
                <div>
                  <div className="text-xs font-semibold text-[var(--text-primary)]">
                    {label}
                  </div>
                  <div className="text-xs text-[var(--text-muted)] mt-0.5">
                    {desc}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Polling interval */}
      <section
        className="rounded-[var(--radius-lg)] border p-5 space-y-4"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--border)",
          boxShadow: "var(--shadow-sm)",
        }}
      >
        <div className="flex items-center gap-2">
          <Radio size={15} style={{ color: "var(--brand)" }} aria-hidden="true" />
          <div>
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Live Polling Interval
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Controls how often the console polls FastAPI for run status and logs
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {POLL_OPTIONS.map((opt) => {
            const active = pollIntervalMs === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => onSetPollInterval(opt.value)}
                className="px-3 py-1.5 rounded-[var(--radius-sm)] border text-xs font-medium transition-colors"
                style={{
                  backgroundColor: active ? "var(--brand)" : "var(--bg-subtle)",
                  borderColor: active ? "var(--brand)" : "var(--border)",
                  color: active ? "var(--brand-fg)" : "var(--text-secondary)",
                }}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </section>

      {/* API Connection & Alert Config */}
      <section
        className="rounded-[var(--radius-lg)] border p-5 space-y-4"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--border)",
          boxShadow: "var(--shadow-sm)",
        }}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Server size={15} style={{ color: "var(--brand)" }} aria-hidden="true" />
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Backend Connection
            </h2>
          </div>
          <StatusBadge status={isConnected ? "active" : "failed"} />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div
            className="rounded-[var(--radius-md)] border p-3"
            style={{ backgroundColor: "var(--bg-subtle)", borderColor: "var(--border)" }}
          >
            <div className="text-[var(--text-muted)]">API Endpoint</div>
            <div className="font-mono font-semibold text-[var(--text-primary)] mt-1">
              {api.getApiBase()}
            </div>
          </div>
          <div
            className="rounded-[var(--radius-md)] border p-3"
            style={{ backgroundColor: "var(--bg-subtle)", borderColor: "var(--border)" }}
          >
            <div className="text-[var(--text-muted)]">Registered DAGs / Runs</div>
            <div className="font-mono font-semibold text-[var(--text-primary)] mt-1">
              {metrics?.total_dags ?? 0} DAGs • {metrics?.total_runs ?? 0} runs
            </div>
          </div>
        </div>

        <div
          className="rounded-[var(--radius-md)] border p-3.5 text-xs space-y-1.5"
          style={{ backgroundColor: "var(--bg-subtle)", borderColor: "var(--border)" }}
        >
          <div className="flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
            <BellRing size={13} style={{ color: "var(--status-ready)" }} aria-hidden="true" />
            <span>Alert Channels (.env configuration)</span>
          </div>
          <p className="text-[var(--text-secondary)]">
            Worker failure alerts automatically write to PostgreSQL logs and optionally send notifications via{" "}
            <code className="font-mono text-[var(--text-primary)]">ALERT_WEBHOOK_URL</code>{" "}
            (Slack/Discord) or{" "}
            <code className="font-mono text-[var(--text-primary)]">ALERT_EMAIL_TO</code>{" "}
            with <code className="font-mono text-[var(--text-primary)]">SMTP_HOST</code>.
          </p>
        </div>
      </section>
    </div>
  );
}
