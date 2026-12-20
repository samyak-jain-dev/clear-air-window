import { useCallback, useEffect, useState } from 'react';
import { fetchCaptainAdvisory } from '../lib/api';
import { formatTimestamp, getConfidenceStyle } from '../lib/aqi';
import type {
  AdvisoryResponse,
  BriefingOverallStatus,
  DashboardResponse,
  ForecastTrendDirection,
} from '../types/dashboard';

interface AiCaptainsBriefingProps {
  data: DashboardResponse;
}

function getStatusBadgeStyle(status: BriefingOverallStatus): { fg: string; bg: string } {
  switch (status) {
    case 'Favourable':
      return { fg: 'var(--aqi-good-fg)', bg: 'var(--aqi-good-bg)' };
    case 'Caution':
      return { fg: 'var(--aqi-mod-fg)', bg: 'var(--aqi-mod-bg)' };
    case 'Unsuitable':
      return { fg: 'var(--aqi-vpoor-fg)', bg: 'var(--aqi-vpoor-bg)' };
    default:
      return { fg: 'var(--aqi-unavail-fg)', bg: 'var(--aqi-unavail-bg)' };
  }
}

function getTrendLabel(direction: ForecastTrendDirection): string {
  switch (direction) {
    case 'improving':
      return 'Trend: Improving later today';
    case 'worsening':
      return 'Trend: Worsening later today';
    case 'steady':
      return 'Trend: Steady across forecast hours';
    default:
      return 'Trend: Hourly forecast unavailable';
  }
}

export function AiCaptainsBriefing({ data }: AiCaptainsBriefingProps) {
  const [result, setResult] = useState<AdvisoryResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const loadBriefing = useCallback(
    async (forceRefresh: boolean) => {
      if (forceRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);

      try {
        const response = await fetchCaptainAdvisory(data, { forceRefresh });
        setResult(response);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to generate the Captain Briefing right now.',
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [data],
  );

  useEffect(() => {
    void loadBriefing(false);
  }, [loadBriefing]);

  const briefing = result?.briefing ?? null;
  const statusStyle = briefing ? getStatusBadgeStyle(briefing.overall_status) : null;
  const confidenceStyle = briefing
    ? getConfidenceStyle(briefing.data_quality.confidence)
    : null;
  const windowConfidenceStyle = briefing
    ? getConfidenceStyle(briefing.best_practice_window.confidence)
    : null;

  return (
    <section
      id="captains-briefing"
      aria-labelledby="briefing-heading"
      className="rounded-xl border p-5 sm:p-6"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-default)',
      }}
    >
      <div className="flex flex-col gap-3 border-b pb-4 sm:flex-row sm:items-start sm:justify-between" style={{ borderColor: 'var(--border-default)' }}>
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2
              id="briefing-heading"
              className="text-xl font-bold"
              style={{ color: 'var(--ink-primary)' }}
            >
              {briefing?.title ?? "AI Captain's Briefing"}
            </h2>
            {briefing && statusStyle && (
              <span
                className="rounded px-2.5 py-0.5 text-xs font-bold"
                style={{ backgroundColor: statusStyle.bg, color: statusStyle.fg }}
              >
                {briefing.overall_status}
              </span>
            )}
            {briefing && confidenceStyle && (
              <span
                className="rounded px-2.5 py-0.5 text-xs font-semibold"
                style={{ backgroundColor: confidenceStyle.bg, color: confidenceStyle.fg }}
              >
                {briefing.data_quality.confidence} confidence
              </span>
            )}
          </div>
          <p className="text-sm" style={{ color: 'var(--ink-secondary)' }}>
            Structured practice briefing grounded in the recommendation engine, sensor distance, and reading freshness.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {result && (
            <div className="text-left sm:text-right">
              <p className="font-mono-tabular text-xs" style={{ color: 'var(--ink-secondary)' }}>
                Updated {formatTimestamp(result.generatedAt)} IST
              </p>
              <p className="font-mono-tabular text-xs" style={{ color: 'var(--ink-secondary)' }}>
                {result.source === 'gemini'
                  ? `Google AI Studio (${result.modelUsed})`
                  : 'Deterministic rules briefing'}
                {result.cached ? ' | Cached' : ''}
              </p>
            </div>
          )}

          <button
            type="button"
            onClick={() => void loadBriefing(true)}
            disabled={loading || refreshing}
            className="btn-secondary min-h-[44px] rounded-lg border px-4 text-sm font-semibold disabled:opacity-60"
          >
            {refreshing ? 'Refreshing briefing...' : 'Refresh briefing'}
          </button>
        </div>
      </div>

      {loading && !briefing && (
        <div role="status" aria-live="polite" className="mt-5 space-y-4">
          <p className="text-sm font-medium" style={{ color: 'var(--ink-secondary)' }}>
            Analyzing station readings, distances, freshness, and hourly forecasts...
          </p>
          <div className="briefing-skeleton h-20 w-full rounded-lg" />
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="briefing-skeleton h-32 rounded-lg" />
            <div className="briefing-skeleton h-32 rounded-lg" />
            <div className="briefing-skeleton h-32 rounded-lg" />
            <div className="briefing-skeleton h-32 rounded-lg" />
          </div>
        </div>
      )}

      {error && !loading && (
        <div
          role="alert"
          className="mt-5 rounded-lg border p-4"
          style={{
            backgroundColor: 'var(--aqi-vpoor-bg)',
            borderColor: 'var(--aqi-vpoor-fg)',
            color: 'var(--aqi-vpoor-fg)',
          }}
        >
          <p className="text-sm font-bold">Could not load Captain&apos;s Briefing</p>
          <p className="mt-1 text-sm">{error}</p>
          <button
            type="button"
            onClick={() => void loadBriefing(true)}
            className="btn-primary mt-3 min-h-[44px] rounded-lg px-4 text-sm font-semibold"
          >
            Retry briefing
          </button>
        </div>
      )}

      {briefing && (
        <div className="mt-5 space-y-5">
          {result?.fallbackReason && (
            <div
              role="status"
              className="rounded-lg border px-3.5 py-2.5 text-xs font-medium"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                borderColor: 'var(--border-default)',
                color: 'var(--ink-secondary)',
              }}
            >
              {result.fallbackReason}
            </div>
          )}

          <div
            className="rounded-xl border p-4 sm:p-5"
            style={{
              backgroundColor: 'var(--bg-subtle)',
              borderColor:
                briefing.overall_status === 'Unsuitable'
                  ? 'var(--aqi-vpoor-fg)'
                  : 'var(--accent-bg)',
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wide" style={{ color: 'var(--accent-text)' }}>
                Captain&apos;s Final Briefing (20 to 30 sec read)
              </h3>
              <span className="font-mono-tabular text-xs" style={{ color: 'var(--ink-secondary)' }}>
                {getTrendLabel(briefing.trend_direction)}
              </span>
            </div>
            <p className="mt-2 text-base font-medium leading-relaxed" style={{ color: 'var(--ink-primary)' }}>
              {briefing.captain_summary}
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <article
              className="rounded-xl border p-4"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                borderColor: 'var(--border-default)',
              }}
            >
              <h3 className="text-sm font-bold" style={{ color: 'var(--ink-primary)' }}>
                Today&apos;s Air Quality Summary
              </h3>
              <p className="mt-2 text-sm leading-relaxed" style={{ color: 'var(--ink-secondary)' }}>
                {briefing.summary}
              </p>
              <p className="font-mono-tabular mt-3 text-xs" style={{ color: 'var(--ink-secondary)' }}>
                {getTrendLabel(briefing.trend_direction)}
              </p>
            </article>

            <article
              className="rounded-xl border p-4"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                borderColor: 'var(--border-default)',
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold" style={{ color: 'var(--ink-primary)' }}>
                  Best Practice Time
                </h3>
                {windowConfidenceStyle && (
                  <span
                    className="font-mono-tabular rounded px-2 py-0.5 text-xs font-semibold"
                    style={{
                      backgroundColor: windowConfidenceStyle.bg,
                      color: windowConfidenceStyle.fg,
                    }}
                  >
                    {briefing.best_practice_window.confidence} confidence
                  </span>
                )}
              </div>

              <p className="font-mono-tabular mt-2 text-lg font-bold" style={{ color: 'var(--ink-primary)' }}>
                {briefing.best_practice_window.available &&
                briefing.best_practice_window.start &&
                briefing.best_practice_window.end
                  ? `${briefing.best_practice_window.start} - ${briefing.best_practice_window.end} IST`
                  : 'No suitable outdoor window'}
              </p>
              <p className="mt-1.5 text-sm leading-relaxed" style={{ color: 'var(--ink-secondary)' }}>
                {briefing.best_practice_window.reason}
              </p>
            </article>

            <article
              className="rounded-xl border p-4"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                borderColor: 'var(--border-default)',
              }}
            >
              <h3 className="text-sm font-bold" style={{ color: 'var(--ink-primary)' }}>
                Ground Recommendation
              </h3>
              <p className="mt-2 text-base font-bold" style={{ color: 'var(--ink-primary)' }}>
                {briefing.recommended_ground.name ?? 'No outdoor ground recommended'}
              </p>
              <p className="mt-1.5 text-sm leading-relaxed" style={{ color: 'var(--ink-secondary)' }}>
                {briefing.recommended_ground.reason}
              </p>
              <p
                className="mt-2 border-t pt-2 text-xs leading-relaxed"
                style={{
                  borderColor: 'var(--border-default)',
                  color: 'var(--ink-secondary)',
                }}
              >
                <strong style={{ color: 'var(--ink-primary)' }}>Other grounds: </strong>
                {briefing.recommended_ground.alternatives_note}
              </p>
            </article>

            <article
              className="rounded-xl border p-4"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                borderColor: 'var(--border-default)',
              }}
            >
              <h3 className="text-sm font-bold" style={{ color: 'var(--ink-primary)' }}>
                Health and Safety Advisory
              </h3>
              <ul className="mt-2 space-y-1.5 text-sm" style={{ color: 'var(--ink-secondary)' }}>
                {briefing.safety_advisory.map((item, idx) => (
                  <li key={`${item}-${idx}`} className="flex gap-2 leading-relaxed">
                    <span aria-hidden="true" style={{ color: 'var(--accent-text)' }}>
                      •
                    </span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </article>
          </div>

          <div
            className="rounded-lg border p-4 text-xs"
            style={{
              backgroundColor: 'var(--bg-subtle)',
              borderColor: 'var(--border-default)',
              color: 'var(--ink-secondary)',
            }}
          >
            <div className="flex flex-wrap items-center gap-x-6 gap-y-1.5">
              <span>
                <strong style={{ color: 'var(--ink-primary)' }}>Data freshness: </strong>
                {briefing.data_quality.freshness}
              </span>
              <span>
                <strong style={{ color: 'var(--ink-primary)' }}>Confidence: </strong>
                {briefing.data_quality.confidence}
              </span>
              <span className="font-mono-tabular">
                <strong style={{ color: 'var(--ink-primary)' }}>Latest station report: </strong>
                {formatTimestamp(briefing.data_quality.latest_observation_at)}
              </span>
              <span>
                <strong style={{ color: 'var(--ink-primary)' }}>Sources: </strong>
                {briefing.data_quality.sources.join(', ') || 'Unavailable'}
              </span>
            </div>

            {briefing.data_quality.limitations.length > 0 && (
              <div className="mt-2.5 border-t pt-2.5" style={{ borderColor: 'var(--border-default)' }}>
                <p className="font-semibold" style={{ color: 'var(--ink-primary)' }}>
                  Data limitations to keep in mind:
                </p>
                <ul className="mt-1 list-disc space-y-0.5 pl-4">
                  {briefing.data_quality.limitations.map((limitation, idx) => (
                    <li key={`${limitation}-${idx}`}>{limitation}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
