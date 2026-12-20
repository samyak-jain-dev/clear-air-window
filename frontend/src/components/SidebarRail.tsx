import { useEffect } from 'react';
import type { ThemeMode } from '../hooks/useTheme';

interface SidebarRailProps {
  expanded: boolean;
  onToggleExpand: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  activeSection: string;
  onSelectSection: (sectionId: string) => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onRefresh: () => void;
  refreshing: boolean;
}

const NAV_ITEMS = [
  { id: 'overview-row', label: 'Overview & Heatmap', short: 'Map' },
  { id: 'metrics-row', label: 'Environment & Trend', short: 'Trend' },
  { id: 'forecast-row', label: 'Forecast & Watchlist', short: 'Watch' },
  { id: 'ml-forecast', label: 'ML 48h Forecast', short: 'ML' },
  { id: 'historical-analytics', label: 'Historical Analytics', short: 'History' },
  { id: 'alerts-panel', label: 'Alerts & Thresholds', short: 'Alerts' },
  { id: 'captains-briefing', label: "AI Captain's Briefing", short: 'Brief' },
  { id: 'practice-windows', label: 'Practice Windows', short: 'Slots' },
];

function NavIcon({ id }: { id: string }) {
  switch (id) {
    case 'overview-row':
      return (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
          <rect x="3" y="3" width="7" height="7" rx="1.5" />
          <rect x="14" y="3" width="7" height="7" rx="1.5" />
          <rect x="3" y="14" width="7" height="7" rx="1.5" />
          <rect x="14" y="14" width="7" height="7" rx="1.5" />
        </svg>
      );
    case 'metrics-row':
      return (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
          <path d="M4 19h16" />
          <path d="M6 15l4-5 4 3 4-6" />
        </svg>
      );
    case 'forecast-row':
      return (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
          <rect x="3" y="4" width="18" height="16" rx="2" />
          <path d="M3 10h18M9 4v16M15 4v16" />
        </svg>
      );
    case 'ml-forecast':
      return (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
          <path d="M3 17l5-5 4 3 6-8 3 2" />
          <path d="M16 7h5v5" />
        </svg>
      );
    case 'historical-analytics':
      return (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
          <path d="M4 20V10M10 20V4M16 20v-7M22 20v-4" />
        </svg>
      );
    case 'alerts-panel':
      return (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.73 21a2 2 0 0 1-3.46 0" />
        </svg>
      );
    case 'captains-briefing':
      return (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
          <path d="M6 4h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z" />
          <path d="M8 9h8M8 13h8M8 17h5" />
        </svg>
      );
    default:
      return (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5l3 2" />
        </svg>
      );
  }
}

export function SidebarRail({
  expanded,
  onToggleExpand,
  mobileOpen,
  onCloseMobile,
  activeSection,
  onSelectSection,
  theme,
  onToggleTheme,
  onRefresh,
  refreshing,
}: SidebarRailProps) {
  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCloseMobile();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileOpen, onCloseMobile]);

  const handleNavClick = (sectionId: string) => {
    onSelectSection(sectionId);
    onCloseMobile();
  };

  return (
    <>
      <aside
        aria-label="Dashboard sections"
        className={`hidden lg:flex lg:flex-col lg:justify-between lg:border-r lg:sticky lg:top-0 lg:h-dvh shrink-0 transition-[width] duration-150 ${
          expanded ? 'w-56' : 'w-[70px]'
        }`}
        style={{
          backgroundColor: 'var(--bg-rail)',
          borderColor: 'var(--border-default)',
        }}
      >
        <div className="flex flex-col gap-6 p-3">
          <a
            href="#overview-row"
            onClick={() => handleNavClick('overview-row')}
            className="flex min-h-[44px] items-center gap-3 rounded-xl px-2 no-underline"
            style={{ color: 'var(--ink-primary)' }}
          >
            <span
              className="font-mono-tabular inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-xs font-bold"
              style={{
                backgroundColor: 'var(--accent-bg)',
                color: 'var(--accent-ink)',
              }}
            >
              CAW
            </span>
            {expanded && (
              <span className="truncate text-sm font-bold tracking-tight">Clear Air Window</span>
            )}
          </a>

          <nav aria-label="Primary dashboard navigation" className="flex flex-col gap-1.5">
            {NAV_ITEMS.map((item) => {
              const active = activeSection === item.id;
              return (
                <a
                  key={item.id}
                  href={`#${item.id}`}
                  data-active={active}
                  onClick={() => handleNavClick(item.id)}
                  aria-label={item.label}
                  title={expanded ? undefined : item.label}
                  className={`rail-link flex min-h-[44px] items-center gap-3 rounded-xl border border-transparent px-3 text-sm font-medium no-underline ${
                    expanded ? 'justify-start' : 'justify-center'
                  }`}
                >
                  <NavIcon id={item.id} />
                  {expanded && <span className="truncate">{item.label}</span>}
                </a>
              );
            })}
          </nav>
        </div>

        <div className="flex flex-col gap-1.5 border-t p-3" style={{ borderColor: 'var(--border-default)' }}>
          <button
            type="button"
            onClick={onRefresh}
            disabled={refreshing}
            aria-label="Refresh air-quality readings"
            title={expanded ? undefined : 'Refresh readings'}
            className={`rail-link flex min-h-[44px] items-center gap-3 rounded-xl px-3 text-sm font-medium disabled:opacity-50 ${
              expanded ? 'justify-start' : 'justify-center'
            }`}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
              <path d="M21 12a9 9 0 1 1-2.64-6.36" />
              <path d="M21 3v6h-6" />
            </svg>
            {expanded && <span>{refreshing ? 'Refreshing...' : 'Refresh data'}</span>}
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            title={expanded ? undefined : theme === 'dark' ? 'Light mode' : 'Dark mode'}
            className={`rail-link flex min-h-[44px] items-center gap-3 rounded-xl px-3 text-sm font-medium ${
              expanded ? 'justify-start' : 'justify-center'
            }`}
          >
            {theme === 'dark' ? (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
                <circle cx="12" cy="12" r="4" />
                <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
              </svg>
            ) : (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
                <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
              </svg>
            )}
            {expanded && <span>{theme === 'dark' ? 'Light mode' : 'Dark mode'}</span>}
          </button>

          <button
            type="button"
            onClick={onToggleExpand}
            aria-expanded={expanded}
            aria-label={expanded ? 'Collapse navigation rail' : 'Expand navigation rail'}
            title={expanded ? 'Collapse rail' : 'Expand rail'}
            className={`rail-link flex min-h-[44px] items-center gap-3 rounded-xl px-3 text-sm font-medium ${
              expanded ? 'justify-start' : 'justify-center'
            }`}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
              {expanded ? <path d="M15 18l-6-6 6-6" /> : <path d="M9 18l6-6-6-6" />}
            </svg>
            {expanded && <span>Collapse</span>}
          </button>
        </div>
      </aside>

      {mobileOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Mobile dashboard navigation"
          className="fixed inset-0 z-50 flex lg:hidden"
        >
          <button
            type="button"
            aria-label="Close navigation menu"
            onClick={onCloseMobile}
            className="fixed inset-0 bg-black/60"
          />
          <div
            className="relative z-10 flex w-72 max-w-[82vw] flex-col justify-between border-r p-4"
            style={{
              backgroundColor: 'var(--bg-rail)',
              borderColor: 'var(--border-default)',
            }}
          >
            <div>
              <div className="flex items-center justify-between pb-4 border-b" style={{ borderColor: 'var(--border-default)' }}>
                <span className="text-base font-bold" style={{ color: 'var(--ink-primary)' }}>
                  Clear Air Window
                </span>
                <button
                  type="button"
                  onClick={onCloseMobile}
                  className="btn-secondary min-h-[44px] rounded-lg px-3 text-xs font-semibold"
                >
                  Close
                </button>
              </div>
              <nav aria-label="Mobile sections" className="mt-4 flex flex-col gap-1.5">
                {NAV_ITEMS.map((item) => (
                  <a
                    key={item.id}
                    href={`#${item.id}`}
                    data-active={activeSection === item.id}
                    onClick={() => handleNavClick(item.id)}
                    className="rail-link flex min-h-[44px] items-center gap-3 rounded-xl px-3 text-sm font-medium no-underline"
                  >
                    <NavIcon id={item.id} />
                    <span>{item.label}</span>
                  </a>
                ))}
              </nav>
            </div>
            <button
              type="button"
              onClick={onToggleTheme}
              className="btn-secondary min-h-[44px] w-full rounded-lg px-3 text-sm font-semibold"
            >
              {theme === 'dark' ? 'Switch to Light mode' : 'Switch to Dark mode'}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
