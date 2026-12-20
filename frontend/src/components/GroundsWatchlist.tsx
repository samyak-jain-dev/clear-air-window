import {
  formatTimestamp,
  getAqiBadgeStyle,
  getConfidenceStyle,
  getFreshnessStyle,
} from '../lib/aqi';
import type { AqiCategory, GroundEvaluation } from '../types/dashboard';

interface GroundsWatchlistProps {
  grounds: GroundEvaluation[];
  recommendedGroundId: string | null;
  selectedGroundId: string;
  onSelectGround: (groundId: string) => void;
}

function getBarColor(category: AqiCategory | 'Unavailable', outdated: boolean): string {
  if (outdated) return '#64748b';
  switch (category) {
    case 'Good':
      return 'var(--aqi-good-solid)';
    case 'Satisfactory':
      return 'var(--aqi-sat-solid)';
    case 'Moderate':
      return 'var(--aqi-mod-solid)';
    case 'Poor':
    case 'Unhealthy for Sensitive Groups':
      return 'var(--aqi-poor-solid)';
    case 'Very Poor':
    case 'Unhealthy':
    case 'Very Unhealthy':
      return 'var(--aqi-vpoor-solid)';
    case 'Severe':
    case 'Hazardous':
      return 'var(--aqi-severe-solid)';
    default:
      return '#64748b';
  }
}

export function GroundsWatchlist({
  grounds,
  recommendedGroundId,
  selectedGroundId,
  onSelectGround,
}: GroundsWatchlistProps) {
  return (
    <section
      id="grounds-watchlist"
      aria-labelledby="watchlist-heading"
      className="dash-card flex h-full flex-col justify-between p-5"
    >
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 id="watchlist-heading" className="text-base font-bold" style={{ color: 'var(--ink-primary)' }}>
              Cricket Grounds Watchlist
            </h2>
            <p className="mt-0.5 text-xs" style={{ color: 'var(--ink-secondary)' }}>
              Comparing AQI, sensor distance, freshness, and confidence. Click a ground to inspect it.
            </p>
          </div>
          <span className="font-mono-tabular text-xs" style={{ color: 'var(--ink-secondary)' }}>
            {grounds.length} grounds
          </span>
        </div>

        <div className="mt-4 space-y-2.5">
          {grounds.map((item) => {
            const isSelected = item.ground.groundId === selectedGroundId;
            const isBest = item.ground.groundId === recommendedGroundId;
            const isOutdated =
              item.freshness.status === 'outdated' || item.freshness.status === 'missing';
            const aqi = item.current.aqi;
            const barPercent = aqi !== null ? Math.min(100, Math.max(8, Math.round((aqi / 500) * 100))) : 0;
            const aqiStyle = getAqiBadgeStyle(item.current.category);
            const freshnessStyle = getFreshnessStyle(item.freshness.status);
            const confidenceStyle = getConfidenceStyle(item.confidence);

            return (
              <button
                key={item.ground.groundId}
                type="button"
                aria-pressed={isSelected}
                onClick={() => onSelectGround(item.ground.groundId)}
                className="watchlist-row w-full rounded-xl border p-3.5 text-left"
                style={{
                  backgroundColor: isSelected ? 'var(--bg-subtle)' : 'transparent',
                  borderColor: isSelected ? 'var(--accent-bg)' : 'var(--border-default)',
                }}
              >
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-12 sm:items-center">
                  <div className="sm:col-span-4">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-sm font-bold" style={{ color: 'var(--ink-primary)' }}>
                        {item.ground.name}
                      </span>
                      {isBest && (
                        <span
                          className="rounded px-1.5 py-0.5 text-[10px] font-bold"
                          style={{
                            backgroundColor: 'var(--accent-soft)',
                            color: 'var(--accent-text)',
                          }}
                        >
                          Best Pick
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                      {item.station.name} · {item.distanceKm.toFixed(1)} km ({item.proximity})
                    </p>
                  </div>

                  <div className="sm:col-span-4">
                    <div className="flex items-center justify-between text-xs">
                      <span
                        className="font-mono-tabular rounded px-1.5 py-0.5 text-[11px] font-bold"
                        style={{ backgroundColor: aqiStyle.bg, color: aqiStyle.fg }}
                      >
                        {aqi ?? 'N/A'} · {item.current.category}
                      </span>
                      <span className="font-mono-tabular text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                        Risk {item.riskScore >= 9999 ? 'N/A' : item.riskScore}
                      </span>
                    </div>
                    <div
                      className="mt-2 h-2 w-full overflow-hidden rounded-full"
                      style={{ backgroundColor: 'var(--bg-canvas)' }}
                    >
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${barPercent}%`,
                          backgroundColor: getBarColor(item.current.category, isOutdated),
                        }}
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 sm:col-span-4 sm:flex-col sm:items-end">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className="rounded px-2 py-0.5 text-[11px] font-semibold"
                        style={{ backgroundColor: freshnessStyle.bg, color: freshnessStyle.fg }}
                      >
                        {item.freshness.label}
                      </span>
                      <span
                        className="rounded px-2 py-0.5 text-[11px] font-bold"
                        style={{ backgroundColor: confidenceStyle.bg, color: confidenceStyle.fg }}
                      >
                        {item.confidence}
                      </span>
                    </div>
                    <span className="font-mono-tabular text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                      {formatTimestamp(item.current.reportedAt)}
                    </span>
                  </div>
                </div>

                {item.warnings.length > 0 && (
                  <p className="mt-2 text-[11px] font-medium" style={{ color: 'var(--aqi-vpoor-fg)' }}>
                    {item.warnings[0]}
                  </p>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
