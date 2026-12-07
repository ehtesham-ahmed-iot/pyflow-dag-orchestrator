import { AlertCircle, ArrowUpRight, CheckCircle2, Info, X } from "lucide-react";

export function ToastContainer({ toasts, onDismiss }) {
  if (!toasts || toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-full px-4 sm:px-0 pointer-events-none"
    >
      {toasts.map((toast) => {
        const isErr = toast.type === "error";
        const isWarn = toast.type === "warning";
        const accent = isErr
          ? "var(--status-failed)"
          : isWarn
            ? "var(--status-ready)"
            : "var(--status-success)";
        const Icon = isErr ? AlertCircle : isWarn ? Info : CheckCircle2;

        return (
          <div
            key={toast.id}
            role="status"
            className="pointer-events-auto flex items-start gap-3 px-3.5 py-3 rounded-[var(--radius-md)] border transition-all duration-200"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--border-strong)",
              boxShadow: "var(--shadow-md)",
            }}
          >
            <Icon
              size={16}
              style={{ color: accent }}
              className="mt-0.5 shrink-0"
              aria-hidden="true"
            />
            <div className="flex-1 min-w-0">
              <div className="text-xs font-semibold text-[var(--text-primary)]">
                {toast.title}
              </div>
              {toast.message && (
                <div className="text-xs text-[var(--text-secondary)] mt-0.5 break-words">
                  {toast.message}
                </div>
              )}
              {toast.actionLabel && toast.onAction && (
                <button
                  type="button"
                  onClick={() => {
                    toast.onAction();
                    onDismiss(toast.id);
                  }}
                  className="mt-1.5 inline-flex items-center gap-1 text-xs font-semibold hover:underline"
                  style={{ color: "var(--brand)" }}
                >
                  <span>{toast.actionLabel}</span>
                  <ArrowUpRight size={13} aria-hidden="true" />
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              className="p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors"
              aria-label="Dismiss notification"
            >
              <X size={14} />
            </button>
          </div>
        );
      })}
    </div>
  );
}

export function SkeletonCard({ rows = 3 }) {
  return (
    <div
      className="rounded-[var(--radius-lg)] border p-4 space-y-3"
      style={{
        backgroundColor: "var(--bg-surface)",
        borderColor: "var(--border)",
      }}
    >
      <div className="h-3.5 w-28 rounded skeleton-pulse" />
      <div className="h-7 w-20 rounded skeleton-pulse" />
      {rows > 2 && <div className="h-10 w-full rounded skeleton-pulse" />}
    </div>
  );
}

export function SkeletonTable({ rows = 5 }) {
  return (
    <div
      className="rounded-[var(--radius-lg)] border p-4 space-y-3"
      style={{
        backgroundColor: "var(--bg-surface)",
        borderColor: "var(--border)",
      }}
    >
      <div className="h-4 w-40 rounded skeleton-pulse" />
      <div className="space-y-2.5 pt-2">
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="h-9 w-full rounded skeleton-pulse" />
        ))}
      </div>
    </div>
  );
}

export function EmptyState({ icon: Icon, title, description, action }) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-12 px-4">
      <div
        className="w-11 h-11 rounded-full flex items-center justify-center mb-3"
        style={{
          backgroundColor: "var(--bg-elevated)",
          color: "var(--text-muted)",
        }}
      >
        {Icon && <Icon size={20} aria-hidden="true" />}
      </div>
      <h3 className="text-sm font-semibold text-[var(--text-primary)]">{title}</h3>
      {description && (
        <p className="text-xs text-[var(--text-secondary)] max-w-sm mt-1">
          {description}
        </p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
