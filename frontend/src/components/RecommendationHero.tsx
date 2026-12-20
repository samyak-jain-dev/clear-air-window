import { formatTimestamp, getAqiBadgeStyle, getConfidenceStyle } from '../lib/aqi';
import type { DashboardResponse } from '../types/dashboard';

interface RecommendationHeroProps {
  data: DashboardResponse;
  onInspectRecommendedGround: (groundId: string) => void;
}

export function RecommendationHero({
  data,
  onInspectRecommendedGround,
}: RecommendationHeroProps) {
  const { recommendation, evaluatedAt, isDemo, weather, grounds } = data;

  const aqiStyle = getAqiBadgeStyle(recommendation.category);
  const confidenceStyle = getConfidenceStyle(recommendation.confidence);
  const freshCount = grounds.filter((g) => g.freshness.status === 'fresh').length;
  const outdatedCount = grounds.filter((g) => g.freshness.status === 'outdated').length;

  return (
    <section
      id="decision-verdict"
      aria-labelledby="verdict-heading"
      className="grid grid-cols-1 gap-5 lg:grid-cols-12"
    >
      <div
        className="rounded-xl border p-5 sm:p-6 lg:col-span-8"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: recommendation.unsuitable ? 'var(--aqi-vpoor-fg)' : 'var(--accent-bg)',
          boxShadow: 'var(--shadow-verdict)',
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--ink-secondary)' }}>
            {recommendation.unsuitable ? 'Practice Lockout Advisory' : 'Recommended Practice Window'}
          </p>
          <p className="font-mono-tabular text-xs" style={{ color: 'var(--ink-secondary)' }}>
            Evaluated {formatTimestamp(evaluatedAt)} IST
          </p>
        </div>

        <h1
          id="verdict-heading"
          className="mt-2 text-2xl font-bold leading-tight sm:text-3xl"
          style={{ color: 'var(--ink-primary)' }}
        >
          {recommendation.headline}
        </h1>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <div
            className="inline-flex items-baseline gap-2 rounded-lg px-3.5 py-2"
            style={{ backgroundColor: aqiStyle.bg, color: aqiStyle.fg }}
          >
            <span className="text-xs font-semibold">Window AQI</span>
            <span className="font-mono-tabular text-2xl font-bold">
              {recommendation.effectiveAqi ?? 'N/A'}
            </span>
            <span className="text-sm font-semibold">{recommendation.category}</span>
          </div>

          <div
            className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold"
            style={{ backgroundColor: confidenceStyle.bg, color: confidenceStyle.fg }}
          >
            <span>Confidence:</span>
            <span>{recommendation.confidence}</span>
          </div>

          {isDemo && (
            <span
              className="rounded px-2.5 py-1 text-xs font-bold"
              style={{ backgroundColor: 'var(--aqi-mod-bg)', color: 'var(--aqi-mod-fg)' }}
            >
              Demo Scenario
            </span>
          )}
        </div>

        <div className="mt-5 border-t pt-4" style={{ borderColor: 'var(--border-default)' }}>
          <h2 className="text-sm font-bold" style={{ color: 'var(--ink-primary)' }}>
            Why this window was selected
          </h2>
          <ul className="mt-2 space-y-1.5 text-sm" style={{ color: 'var(--ink-secondary)' }}>
            {recommendation.rationale.map((line, index) => (
              <li key={`${line}-${index}`} className="flex gap-2">
                <span aria-hidden="true" style={{ color: 'var(--accent-text)' }}>
                  •
                </span>
                <span>{line}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="mt-5 flex flex-wrap gap-3">
          {recommendation.recommendedGroundId && (
            <button
              type="button"
              onClick={() => onInspectRecommendedGround(recommendation.recommendedGroundId!)}
              className="btn-primary min-h-[44px] rounded-lg px-4 text-sm font-semibold"
            >
              Inspect {recommendation.recommendedGroundName} on map & trend
            </button>
          )}
          <a
            href="#captains-briefing"
            className="btn-secondary inline-flex min-h-[44px] items-center rounded-lg border px-4 text-sm font-semibold no-underline"
          >
            Read AI Captain&apos;s Briefing
          </a>
        </div>
      </div>

      <aside
        aria-label="Field conditions and station health snapshot"
        className="flex flex-col justify-between rounded-xl border p-5 lg:col-span-4"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-default)',
        }}
      >
        <div className="space-y-4">
          <div>
            <h2 className="text-base font-bold" style={{ color: 'var(--ink-primary)' }}>
              Station & Weather Snapshot
            </h2>
            <p className="mt-1 text-xs" style={{ color: 'var(--ink-secondary)' }}>
              Inputs powering the scoring engine and Captain&apos;s Briefing.
            </p>
          </div>

          <dl className="grid grid-cols-2 gap-2.5 text-sm">
            <div className="rounded-lg p-3" style={{ backgroundColor: 'var(--bg-subtle)' }}>
              <dt className="text-xs" style={{ color: 'var(--ink-secondary)' }}>
                Fresh stations
              </dt>
              <dd className="font-mono-tabular mt-0.5 text-lg font-bold" style={{ color: 'var(--ink-primary)' }}>
                {freshCount}/{grounds.length}
              </dd>
            </div>
            <div className="rounded-lg p-3" style={{ backgroundColor: 'var(--bg-subtle)' }}>
              <dt className="text-xs" style={{ color: 'var(--ink-secondary)' }}>
                Outdated excluded
              </dt>
              <dd className="font-mono-tabular mt-0.5 text-lg font-bold" style={{ color: 'var(--ink-primary)' }}>
                {outdatedCount}
              </dd>
            </div>
          </dl>

          <div
            className="rounded-lg border p-3 text-xs"
            style={{
              backgroundColor: 'var(--bg-canvas)',
              borderColor: 'var(--border-default)',
              color: 'var(--ink-secondary)',
            }}
          >
            <p className="font-semibold" style={{ color: 'var(--ink-primary)' }}>
              Delhi NCR Surface Weather
            </p>
            {weather ? (
              <div className="mt-2 space-y-1">
                <p className="font-mono-tabular">
                  Temp: {weather.temperatureC !== null ? `${weather.temperatureC}°C` : 'N/A'} | Wind:{' '}
                  {weather.windSpeedKmh !== null ? `${weather.windSpeedKmh} km/h` : 'N/A'}
                </p>
                <p className="font-mono-tabular">
                  Humidity: {weather.humidityPercent !== null ? `${weather.humidityPercent}%` : 'N/A'}
                </p>
                <p className="pt-1 text-[11px]">
                  {weather.source} ({formatTimestamp(weather.observedAt)})
                </p>
              </div>
            ) : (
              <p className="mt-1.5">
                Live weather telemetry is not included in this snapshot. Decisions rely on air-quality observations only.
              </p>
            )}
          </div>
        </div>

        <p className="mt-4 text-xs leading-relaxed" style={{ color: 'var(--ink-secondary)' }}>
          The deterministic scoring engine remains the source of truth; AI explains the evidence without altering scores.
        </p>
      </aside>
    </section>
  );
}
