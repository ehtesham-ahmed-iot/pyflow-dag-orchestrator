import { Menu, Moon, RefreshCw, Search, Sun, X } from "lucide-react";

export default function TopBar({
  pageTitle,
  searchQuery,
  onSearchChange,
  isConnected,
  isRefreshing,
  onRefresh,
  theme,
  onToggleTheme,
  onOpenMobileMenu,
}) {
  return (
    <header
      className="sticky top-0 z-30 h-14 px-4 sm:px-6 border-b flex items-center justify-between gap-3 backdrop-blur-md"
      style={{
        backgroundColor: "var(--bg-surface)",
        borderColor: "var(--border)",
      }}
    >
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          className="lg:hidden p-2 rounded-[var(--radius-sm)] border text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors"
          style={{ borderColor: "var(--border)" }}
          aria-label="Open navigation menu"
        >
          <Menu size={16} />
        </button>
        <h1 className="text-sm sm:text-base font-semibold tracking-tight text-[var(--text-primary)] truncate">
          {pageTitle}
        </h1>
      </div>

      <div className="flex items-center gap-2 sm:gap-3 flex-1 justify-end max-w-xl">
        <div className="relative flex-1 max-w-xs hidden sm:block">
          <Search
            size={14}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search DAGs, runs, tasks..."
            aria-label="Search DAGs, runs, or tasks"
            className="w-full h-9 pl-8 pr-7 rounded-[var(--radius-sm)] border text-xs transition-colors"
            style={{
              backgroundColor: "var(--bg-subtle)",
              borderColor: "var(--border)",
              color: "var(--text-primary)",
            }}
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange("")}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              aria-label="Clear search"
            >
              <X size={13} />
            </button>
          )}
        </div>

        {/* Live connection status pill */}
        <div
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs font-medium whitespace-nowrap"
          style={{
            backgroundColor: isConnected
              ? "var(--status-success-bg)"
              : "var(--status-failed-bg)",
            borderColor: "transparent",
            color: isConnected ? "var(--status-success)" : "var(--status-failed)",
          }}
          title={isConnected ? "Connected to FastAPI backend" : "Backend unreachable"}
        >
          <span
            className={`w-2 h-2 rounded-full ${isConnected ? "animate-pulse" : ""}`}
            style={{
              backgroundColor: isConnected
                ? "var(--status-success)"
                : "var(--status-failed)",
            }}
          />
          <span className="hidden md:inline">
            {isConnected ? "Live" : "Offline"}
          </span>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={isRefreshing}
          className="h-9 px-3 rounded-[var(--radius-sm)] border inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] disabled:opacity-60 transition-colors"
          style={{ borderColor: "var(--border)" }}
          aria-label="Refresh data"
        >
          <RefreshCw
            size={14}
            className={isRefreshing ? "animate-spin" : ""}
            aria-hidden="true"
          />
          <span className="hidden md:inline">Refresh</span>
        </button>

        <button
          type="button"
          onClick={onToggleTheme}
          className="h-9 w-9 rounded-[var(--radius-sm)] border inline-flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors"
          style={{ borderColor: "var(--border)" }}
          aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
          title={theme === "dark" ? "Light theme" : "Dark theme"}
        >
          {theme === "dark" ? <Sun size={15} /> : <Moon size={15} />}
        </button>
      </div>
    </header>
  );
}
