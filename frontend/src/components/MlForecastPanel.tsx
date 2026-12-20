import { useCallback, useEffect, useState } from 'react';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { fetchMlForecast } from '../lib/api';
import { formatTimestamp, getAqiBadgeStyle } from '../lib/aqi';
import type { DataMode, MlForecastResponse } from '../types/dashboard';

interface MlForecastPanelProps {
  groundId: string;
  groundName: string;
  mode: DataMode;
}

type ChartView = 'forecast' | 'backtest';

function formatShortDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: 'numeric',
    hour12: true,
    timeZone: 'Asia/Kolkata',
  }).format(date);
}

function formatWindowRange(startIso: string, endIso: string): string {
  const fmtDate = new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    timeZone: 'Asia/Kolkata',
  });
  const fmtTime = new Intl.DateTimeFormat('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Asia/Kolkata',
  });
  const start = new Date(startIso);
  const end = new Date(endIso);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return `${startIso} - ${endIso}`;
  }
  return `${fmtDate.format(start)} · ${fmtTime.format(start)} - ${fmtTime.format(end)} IST`;
}

export function MlForecastPanel({ groundId, groundName, mode }: MlForecastPanelProps) {
  const [horizon, setHorizon] = useState<24 | 48>(48);
  const [view, setView] = useState<ChartView>('forecast');
  const [result, setResult] = useState<MlForecastResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const loadForecast = useCallback(async () => {
    if (!groundId) return;
    setLoading(true);
    setError(null);
    try {
      const response = await fetchMlForecast(groundId, horizon, mode);
      setResult(response);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to train or load ML AQI forecast.');
    } finally {
      setLoading(false);
    }
  }, [groundId, horizon, mode]);

  useEffect(() => {
    void loadForecast();
  }, [loadForecast]);

  const forecastChartData = (result?.forecast ?? []).map((pt) => ({
    label: formatShortDateTime(pt.timestamp),
    horizonHour: pt.horizonHour,
    predictedAqi: pt.predictedAqi,
    confidenceBand: [pt.lowerBound, pt.upperBound] as [number, number],
    lowerBound: pt.lowerBound,
    upperBound: pt.upperBound,
    confidencePercent: pt.confidencePercent,
    upstreamForecastAqi: pt.upstreamForecastAqi,
  }));

  const backtestChartData = (result?.backtest ?? []).map((pt) => ({
    label: formatShortDateTime(pt.timestamp),
    actualAqi: pt.actualAqi,
    predictedAqi: pt.predictedAqi,
    error: pt.error,
  }));

  const hasUpstreamComparison = forecastChartData.some((p) => p.upstreamForecastAqi !== null);

  return (
    <section
      id="ml-forecast"
      aria-labelledby="ml-forecast-heading"
      className="dash-card p-5 sm:p-6"
    >
      <div
        className="flex flex-col gap-3 border-b pb-4 xl:flex-row xl:items-start xl:justify-between"
        style={{ borderColor: 'var(--border-default)' }}
      >
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2
              id="ml-forecast-heading"
              className="text-xl font-bold"
              style={{ color: 'var(--ink-primary)' }}
            >
              ML AQI Forecasting (24 to 48 Hours)
            </h2>
            <span
              className="font-mono-tabular rounded px-2 py-0.5 text-[11px] font-semibold"
              style={{
                backgroundColor: 'var(--accent-soft)',
                color: 'var(--accent-text)',
              }}
            >
              {result?.model.usesWeatherFeatures
                ? 'Ridge AR-24 + Weather & Fourier'
                : 'Ridge AR-24 + Diurnal Fourier'}
            </span>
            {result?.observationTypeLabel && (
              <span
                className="rounded px-2 py-0.5 text-[11px] font-medium"
                style={{
                  backgroundColor: 'var(--bg-subtle)',
                  color: 'var(--ink-secondary)',
                }}
              >
                {result.observationTypeLabel}
              </span>
            )}
            {result?.isDemo && (
              <span
                className="rounded px-2 py-0.5 text-[11px] font-bold"
                style={{
                  backgroundColor: 'var(--aqi-mod-bg)',
                  color: 'var(--aqi-mod-fg)',
                }}
              >
                Demo History
              </span>
            )}
          </div>
          <p className="mt-1 text-sm" style={{ color: 'var(--ink-secondary)' }}>
            Trained on 7-day hourly observations for <strong style={{ color: 'var(--ink-primary)' }}>{groundName}</strong> with chronological walk-forward validation and expanding 90% confidence bounds.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Forecast horizon"
            className="inline-flex rounded-xl border p-1"
            style={{
              borderColor: 'var(--border-default)',
              backgroundColor: 'var(--bg-subtle)',
            }}
          >
            <button
              type="button"
              aria-pressed={horizon === 24}
              onClick={() => setHorizon(24)}
              className={`min-h-[40px] rounded-lg px-3 text-xs font-semibold ${
                horizon === 24 ? 'btn-primary' : 'rail-link'
              }`}
            >
              Next 24h
            </button>
            <button
              type="button"
              aria-pressed={horizon === 48}
              onClick={() => setHorizon(48)}
              className={`min-h-[40px] rounded-lg px-3 text-xs font-semibold ${
                horizon === 48 ? 'btn-primary' : 'rail-link'
              }`}
            >
              Next 48h
            </button>
          </div>

          <div
            role="group"
            aria-label="ML chart mode"
            className="inline-flex rounded-xl border p-1"
            style={{
              borderColor: 'var(--border-default)',
              backgroundColor: 'var(--bg-subtle)',
            }}
          >
            <button
              type="button"
              aria-pressed={view === 'forecast'}
              onClick={() => setView('forecast')}
              className={`min-h-[40px] rounded-lg px-3 text-xs font-semibold ${
                view === 'forecast' ? 'btn-primary' : 'rail-link'
              }`}
            >
              {horizon}h Forecast
            </button>
            <button
              type="button"
              aria-pressed={view === 'backtest'}
              onClick={() => setView('backtest')}
              className={`min-h-[40px] rounded-lg px-3 text-xs font-semibold ${
                view === 'backtest' ? 'btn-primary' : 'rail-link'
              }`}
            >
              Predicted vs Actual
            </button>
          </div>
        </div>
      </div>

      {loading && !result && (
        <div role="status" aria-live="polite" className="mt-5 space-y-4">
          <p className="text-sm font-medium" style={{ color: 'var(--ink-secondary)' }}>
            Training Ridge autoregressive model on 7-day station history and running walk-forward backtest...
          </p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="briefing-skeleton h-20 rounded-xl" />
            <div className="briefing-skeleton h-20 rounded-xl" />
            <div className="briefing-skeleton h-20 rounded-xl" />
            <div className="briefing-skeleton h-20 rounded-xl" />
          </div>
          <div className="briefing-skeleton h-[280px] rounded-xl" />
        </div>
      )}

      {error && !loading && (
        <div
          role="alert"
          className="mt-5 rounded-xl border p-4"
          style={{
            backgroundColor: 'var(--aqi-vpoor-bg)',
            borderColor: 'var(--aqi-vpoor-fg)',
            color: 'var(--aqi-vpoor-fg)',
          }}
        >
          <p className="text-sm font-bold">Could not load ML AQI forecast</p>
          <p className="mt-1 text-sm">{error}</p>
          <button
            type="button"
            onClick={() => void loadForecast()}
            className="btn-primary mt-3 min-h-[44px] rounded-lg px-4 text-sm font-semibold"
          >
            Retry forecast
          </button>
        </div>
      )}

      {result && result.status === 'insufficient_data' && (
        <div
          role="status"
          className="mt-5 rounded-xl border p-5 text-sm"
          style={{
            backgroundColor: 'var(--bg-subtle)',
            borderColor: 'var(--border-default)',
            color: 'var(--ink-secondary)',
          }}
        >
          <p className="font-bold" style={{ color: 'var(--ink-primary)' }}>
            Insufficient historical readings to train forecasting model
          </p>
          <p className="mt-1">{result.reason}</p>
        </div>
      )}

      {result && result.status === 'ready' && result.metrics && (
        <div className="mt-5 space-y-5">
          <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div
              className="rounded-xl border p-3.5"
              style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-default)' }}
            >
              <dt className="text-xs" style={{ color: 'var(--ink-secondary)' }}>
                Validation MAE
              </dt>
              <dd className="font-mono-tabular mt-1 text-2xl font-bold" style={{ color: 'var(--ink-primary)' }}>
                ±{result.metrics.mae} <span className="text-xs font-normal">AQI</span>
              </dd>
              <p className="mt-0.5 text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                Mean absolute error ({result.metrics.evaluatedHours}h held-out)
              </p>
            </div>

            <div
              className="rounded-xl border p-3.5"
              style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-default)' }}
            >
              <dt className="text-xs" style={{ color: 'var(--ink-secondary)' }}>
                Validation RMSE
              </dt>
              <dd className="font-mono-tabular mt-1 text-2xl font-bold" style={{ color: 'var(--ink-primary)' }}>
                {result.metrics.rmse} <span className="text-xs font-normal">AQI</span>
              </dd>
              <p className="mt-0.5 text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                Root mean squared error
              </p>
            </div>

            <div
              className="rounded-xl border p-3.5"
              style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-default)' }}
            >
              <dt className="text-xs" style={{ color: 'var(--ink-secondary)' }}>
                Validation MAPE
              </dt>
              <dd className="font-mono-tabular mt-1 text-2xl font-bold" style={{ color: 'var(--ink-primary)' }}>
                {result.metrics.mapePercent}%
              </dd>
              <p className="mt-0.5 text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                Average percentage error
              </p>
            </div>

            <div
              className="rounded-xl border p-3.5"
              style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-default)' }}
            >
              <dt className="text-xs" style={{ color: 'var(--ink-secondary)' }}>
                R² Fit Score
              </dt>
              <dd className="font-mono-tabular mt-1 text-2xl font-bold" style={{ color: 'var(--accent-text)' }}>
                {result.metrics.r2.toFixed(2)}
              </dd>
              <p className="mt-0.5 text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                Trained on {result.model.trainedSamples}h · Val {result.model.validationSamples}h
              </p>
            </div>
          </dl>

          <div
            className="rounded-xl border p-4"
            style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-default)' }}
          >
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs">
              <p className="font-semibold" style={{ color: 'var(--ink-primary)' }}>
                {view === 'forecast'
                  ? `Next ${horizon} Hours Predicted AQI with 90% Confidence Band`
                  : `Held-Out Backtest: Predicted vs Actual Observed AQI (Last ${result.metrics.evaluatedHours}h)`}
              </p>
              <div className="flex flex-wrap items-center gap-3" style={{ color: 'var(--ink-secondary)' }}>
                {view === 'forecast' ? (
                  <>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: '#4ade80' }} />
                      ML Predicted AQI
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: 'rgba(74, 222, 128, 0.28)' }} />
                      90% Confidence Interval
                    </span>
                    {hasUpstreamComparison && (
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-0.5 w-3.5" style={{ backgroundColor: '#60a5fa' }} />
                        Open-Meteo Reference
                      </span>
                    )}
                  </>
                ) : (
                  <>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: 'var(--ink-primary)' }} />
                      Actual Observed AQI
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: '#4ade80' }} />
                      ML Predicted AQI
                    </span>
                  </>
                )}
              </div>
            </div>

            <div className="h-[290px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                {view === 'forecast' ? (
                  <ComposedChart
                    data={forecastChartData}
                    margin={{ top: 10, right: 12, left: -14, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" vertical={false} />
                    <XAxis
                      dataKey="label"
                      tick={{ fill: 'var(--chart-axis)', fontSize: 11 }}
                      stroke="var(--chart-grid)"
                      minTickGap={28}
                    />
                    <YAxis
                      tick={{ fill: 'var(--chart-axis)', fontSize: 11 }}
                      stroke="var(--chart-grid)"
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-strong)',
                        borderRadius: '10px',
                        color: 'var(--ink-primary)',
                        fontSize: '12px',
                      }}
                      formatter={(value, name) => {
                        if (name === 'confidenceBand' && Array.isArray(value)) {
                          return [`${value[0]} to ${value[1]} AQI`, '90% Confidence Band'];
                        }
                        if (name === 'predictedAqi') return [`${value} AQI`, 'ML Predicted AQI'];
                        if (name === 'upstreamForecastAqi') return [`${value} AQI`, 'Open-Meteo Reference'];
                        return [String(value), String(name)];
                      }}
                    />
                    <ReferenceLine
                      y={200}
                      stroke="var(--chart-danger-line)"
                      strokeDasharray="4 4"
                      label={{
                        value: 'Unsuitable (AQI 200)',
                        position: 'insideTopRight',
                        fill: 'var(--chart-danger-line)',
                        fontSize: 11,
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="confidenceBand"
                      stroke="none"
                      fill="#4ade80"
                      fillOpacity={0.18}
                    />
                    <Line
                      type="monotone"
                      dataKey="predictedAqi"
                      stroke="#4ade80"
                      strokeWidth={2.5}
                      dot={false}
                      activeDot={{ r: 5 }}
                    />
                    {hasUpstreamComparison && (
                      <Line
                        type="monotone"
                        dataKey="upstreamForecastAqi"
                        stroke="#60a5fa"
                        strokeWidth={1.8}
                        strokeDasharray="5 4"
                        dot={false}
                        connectNulls
                      />
                    )}
                  </ComposedChart>
                ) : (
                  <ComposedChart
                    data={backtestChartData}
                    margin={{ top: 10, right: 12, left: -14, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" vertical={false} />
                    <XAxis
                      dataKey="label"
                      tick={{ fill: 'var(--chart-axis)', fontSize: 11 }}
                      stroke="var(--chart-grid)"
                      minTickGap={24}
                    />
                    <YAxis
                      tick={{ fill: 'var(--chart-axis)', fontSize: 11 }}
                      stroke="var(--chart-grid)"
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-strong)',
                        borderRadius: '10px',
                        color: 'var(--ink-primary)',
                        fontSize: '12px',
                      }}
                      formatter={(value, name) => {
                        if (name === 'actualAqi') return [`${value} AQI`, 'Actual Observed'];
                        if (name === 'predictedAqi') return [`${value} AQI`, 'ML Predicted'];
                        return [String(value), String(name)];
                      }}
                    />
                    <Line
                      type="monotone"
                      dataKey="actualAqi"
                      stroke="var(--ink-primary)"
                      strokeWidth={2.2}
                      dot={{ r: 2.5 }}
                    />
                    <Line
                      type="monotone"
                      dataKey="predictedAqi"
                      stroke="#4ade80"
                      strokeWidth={2.2}
                      strokeDasharray="5 3"
                      dot={false}
                    />
                  </ComposedChart>
                )}
              </ResponsiveContainer>
            </div>
          </div>

          {result.baselines && result.baselines.length > 0 && (
            <div
              className="rounded-xl border p-4"
              style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-default)' }}
            >
              <h3 className="text-xs font-bold uppercase tracking-wide" style={{ color: 'var(--ink-secondary)' }}>
                Model vs. Baseline Evaluation (Held-Out {result.metrics.evaluatedHours}h Split)
              </h3>
              <div className="mt-2.5 overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b" style={{ borderColor: 'var(--border-default)', color: 'var(--ink-secondary)' }}>
                      <th className="py-1.5 pr-4 font-semibold">Model / Baseline</th>
                      <th className="py-1.5 pr-4 font-semibold">MAE (AQI)</th>
                      <th className="py-1.5 pr-4 font-semibold">RMSE (AQI)</th>
                      <th className="py-1.5 font-semibold">ML Improvement</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="border-b" style={{ borderColor: 'var(--border-default)' }}>
                      <td className="py-2 pr-4 font-bold" style={{ color: 'var(--accent-text)' }}>
                        {result.model.name}
                      </td>
                      <td className="font-mono-tabular py-2 pr-4 font-bold" style={{ color: 'var(--ink-primary)' }}>
                        ±{result.metrics.mae}
                      </td>
                      <td className="font-mono-tabular py-2 pr-4 font-bold" style={{ color: 'var(--ink-primary)' }}>
                        {result.metrics.rmse}
                      </td>
                      <td className="py-2" style={{ color: 'var(--ink-secondary)' }}>
                        Active model
                      </td>
                    </tr>
                    {result.baselines.map((b) => (
                      <tr key={b.baselineName} className="border-b" style={{ borderColor: 'var(--border-default)' }}>
                        <td className="py-2 pr-4" style={{ color: 'var(--ink-primary)' }}>
                          {b.baselineName}
                        </td>
                        <td className="font-mono-tabular py-2 pr-4" style={{ color: 'var(--ink-secondary)' }}>
                          ±{b.mae}
                        </td>
                        <td className="font-mono-tabular py-2 pr-4" style={{ color: 'var(--ink-secondary)' }}>
                          {b.rmse}
                        </td>
                        <td className="font-mono-tabular py-2 font-semibold" style={{ color: b.rmseImprovementPercent >= 0 ? 'var(--accent-text)' : 'var(--aqi-poor-fg)' }}>
                          {b.rmseImprovementPercent >= 0
                            ? `${b.rmseImprovementPercent}% lower RMSE`
                            : `${Math.abs(b.rmseImprovementPercent)}% higher RMSE`}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="space-y-2.5 lg:col-span-7">
              <h3 className="text-xs font-bold uppercase tracking-wide" style={{ color: 'var(--ink-secondary)' }}>
                Best Predicted Practice Windows (Daylight 06:00 to 19:00 IST)
              </h3>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {result.bestWindows.map((win) => {
                  const badge = getAqiBadgeStyle(win.category);
                  return (
                    <div
                      key={win.horizonLabel}
                      className="rounded-xl border p-3.5"
                      style={{
                        backgroundColor: 'var(--bg-subtle)',
                        borderColor: win.suitable ? 'var(--border-default)' : 'var(--aqi-vpoor-fg)',
                      }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold" style={{ color: 'var(--accent-text)' }}>
                          {win.horizonLabel}
                        </span>
                        <span
                          className="font-mono-tabular rounded px-2 py-0.5 text-[11px] font-bold"
                          style={{ backgroundColor: badge.bg, color: badge.fg }}
                        >
                          AQI {win.averagePredictedAqi} · {win.category}
                        </span>
                      </div>
                      <p className="font-mono-tabular mt-1.5 text-sm font-bold" style={{ color: 'var(--ink-primary)' }}>
                        {formatWindowRange(win.startTimestamp, win.endTimestamp)}
                      </p>
                      <p className="mt-1 text-xs" style={{ color: 'var(--ink-secondary)' }}>
                        Prediction confidence: {win.confidencePercent}% ·{' '}
                        {win.suitable ? 'Potentially playable (recheck live AQI)' : 'Unsuitable (>200 AQI)'}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>

            <div
              className="rounded-xl border p-4 lg:col-span-5"
              style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-default)' }}
            >
              <h3 className="text-xs font-bold uppercase tracking-wide" style={{ color: 'var(--ink-secondary)' }}>
                Top Learned Feature Weights (Standardized)
              </h3>
              <ul className="mt-2.5 space-y-2 text-xs">
                {result.model.topFeatures.map((item) => (
                  <li key={item.feature} className="flex items-center justify-between gap-2">
                    <span style={{ color: 'var(--ink-primary)' }}>{item.feature}</span>
                    <span
                      className="font-mono-tabular rounded px-2 py-0.5 font-semibold"
                      style={{
                        backgroundColor: 'var(--bg-canvas)',
                        color: item.weight >= 0 ? 'var(--accent-text)' : 'var(--aqi-poor-fg)',
                      }}
                    >
                      {item.weight >= 0 ? `+${item.weight.toFixed(2)}` : item.weight.toFixed(2)}
                    </span>
                  </li>
                ))}
              </ul>
              <p className="font-mono-tabular mt-3 text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                Trained {formatTimestamp(result.trainedAt)} IST · Source: {result.source}
              </p>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
