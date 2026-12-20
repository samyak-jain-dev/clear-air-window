import type { DataMode } from '../types/dashboard';
import type { ThemeMode } from '../hooks/useTheme';

interface HeaderProps {
  mode: DataMode;
  onModeChange: (mode: DataMode) => void;
  onRefresh: () => void;
  refreshing: boolean;
  theme: ThemeMode;
  onToggleTheme: () => void;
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
}: HeaderProps) {
  return (
    <header
      className="sticky top-0 z-30 border-b"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-default)',
      }}
    >
      <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-3 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center justify-between gap-3">
          <div>
            <a
              href="#decision-verdict"
              className="text-lg font-bold tracking-tight no-underline"
              style={{ color: 'var(--ink-primary)' }}
            >
              Clear Air Window
            </a>
            <p className="text-xs" style={{ color: 'var(--ink-secondary)' }}>
              Delhi NCR Campus Cricket Practice Advisory
            </p>
          </div>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border px-3 text-sm font-medium transition-colors lg:hidden"
            style={{
              borderColor: 'var(--border-default)',
              backgroundColor: 'var(--bg-subtle)',
              color: 'var(--ink-primary)',
            }}
          >
            {theme === 'light' ? 'Dark' : 'Light'}
          </button>
        </div>

        <nav
          aria-label="Data source and display controls"
          className="flex flex-wrap items-center gap-2"
        >
          <div
            role="group"
            aria-label="Select air-quality data source"
            className="flex flex-wrap gap-1 rounded-lg border p-1"
            style={{
              borderColor: 'var(--border-default)',
              backgroundColor: 'var(--bg-subtle)',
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
                  className="min-h-[44px] rounded-md px-3 text-xs font-semibold transition-colors sm:text-sm"
                  style={
                    active
                      ? {
                          backgroundColor: 'var(--accent-bg)',
                          color: 'var(--accent-ink)',
                        }
                      : {
                          backgroundColor: 'transparent',
                          color: 'var(--ink-primary)',
                        }
                  }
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
            className="min-h-[44px] rounded-lg border px-4 text-sm font-semibold transition-colors disabled:opacity-60"
            style={{
              borderColor: 'var(--border-strong)',
              backgroundColor: 'var(--bg-surface)',
              color: 'var(--ink-primary)',
            }}
          >
            {refreshing ? 'Refreshing...' : mode === 'live' ? 'Refresh live data' : 'Reload scenario'}
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
            className="hidden min-h-[44px] items-center justify-center rounded-lg border px-4 text-sm font-semibold transition-colors lg:inline-flex"
            style={{
              borderColor: 'var(--border-default)',
              backgroundColor: 'var(--bg-subtle)',
              color: 'var(--ink-primary)',
            }}
          >
            {theme === 'light' ? 'Dark mode' : 'Light mode'}
          </button>
        </nav>
      </div>
    </header>
  );
}
