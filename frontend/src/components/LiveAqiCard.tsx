import {
  formatTimestamp,
  getAqiBadgeStyle,
  getAqiCategoryGuidance,
  getConfidenceStyle,
  getFreshnessStyle,
  getObservationBadgeStyle,
} from '../lib/aqi';
import type { DashboardResponse, GroundEvaluation } from '../types/dashboard';

interface LiveAqiCardProps {
  data: DashboardResponse;
  selectedGround: GroundEvaluation;
}

function getGaugeColor(aqi: number | null, standard: GroundEvaluation['current']['aqiStandard']): string {
  if (aqi === null) return '#64748b';
  if (standard === 'US_AQI_FALLBACK') {
    if (aqi <= 50) return '#22c55e';
    if (aqi <= 100) return '#eab308';
    if (aqi <= 150) return '#f97316';
    if (aqi <= 200) return '#ef4444';
    if (aqi <= 300) return '#a855f7';
    return '#c026d3';
  }
  if (aqi <= 50) return '#22c55e';
  if (aqi <= 100) return '#84cc16';
  if (aqi <= 200) return '#eab308';
  if (aqi <= 300) return '#f97316';
  if (aqi <= 400) return '#ef4444';
  return '#c026d3';
}

export function LiveAqiCard({ data, selectedGround }: LiveAqiCardProps) {
  const { recommendation, evaluatedAt } = data;
  const aqi = selectedGround.current.aqi;
  const category = selectedGround.current.category;
  const aqiStyle = getAqiBadgeStyle(category);
  const obsStyle = getObservationBadgeStyle(selectedGround.current.observationType);
  const freshnessStyle = getFreshnessStyle(selectedGround.freshness.status);
  const confidenceStyle = getConfidenceStyle(selectedGround.confidence);

  const clampedRatio = aqi !== null ? Math.min(1, Math.max(0.05, aqi / 500)) : 0;
  const radius = 34;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference * (1 - clampedRatio);
  const gaugeStroke = getGaugeColor(aqi, selectedGround.current.aqiStandard);
  const scaleHeading =
    selectedGround.current.aqiStandard === 'US_AQI_FALLBACK'
      ? 'Live AQI · US AQI'
      : 'Live AQI · CPCB NAQI';

  return (
    <section
      aria-labelledby="live-aqi-heading"
      className="dash-card flex h-full flex-col justify-between p-5"
    >
      <div>
        <div className="flex items-center justify-between gap-2">
          <h2
            id="live-aqi-heading"
            className="text-xs font-bold uppercase tracking-wider"
            style={{ color: 'var(--ink-secondary)' }}
          >
            {scaleHeading}
          </h2>
          <span
            className="rounded px-2 py-0.5 text-[11px] font-semibold"
            style={{ backgroundColor: freshnessStyle.bg, color: freshnessStyle.fg }}
          >
            {selectedGround.freshness.label}
          </span>
        </div>

        <div className="mt-2 flex items-baseline justify-between gap-2">
          <p className="text-sm font-semibold" style={{ color: 'var(--ink-primary)' }}>
            {selectedGround.ground.name}
          </p>
          <span className="font-mono-tabular text-xs" style={{ color: 'var(--ink-secondary)' }}>
            {selectedGround.distanceKm.toFixed(1)} km · {selectedGround.proximity}
          </span>
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
          <span
            className="rounded px-2 py-0.5 font-semibold"
            style={{ backgroundColor: obsStyle.bg, color: obsStyle.fg }}
          >
            {selectedGround.current.observationTypeLabel}
          </span>
          <span className="font-mono-tabular" style={{ color: 'var(--ink-secondary)' }}>
            {selectedGround.current.aqiStandardLabel}
            {selectedGround.current.dominantPollutant
              ? ` · Lead: ${selectedGround.current.dominantPollutant}`
              : ''}
          </span>
        </div>

        <div className="mt-4 flex items-center justify-between gap-4">
          <div>
            <p
              className="font-mono-tabular text-5xl font-bold leading-none tracking-tight"
              style={{ color: 'var(--ink-primary)' }}
            >
              {aqi ?? 'N/A'}
            </p>
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              <span
                className="rounded px-2.5 py-0.5 text-xs font-bold"
                style={{ backgroundColor: aqiStyle.bg, color: aqiStyle.fg }}
              >
                {category}
              </span>
              <span
                className="rounded px-2 py-0.5 text-xs font-semibold"
                style={{ backgroundColor: confidenceStyle.bg, color: confidenceStyle.fg }}
              >
                {selectedGround.confidence} confidence
              </span>
            </div>
          </div>

          <div className="relative h-24 w-24 shrink-0" aria-hidden="true">
            <svg viewBox="0 0 88 88" className="h-full w-full -rotate-90">
              <circle
                cx="44"
                cy="44"
                r={radius}
                fill="none"
                stroke="var(--bg-subtle)"
                strokeWidth="8"
              />
              <circle
                cx="44"
                cy="44"
                r={radius}
                fill="none"
                stroke={gaugeStroke}
                strokeWidth="8"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={strokeDashoffset}
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="font-mono-tabular text-xs font-bold" style={{ color: 'var(--ink-primary)' }}>
                {selectedGround.riskScore >= 9999 ? 'N/A' : selectedGround.riskScore}
              </span>
              <span className="text-[10px]" style={{ color: 'var(--ink-secondary)' }}>
                Risk
              </span>
            </div>
          </div>
        </div>
        <p className="mt-2 text-xs leading-relaxed" style={{ color: 'var(--ink-secondary)' }}>
          {getAqiCategoryGuidance(category)}
        </p>
      </div>

      <div
        className="mt-3 rounded-xl border p-3.5"
        style={{
          backgroundColor: 'var(--bg-subtle)',
          borderColor: recommendation.unsuitable ? 'var(--aqi-vpoor-fg)' : 'var(--border-default)',
        }}
      >
        <p className="text-[11px] font-bold uppercase tracking-wide" style={{ color: 'var(--accent-text)' }}>
          {recommendation.unsuitable ? 'Practice Lockout' : 'Best Practice Window'}
        </p>
        <p className="mt-1 text-sm font-semibold leading-snug" style={{ color: 'var(--ink-primary)' }}>
          {recommendation.headline}
        </p>
        <div className="mt-2 flex items-center justify-between gap-2 text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
          <span className="font-mono-tabular">Evaluated {formatTimestamp(evaluatedAt)}</span>
          <a
            href="#captains-briefing"
            className="font-semibold underline underline-offset-2"
            style={{ color: 'var(--accent-text)' }}
          >
            Full briefing
          </a>
        </div>
      </div>
    </section>
  );
}
