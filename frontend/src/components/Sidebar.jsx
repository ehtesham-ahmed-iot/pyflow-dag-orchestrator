import {
  Activity,
  Bell,
  Database,
  GitBranch,
  LayoutDashboard,
  Settings,
  X,
} from "lucide-react";
import PyFlowLogo from "./PyFlowLogo";

const NAV_ITEMS = [
  { id: "overview", label: "Overview", Icon: LayoutDashboard },
  { id: "dags", label: "DAGs", Icon: GitBranch },
  { id: "runs", label: "Runs", Icon: Activity },
  { id: "data", label: "Data", Icon: Database },
  { id: "alerts", label: "Alerts", Icon: Bell },
  { id: "settings", label: "Settings", Icon: Settings },
];

export default function Sidebar({
  activePage,
  onNavigate,
  alertCount = 0,
  runningCount = 0,
  mobileOpen,
  onCloseMobile,
}) {
  const navContent = (
    <div className="flex flex-col h-full">
      <div
        className="h-14 px-4 flex items-center justify-between border-b shrink-0"
        style={{ borderColor: "var(--border)" }}
      >
        <div className="flex items-center gap-2.5">
          <PyFlowLogo size={28} />
          <div>
            <div className="text-base font-bold tracking-tight text-[var(--text-primary)]">
              PyFlow
            </div>
            <div className="text-xs text-[var(--text-muted)] leading-none">
              Orchestrator
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden p-1.5 rounded-md text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          aria-label="Close navigation"
        >
          <X size={16} />
        </button>
      </div>

      <nav className="flex-1 px-3 py-4 space-y-1.5" aria-label="Primary">
        {NAV_ITEMS.map(({ id, label, Icon }) => {
          const isActive = activePage === id;
          const badge =
            id === "alerts" && alertCount > 0
              ? { val: alertCount, color: "var(--status-failed)", bg: "var(--status-failed-bg)" }
              : id === "runs" && runningCount > 0
                ? { val: runningCount, color: "var(--status-running)", bg: "var(--status-running-bg)" }
                : null;

          return (
            <button
              key={id}
              type="button"
              onClick={() => {
                onNavigate(id);
                onCloseMobile();
              }}
              className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-[var(--radius-md)] text-sm font-medium transition-colors duration-150"
              style={{
                backgroundColor: isActive ? "var(--brand-soft)" : "transparent",
                color: isActive ? "var(--brand)" : "var(--text-secondary)",
              }}
              aria-current={isActive ? "page" : undefined}
            >
              <span className="flex items-center gap-3">
                <Icon size={18} aria-hidden="true" />
                <span>{label}</span>
              </span>
              {badge && (
                <span
                  className="px-2 py-0.5 rounded-full text-[12px] font-semibold tabular-nums"
                  style={{ color: badge.color, backgroundColor: badge.bg }}
                >
                  {badge.val}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div
        className="p-3 m-3 rounded-[var(--radius-md)] border text-xs"
        style={{
          backgroundColor: "var(--bg-subtle)",
          borderColor: "var(--border)",
        }}
      >
        <div className="font-medium text-[var(--text-primary)]">Runtime Engine</div>
        <div className="text-[var(--text-muted)] mt-0.5">
          FastAPI + Redis + PostgreSQL
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop sidebar */}
      <aside
        className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 border-r h-screen sticky top-0"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--border)",
        }}
      >
        {navContent}
      </aside>

      {/* Mobile slide-over */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-xs"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside
            className="relative z-50 w-64 max-w-full h-full border-r flex flex-col"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--border)",
            }}
          >
            {navContent}
          </aside>
        </div>
      )}
    </>
  );
}
