import { useState } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatHourLabel } from '../lib/aqi';
import type { GroundEvaluation } from '../types/dashboard';

interface TrendChartSectionProps {
  grounds: GroundEvaluation[];
  selectedGroundId: string;
  onSelectGround: (groundId: string) => void;
}

type MetricKey = 'aqi' | 'pm25';

export function TrendChartSection({
  grounds,
  selectedGroundId,
  onSelectGround,
}: TrendChartSectionProps) {
  const [metric, setMetric] = useState<MetricKey>('aqi');

  const activeGround =
    grounds.find((g) => g.ground.groundId === selectedGroundId) ?? grounds[0];

  const chartData = (activeGround?.hourlyTrend ?? []).map((point) => ({
    hour: formatHourLabel(point.timestamp),
    aqi: point.aqi,
    pm25: point.pm25,
    pm10: point.pm10,
  }));

  return (
    <section
      id="trend-section"
      aria-labelledby="trend-heading"
      className="rounded-xl border p-5"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-default)',
      }}
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 id="trend-heading" className="text-lg font-bold" style={{ color: 'var(--ink-primary)' }}>
            How does air quality shift across today&apos;s practice hours?
          </h2>
          <p className="mt-0.5 text-sm" style={{ color: 'var(--ink-secondary)' }}>
            {activeGround
              ? `${activeGround.ground.name} via ${activeGround.station.name} (${activeGround.proximityLabel})`
              : 'Select a ground to inspect hourly levels.'}
          </p>
        </div>

        <div
          role="group"
          aria-label="Chart pollutant metric"
          className="inline-flex rounded-lg border p-1"
          style={{
            borderColor: 'var(--border-default)',
            backgroundColor: 'var(--bg-subtle)',
          }}
        >
          <button
            type="button"
            aria-pressed={metric === 'aqi'}
            onClick={() => setMetric('aqi')}
            className="min-h-[44px] rounded-md px-3 text-xs font-semibold"
            style={
              metric === 'aqi'
                ? { backgroundColor: 'var(--accent-bg)', color: 'var(--accent-ink)' }
                : { color: 'var(--ink-primary)' }
            }
          >
            AQI
          </button>
          <button
            type="button"
            aria-pressed={metric === 'pm25'}
            onClick={() => setMetric('pm25')}
            className="min-h-[44px] rounded-md px-3 text-xs font-semibold"
            style={
              metric === 'pm25'
                ? { backgroundColor: 'var(--accent-bg)', color: 'var(--accent-ink)' }
                : { color: 'var(--ink-primary)' }
            }
          >
            PM2.5 (µg/m³)
          </button>
        </div>
      </div>

      <div
        role="tablist"
        aria-label="Select cricket ground for hourly trend"
        className="mt-4 flex flex-wrap gap-2"
      >
        {grounds.map((item) => {
          const active = item.ground.groundId === activeGround?.ground.groundId;
          return (
            <button
              key={item.ground.groundId}
              role="tab"
              type="button"
              aria-selected={active}
              onClick={() => onSelectGround(item.ground.groundId)}
              className="min-h-[44px] rounded-lg border px-3 text-xs font-semibold transition-colors"
              style={
                active
                  ? {
                      borderColor: 'var(--accent-bg)',
                      backgroundColor: 'var(--accent-soft)',
                      color: 'var(--accent-text)',
                    }
                  : {
                      borderColor: 'var(--border-default)',
                      backgroundColor: 'var(--bg-surface)',
                      color: 'var(--ink-secondary)',
                    }
              }
            >
              {item.ground.name}
            </button>
          );
        })}
      </div>

      {chartData.length === 0 ? (
        <div
          className="mt-4 flex h-[300px] items-center justify-center rounded-lg border p-6 text-center text-sm"
          style={{
            borderColor: 'var(--border-default)',
            backgroundColor: 'var(--bg-subtle)',
            color: 'var(--ink-secondary)',
          }}
        >
          No hourly trend data was returned for this monitoring station. Refresh live data or inspect another ground.
        </div>
      ) : (
        <div className="mt-4 h-[300px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData} margin={{ top: 12, right: 16, left: -8, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
              <XAxis
                dataKey="hour"
                tick={{ fill: 'var(--chart-axis)', fontSize: 12 }}
                stroke="var(--chart-grid)"
              />
              <YAxis
                tick={{ fill: 'var(--chart-axis)', fontSize: 12 }}
                stroke="var(--chart-grid)"
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-strong)',
                  borderRadius: '8px',
                  color: 'var(--ink-primary)',
                }}
              />
              {metric === 'aqi' && (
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
              )}
              <Line
                type="monotone"
                dataKey={metric}
                name={metric === 'aqi' ? 'AQI' : 'PM2.5 (µg/m³)'}
                stroke={metric === 'aqi' ? 'var(--chart-line-primary)' : 'var(--chart-line-secondary)'}
                strokeWidth={2.5}
                dot={{ r: 3 }}
                activeDot={{ r: 5 }}
                connectNulls
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </section>
  );
}
