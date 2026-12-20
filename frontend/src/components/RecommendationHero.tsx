import { useEffect, useState } from 'react';
import { fetchCaptainAdvisory } from '../lib/api';
import { formatTimestamp, getAqiBadgeStyle, getConfidenceStyle } from '../lib/aqi';
import type { AdvisoryResponse, DashboardResponse } from '../types/dashboard';

interface RecommendationHeroProps {
  data: DashboardResponse;
  onInspectRecommendedGround: (groundId: string) => void;
}

export function RecommendationHero({
  data,
  onInspectRecommendedGround,
}: RecommendationHeroProps) {
  const { recommendation, evaluatedAt, isDemo } = data;
  const [advisory, setAdvisory] = useState<AdvisoryResponse | null>(null);
  const [advisoryLoading, setAdvisoryLoading] = useState(false);
  const [advisoryError, setAdvisoryError] = useState<string | null>(null);

  useEffect(() => {
    setAdvisory(null);
    setAdvisoryError(null);
  }, [data.mode, data.evaluatedAt]);

  const aqiStyle = getAqiBadgeStyle(recommendation.category);
  const confidenceStyle = getConfidenceStyle(recommendation.confidence);

  const handleGenerateBriefing = async () => {
    setAdvisoryLoading(true);
    setAdvisoryError(null);
    try {
      const result = await fetchCaptainAdvisory(data);
      setAdvisory(result);
    } catch (err) {
      setAdvisoryError(
        err instanceof Error ? err.message : 'Unable to generate captain briefing right now.',
      );
    } finally {
      setAdvisoryLoading(false);
    }
  };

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

        {recommendation.recommendedGroundId && (
          <div className="mt-5">
            <button
              type="button"
              onClick={() => onInspectRecommendedGround(recommendation.recommendedGroundId!)}
              className="min-h-[44px] rounded-lg px-4 text-sm font-semibold transition-colors"
              style={{
                backgroundColor: 'var(--accent-bg)',
                color: 'var(--accent-ink)',
              }}
            >
              Inspect {recommendation.recommendedGroundName} on map & trend
            </button>
          </div>
        )}
      </div>

      <aside
        aria-label="Captain practice briefing"
        className="flex flex-col justify-between rounded-xl border p-5 lg:col-span-4"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-default)',
        }}
      >
        <div>
          <h2 className="text-base font-bold" style={{ color: 'var(--ink-primary)' }}>
            Captain&apos;s Practice Briefing
          </h2>
          <p className="mt-1 text-sm" style={{ color: 'var(--ink-secondary)' }}>
            Generate a concise squad message from the current AQI, sensor distance, and freshness verdict.
          </p>

          {advisoryLoading && (
            <p
              role="status"
              className="mt-4 rounded-lg p-3 text-sm"
              style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--ink-secondary)' }}
            >
              Drafting practice briefing from current station readings...
            </p>
          )}

          {advisoryError && (
            <p
              role="alert"
              className="mt-4 rounded-lg p-3 text-sm"
              style={{ backgroundColor: 'var(--aqi-vpoor-bg)', color: 'var(--aqi-vpoor-fg)' }}
            >
              {advisoryError}
            </p>
          )}

          {advisory && !advisoryLoading && (
            <div
              className="mt-4 rounded-lg border p-3.5 text-sm leading-relaxed"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                borderColor: 'var(--border-default)',
                color: 'var(--ink-primary)',
              }}
            >
              <p>{advisory.advisory}</p>
              <p className="font-mono-tabular mt-2 text-xs" style={{ color: 'var(--ink-secondary)' }}>
                Source: {advisory.source === 'gemini' ? `Google AI Studio (${advisory.modelUsed})` : 'Deterministic Scoring Engine'}
              </p>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={handleGenerateBriefing}
          disabled={advisoryLoading}
          className="mt-5 min-h-[44px] w-full rounded-lg border px-4 text-sm font-semibold transition-colors disabled:opacity-60"
          style={{
            borderColor: 'var(--border-strong)',
            backgroundColor: 'var(--bg-subtle)',
            color: 'var(--ink-primary)',
          }}
        >
          {advisoryLoading ? 'Drafting briefing...' : advisory ? 'Regenerate briefing' : 'Draft squad briefing'}
        </button>
      </aside>
    </section>
  );
}
