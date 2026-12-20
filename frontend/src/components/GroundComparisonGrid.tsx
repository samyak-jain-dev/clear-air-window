import {
  formatPollutant,
  formatTimestamp,
  getAqiBadgeStyle,
  getConfidenceStyle,
  getFreshnessStyle,
} from '../lib/aqi';
import type { GroundEvaluation } from '../types/dashboard';

interface GroundComparisonGridProps {
  grounds: GroundEvaluation[];
  recommendedGroundId: string | null;
  selectedGroundId: string | null;
  onSelectGround: (groundId: string) => void;
}

export function GroundComparisonGrid({
  grounds,
  recommendedGroundId,
  selectedGroundId,
  onSelectGround,
}: GroundComparisonGridProps) {
  return (
    <section aria-labelledby="grounds-heading" className="space-y-4">
      <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 id="grounds-heading" className="text-xl font-bold" style={{ color: 'var(--ink-primary)' }}>
            Cricket Ground Comparison
          </h2>
          <p className="text-sm" style={{ color: 'var(--ink-secondary)' }}>
            Select any ground to inspect its hourly curve and sensor link on the map below.
          </p>
        </div>
        <p className="font-mono-tabular text-xs" style={{ color: 'var(--ink-secondary)' }}>
          {grounds.length} Delhi NCR grounds tracked
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {grounds.map((item) => {
          const isRecommended = item.ground.groundId === recommendedGroundId;
          const isSelected = item.ground.groundId === selectedGroundId;
          const aqiStyle = getAqiBadgeStyle(item.current.category);
          const freshnessStyle = getFreshnessStyle(item.freshness.status);
          const confidenceStyle = getConfidenceStyle(item.confidence);

          return (
            <article
              key={item.ground.groundId}
              className="flex flex-col justify-between rounded-xl border p-5 transition-colors"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: isSelected
                  ? 'var(--accent-bg)'
                  : isRecommended
                    ? 'var(--border-strong)'
                    : 'var(--border-default)',
                borderWidth: isSelected ? '2px' : '1px',
              }}
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-lg font-bold" style={{ color: 'var(--ink-primary)' }}>
                      {item.ground.name}
                    </h3>
                    <p className="text-xs" style={{ color: 'var(--ink-secondary)' }}>
                      {item.ground.campusZone} | {item.ground.pitchType}
                    </p>
                  </div>
                  {isRecommended && (
                    <span
                      className="shrink-0 rounded px-2 py-1 text-xs font-bold"
                      style={{
                        backgroundColor: 'var(--accent-soft)',
                        color: 'var(--accent-text)',
                      }}
                    >
                      Best Pick
                    </span>
                  )}
                </div>

                <div
                  className="mt-4 flex items-center justify-between rounded-lg p-3.5"
                  style={{ backgroundColor: aqiStyle.bg, color: aqiStyle.fg }}
                >
                  <div>
                    <span className="block text-xs font-semibold">Current AQI</span>
                    <span className="font-mono-tabular text-3xl font-bold leading-none">
                      {item.current.aqi ?? 'N/A'}
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="block text-sm font-bold">{item.current.category}</span>
                    <span className="font-mono-tabular text-xs">
                      Risk score: {item.riskScore >= 9999 ? 'N/A' : item.riskScore}
                    </span>
                  </div>
                </div>

                <dl className="mt-4 grid grid-cols-2 gap-2.5 text-sm">
                  <div
                    className="rounded-lg p-2.5"
                    style={{ backgroundColor: 'var(--bg-subtle)' }}
                  >
                    <dt className="text-xs" style={{ color: 'var(--ink-secondary)' }}>
                      PM2.5
                    </dt>
                    <dd className="font-mono-tabular mt-0.5 font-semibold" style={{ color: 'var(--ink-primary)' }}>
                      {formatPollutant(item.current.pm25)}
                    </dd>
                  </div>
                  <div
                    className="rounded-lg p-2.5"
                    style={{ backgroundColor: 'var(--bg-subtle)' }}
                  >
                    <dt className="text-xs" style={{ color: 'var(--ink-secondary)' }}>
                      PM10
                    </dt>
                    <dd className="font-mono-tabular mt-0.5 font-semibold" style={{ color: 'var(--ink-primary)' }}>
                      {formatPollutant(item.current.pm10)}
                    </dd>
                  </div>
                </dl>

                <div
                  className="mt-4 space-y-2 border-t pt-3.5 text-xs"
                  style={{ borderColor: 'var(--border-default)' }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span style={{ color: 'var(--ink-secondary)' }}>Monitoring station</span>
                    <span className="text-right font-semibold" style={{ color: 'var(--ink-primary)' }}>
                      {item.station.name}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span style={{ color: 'var(--ink-secondary)' }}>Station distance</span>
                    <span
                      className="font-mono-tabular rounded px-2 py-0.5 font-semibold"
                      style={
                        item.proximity === 'nearby'
                          ? { backgroundColor: 'var(--aqi-good-bg)', color: 'var(--aqi-good-fg)' }
                          : item.proximity === 'moderate'
                            ? { backgroundColor: 'var(--aqi-mod-bg)', color: 'var(--aqi-mod-fg)' }
                            : { backgroundColor: 'var(--aqi-vpoor-bg)', color: 'var(--aqi-vpoor-fg)' }
                      }
                    >
                      {item.proximityLabel}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span style={{ color: 'var(--ink-secondary)' }}>Last reported</span>
                    <span className="font-mono-tabular text-right" style={{ color: 'var(--ink-primary)' }}>
                      {formatTimestamp(item.current.reportedAt)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span style={{ color: 'var(--ink-secondary)' }}>Freshness</span>
                    <span
                      className="rounded px-2 py-0.5 font-semibold"
                      style={{ backgroundColor: freshnessStyle.bg, color: freshnessStyle.fg }}
                    >
                      {item.freshness.label}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span style={{ color: 'var(--ink-secondary)' }}>Data confidence</span>
                    <span
                      className="rounded px-2 py-0.5 font-bold"
                      style={{ backgroundColor: confidenceStyle.bg, color: confidenceStyle.fg }}
                    >
                      {item.confidence}
                    </span>
                  </div>

                  <p className="pt-1 leading-relaxed" style={{ color: 'var(--ink-secondary)' }}>
                    {item.confidenceReason}
                  </p>
                </div>

                {item.warnings.length > 0 && (
                  <div
                    className="mt-3 rounded-lg border px-3 py-2 text-xs font-medium"
                    style={{
                      backgroundColor: 'var(--aqi-vpoor-bg)',
                      borderColor: 'var(--aqi-vpoor-fg)',
                      color: 'var(--aqi-vpoor-fg)',
                    }}
                  >
                    {item.warnings[0]}
                  </div>
                )}
              </div>

              <button
                type="button"
                aria-pressed={isSelected}
                onClick={() => onSelectGround(item.ground.groundId)}
                className="mt-4 min-h-[44px] w-full rounded-lg border px-3 text-sm font-semibold transition-colors"
                style={
                  isSelected
                    ? {
                        backgroundColor: 'var(--accent-bg)',
                        borderColor: 'var(--accent-bg)',
                        color: 'var(--accent-ink)',
                      }
                    : {
                        backgroundColor: 'var(--bg-subtle)',
                        borderColor: 'var(--border-default)',
                        color: 'var(--ink-primary)',
                      }
                }
              >
                {isSelected ? 'Selected on map & chart' : 'View trend & sensor location'}
              </button>
            </article>
          );
        })}
      </div>
    </section>
  );
}
