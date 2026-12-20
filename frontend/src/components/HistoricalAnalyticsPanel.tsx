import { useCallback, useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { fetchHistoricalAnalytics } from '../lib/api';
import { getAqiBadgeStyle } from '../lib/aqi';
import type { DataMode, HistoricalAnalyticsResponse } from '../types/dashboard';

interface HistoricalAnalyticsPanelProps {
  mode: DataMode;
}

export function HistoricalAnalyticsPanel({ mode }: HistoricalAnalyticsPanelProps) {
  const [range, setRange] = useState<'daily' | 'weekly'>('daily');
  const [data, setData] = useState<HistoricalAnalyticsResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetchHistoricalAnalytics(range, mode);
      setData(response);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load historical analytics.');
    } finally {
      setLoading(false);
    }
  }, [range, mode]);

  useEffect(() => {
    void loadAnalytics();
  }, [loadAnalytics]);

  return (
    <section
      id="historical-analytics"
      aria-labelledby="analytics-heading"
      className="dash-card p-5 sm:p-6"
    >
      <div
        className="flex flex-col gap-3 border-b pb-4 sm:flex-row sm:items-start sm:justify-between"
        style={{ borderColor: 'var(--border-default)' }}
      >
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 id="analytics-heading" className="text-xl font-bold" style={{ color: 'var(--ink-primary)' }}>
              Historical Air-Quality Analytics
            </h2>
            <span
              className="font-mono-tabular rounded px-2 py-0.5 text-[11px] font-semibold"
              style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--ink-primary)' }}
            >
              Past Observations Only (Forecasts Excluded)
            </span>
          </div>
          <p className="mt-1 text-sm" style={{ color: 'var(--ink-secondary)' }}>
            {data
              ? data.note
              : 'Analyzing past daily and weekly AQI & PM2.5 patterns across Delhi NCR campus grounds.'}
          </p>
        </div>

        <div
          role="group"
          aria-label="Historical time range"
          className="inline-flex rounded-xl border p-1"
          style={{
            borderColor: 'var(--border-default)',
            backgroundColor: 'var(--bg-subtle)',
          }}
        >
          <button
            type="button"
            aria-pressed={range === 'daily'}
            onClick={() => setRange('daily')}
            className={`min-h-[40px] rounded-lg px-3 text-xs font-semibold ${
              range === 'daily' ? 'btn-primary' : 'rail-link'
            }`}
          >
            Daily (7d)
          </button>
          <button
            type="button"
            aria-pressed={range === 'weekly'}
            onClick={() => setRange('weekly')}
            className={`min-h-[40px] rounded-lg px-3 text-xs font-semibold ${
              range === 'weekly' ? 'btn-primary' : 'rail-link'
            }`}
          >
            Weekly (14d)
          </button>
        </div>
      </div>

      {loading && !data && (
        <div role="status" className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="briefing-skeleton h-64 rounded-xl" />
          <div className="briefing-skeleton h-64 rounded-xl" />
        </div>
      )}

      {error && !loading && (
        <div
          role="alert"
          className="mt-5 rounded-xl border p-4 text-sm"
          style={{
            backgroundColor: 'var(--aqi-vpoor-bg)',
            borderColor: 'var(--aqi-vpoor-fg)',
            color: 'var(--aqi-vpoor-fg)',
          }}
        >
          <p className="font-bold">Could not load historical analytics</p>
          <p className="mt-1">{error}</p>
          <button
            type="button"
            onClick={() => void loadAnalytics()}
            className="btn-primary mt-3 min-h-[44px] rounded-lg px-4 text-xs font-semibold"
          >
            Retry analytics
          </button>
        </div>
      )}

      {data && (
        <div className="mt-5 space-y-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div
              className="rounded-xl border p-4"
              style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-default)' }}
            >
              <p className="text-xs font-semibold" style={{ color: 'var(--ink-secondary)' }}>
                Safest Historical Practice Period
              </p>
              {data.safestPeriod ? (
                <>
                  <p className="mt-1 text-base font-bold" style={{ color: 'var(--ink-primary)' }}>
                    {data.safestPeriod.label}
                  </p>
                  {(() => {
                    const b = getAqiBadgeStyle(data.safestPeriod.category);
                    return (
                      <span
                        className="font-mono-tabular mt-1.5 inline-block rounded px-2 py-0.5 text-xs font-bold"
                        style={{ backgroundColor: b.bg, color: b.fg }}
                      >
                        Avg AQI {data.safestPeriod.avgAqi} · {data.safestPeriod.category}
                      </span>
                    );
                  })()}
                </>
              ) : (
                <p className="mt-1 text-sm" style={{ color: 'var(--ink-secondary)' }}>
                  No historical observations available
                </p>
              )}
            </div>

            <div
              className="rounded-xl border p-4"
              style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-default)' }}
            >
              <p className="text-xs font-semibold" style={{ color: 'var(--ink-secondary)' }}>
                Most Polluted Historical Period
              </p>
              {data.mostPollutedPeriod ? (
                <>
                  <p className="mt-1 text-base font-bold" style={{ color: 'var(--ink-primary)' }}>
                    {data.mostPollutedPeriod.label}
                  </p>
                  {(() => {
                    const b = getAqiBadgeStyle(data.mostPollutedPeriod.category);
                    return (
                      <span
                        className="font-mono-tabular mt-1.5 inline-block rounded px-2 py-0.5 text-xs font-bold"
                        style={{ backgroundColor: b.bg, color: b.fg }}
                      >
                        Avg AQI {data.mostPollutedPeriod.avgAqi} · {data.mostPollutedPeriod.category}
                      </span>
                    );
                  })()}
                </>
              ) : (
                <p className="mt-1 text-sm" style={{ color: 'var(--ink-secondary)' }}>
                  No historical observations available
                </p>
              )}
            </div>

            <div
              className="rounded-xl border p-4"
              style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-default)' }}
            >
              <p className="text-xs font-semibold" style={{ color: 'var(--ink-secondary)' }}>
                Historical Archive Coverage
              </p>
              <p className="font-mono-tabular mt-1 text-2xl font-bold" style={{ color: 'var(--ink-primary)' }}>
                {data.totalObservations} <span className="text-xs font-normal">hourly samples</span>
              </p>
              <p className="mt-1 text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                DynamoDB retention: {data.retentionDays} days · {data.observationTypeLabel}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <div
              className="rounded-xl border p-4 lg:col-span-7"
              style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-default)' }}
            >
              <h3 className="text-sm font-bold" style={{ color: 'var(--ink-primary)' }}>
                Historical Daily Average AQI & PM2.5 ({range === 'daily' ? 'Past 7 Days' : 'Past 14 Days'})
              </h3>
              <div className="mt-3 h-[240px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={data.dailySeries} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" vertical={false} />
                    <XAxis dataKey="date" tick={{ fill: 'var(--chart-axis)', fontSize: 11 }} stroke="var(--chart-grid)" />
                    <YAxis tick={{ fill: 'var(--chart-axis)', fontSize: 11 }} stroke="var(--chart-grid)" />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-strong)',
                        borderRadius: '10px',
                        color: 'var(--ink-primary)',
                        fontSize: '12px',
                      }}
                    />
                    <Line type="monotone" dataKey="avgAqi" name="Avg CPCB NAQI" stroke="#4ade80" strokeWidth={2.5} dot={{ r: 3 }} />
                    <Line type="monotone" dataKey="avgPm25" name="Avg PM2.5 (µg/m³)" stroke="#fb923c" strokeWidth={2} strokeDasharray="4 4" dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div
              className="rounded-xl border p-4 lg:col-span-5"
              style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-default)' }}
            >
              <h3 className="text-sm font-bold" style={{ color: 'var(--ink-primary)' }}>
                Pollution Pattern by Time of Day
              </h3>
              <div className="mt-3 h-[240px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.timeOfDayPattern} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" vertical={false} />
                    <XAxis
                      dataKey="slotId"
                      tick={{ fill: 'var(--chart-axis)', fontSize: 11 }}
                      stroke="var(--chart-grid)"
                    />
                    <YAxis tick={{ fill: 'var(--chart-axis)', fontSize: 11 }} stroke="var(--chart-grid)" />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-strong)',
                        borderRadius: '10px',
                        color: 'var(--ink-primary)',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="avgAqi" name="Historical Avg AQI" fill="#f97316" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs sm:text-sm">
              <thead>
                <tr
                  className="border-b text-xs uppercase tracking-wide"
                  style={{ borderColor: 'var(--border-default)', color: 'var(--ink-secondary)' }}
                >
                  <th className="py-2 pr-4 font-semibold">Campus Ground</th>
                  <th className="py-2 pr-4 font-semibold">Historical Avg AQI</th>
                  <th className="py-2 pr-4 font-semibold">Avg PM2.5</th>
                  <th className="py-2 pr-4 font-semibold">% Hours &lt;= 200 AQI</th>
                  <th className="py-2 font-semibold">Data Source Type</th>
                </tr>
              </thead>
              <tbody>
                {data.locationComparison.map((loc) => (
                  <tr
                    key={loc.groundId}
                    className="border-b"
                    style={{ borderColor: 'var(--border-default)' }}
                  >
                    <td className="py-2.5 pr-4 font-semibold" style={{ color: 'var(--ink-primary)' }}>
                      {loc.groundName}
                    </td>
                    <td className="font-mono-tabular py-2.5 pr-4 font-bold" style={{ color: 'var(--ink-primary)' }}>
                      {loc.avgAqi ?? 'N/A'}
                    </td>
                    <td className="font-mono-tabular py-2.5 pr-4" style={{ color: 'var(--ink-secondary)' }}>
                      {loc.avgPm25 !== null ? `${loc.avgPm25} µg/m³` : 'N/A'}
                    </td>
                    <td className="font-mono-tabular py-2.5 pr-4 font-semibold" style={{ color: 'var(--accent-text)' }}>
                      {loc.pctHoursSuitable}% ({loc.sampleCount}h)
                    </td>
                    <td className="py-2.5 text-xs" style={{ color: 'var(--ink-secondary)' }}>
                      {loc.observationTypeLabel}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
