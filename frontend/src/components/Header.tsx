import type { ThemeMode } from '../hooks/useTheme';
import type { DataMode } from '../types/dashboard';

interface HeaderProps {
  mode: DataMode;
  onModeChange: (mode: DataMode) => void;
  onRefresh: () => void;
  refreshing: boolean;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onOpenMobileMenu: () => void;
}

const MODE_OPTIONS: Array<{ value: DataMode; label: string }> = [
  { value: 'live', label: 'Live API' },
  { value: 'demo_stale', label: 'Demo: Stale vs Fresh' },
  { value: 'demo_severe', label: 'Demo: Severe Smog' },
];

export function Header({
  mode,
  onModeChange,
  onRefresh,
  refreshing,
  theme,
  onToggleTheme,
  onOpenMobileMenu,
}: HeaderProps) {
  return (
    <header
      className="border-b px-4 py-3.5 sm:px-6"
      style={{
        backgroundColor: 'var(--bg-canvas)',
        borderColor: 'var(--border-default)',
      }}
    >
      <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onOpenMobileMenu}
              aria-label="Open navigation menu"
              className="btn-secondary inline-flex min-h-[44px] items-center justify-center rounded-lg px-3 text-xs font-semibold lg:hidden"
            >
              Menu
            </button>
            <div>
              <h1
                className="text-lg font-bold tracking-tight sm:text-xl"
                style={{ color: 'var(--ink-primary)' }}
              >
                Air Quality Dashboard · Delhi NCR
              </h1>
              <p className="text-xs" style={{ color: 'var(--ink-secondary)' }}>
                Clear Air Window | Campus Cricket Practice Advisory
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            className="btn-secondary inline-flex min-h-[44px] items-center justify-center rounded-lg px-3 text-xs font-semibold lg:hidden"
          >
            {theme === 'dark' ? 'Light' : 'Dark'}
          </button>
        </div>

        <nav
          aria-label="Data source and refresh controls"
          className="flex flex-wrap items-center gap-2"
        >
          <div
            role="group"
            aria-label="Select air-quality data source"
            className="flex flex-wrap gap-1 rounded-xl border p-1"
            style={{
              borderColor: 'var(--border-default)',
              backgroundColor: 'var(--bg-surface)',
            }}
          >
            {MODE_OPTIONS.map((option) => {
              const active = mode === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onModeChange(option.value)}
                  className={`min-h-[44px] rounded-lg px-3 text-xs font-semibold transition-colors sm:text-sm ${
                    active ? 'btn-primary' : 'rail-link'
                  }`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onRefresh}
            disabled={refreshing}
            className="btn-secondary min-h-[44px] rounded-xl px-4 text-xs font-semibold disabled:opacity-60 sm:text-sm"
          >
            {refreshing ? 'Refreshing...' : mode === 'live' ? 'Refresh live data' : 'Reload scenario'}
          </button>
        </nav>
      </div>
    </header>
  );
}
