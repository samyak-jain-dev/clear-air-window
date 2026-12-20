import { useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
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
}: TrendChartSectionProps) {
  const [metric, setMetric] = useState<MetricKey>('aqi');

  const activeGround =
    grounds.find((g) => g.ground.groundId === selectedGroundId) ?? grounds[0];

  const chartData = (activeGround?.hourlyTrend ?? []).map((point) => ({
    hour: formatHourLabel(point.timestamp),
    aqi: point.aqi,
    pm25: point.pm25,
  }));

  return (
    <section
      id="trend-section"
      aria-labelledby="trend-heading"
      className="dash-card flex h-full flex-col justify-between p-5"
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 id="trend-heading" className="text-base font-bold" style={{ color: 'var(--ink-primary)' }}>
            Index of The Day
          </h2>
          <p className="mt-0.5 text-xs" style={{ color: 'var(--ink-secondary)' }}>
            Hourly {metric === 'aqi' ? 'AQI' : 'PM2.5'} curve for {activeGround?.ground.name ?? 'selected ground'}
          </p>
        </div>

        <div
          role="group"
          aria-label="Chart metric"
          className="inline-flex rounded-lg border p-0.5"
          style={{
            borderColor: 'var(--border-default)',
            backgroundColor: 'var(--bg-subtle)',
          }}
        >
          <button
            type="button"
            aria-pressed={metric === 'aqi'}
            onClick={() => setMetric('aqi')}
            className={`min-h-[36px] rounded-md px-2.5 text-xs font-semibold ${
              metric === 'aqi' ? 'btn-primary' : 'rail-link'
            }`}
          >
            AQI
          </button>
          <button
            type="button"
            aria-pressed={metric === 'pm25'}
            onClick={() => setMetric('pm25')}
            className={`min-h-[36px] rounded-md px-2.5 text-xs font-semibold ${
              metric === 'pm25' ? 'btn-primary' : 'rail-link'
            }`}
          >
            PM2.5
          </button>
        </div>
      </div>

      {chartData.length === 0 ? (
        <div
          className="mt-4 flex h-[170px] items-center justify-center rounded-xl border p-4 text-center text-xs"
          style={{
            borderColor: 'var(--border-default)',
            backgroundColor: 'var(--bg-subtle)',
            color: 'var(--ink-secondary)',
          }}
        >
          No hourly forecast returned for this station.
        </div>
      ) : (
        <div className="mt-3 h-[175px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={chartData} margin={{ top: 10, right: 8, left: -24, bottom: 0 }}>
              <defs>
                <linearGradient id="aqiStrokeGrad" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor="#4ade80" />
                  <stop offset="50%" stopColor="#facc15" />
                  <stop offset="85%" stopColor="#fb923c" />
                  <stop offset="100%" stopColor="#f87171" />
                </linearGradient>
                <linearGradient id="aqiFillGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#facc15" stopOpacity={0.28} />
                  <stop offset="100%" stopColor="#16181d" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" vertical={false} />
              <XAxis
                dataKey="hour"
                tick={{ fill: 'var(--chart-axis)', fontSize: 10 }}
                stroke="var(--chart-grid)"
                interval="preserveStartEnd"
              />
              <YAxis
                tick={{ fill: 'var(--chart-axis)', fontSize: 10 }}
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
              />
              {metric === 'aqi' && (
                <ReferenceLine
                  y={200}
                  stroke="var(--chart-danger-line)"
                  strokeDasharray="4 4"
                />
              )}
              <Area
                type="monotone"
                dataKey={metric}
                name={metric === 'aqi' ? 'AQI' : 'PM2.5 (µg/m³)'}
                stroke="url(#aqiStrokeGrad)"
                strokeWidth={2.5}
                fill="url(#aqiFillGrad)"
                dot={false}
                activeDot={{ r: 4, fill: '#f3f4f6', stroke: '#4ade80', strokeWidth: 2 }}
                connectNulls
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}
    </section>
  );
}
