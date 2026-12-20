import { formatPollutant, formatTimestamp } from '../lib/aqi';
import type { GroundEvaluation, WeatherSnapshot } from '../types/dashboard';

interface EnvironmentalDataCardProps {
  selectedGround: GroundEvaluation;
  weather?: WeatherSnapshot | null;
}

export function EnvironmentalDataCard({ selectedGround, weather }: EnvironmentalDataCardProps) {
  const tiles = [
    {
      label: 'PM 2.5',
      value: formatPollutant(selectedGround.current.pm25),
      icon: (
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
          <path d="M17.5 19H7a4.5 4.5 0 0 1-.4-8.98A5.5 5.5 0 0 1 17.2 8.2 3.8 3.8 0 0 1 17.5 19z" />
        </svg>
      ),
    },
    {
      label: 'PM 10',
      value: formatPollutant(selectedGround.current.pm10),
      icon: (
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
          <circle cx="8" cy="12" r="2" />
          <circle cx="15" cy="9" r="2.5" />
          <circle cx="14" cy="16" r="1.7" />
        </svg>
      ),
    },
    {
      label: 'Wind',
      value:
        weather && weather.windSpeedKmh !== null ? `${weather.windSpeedKmh} km/h` : 'N/A',
      icon: (
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
          <path d="M3 8h11a2.5 2.5 0 1 0-2.5-2.5" />
          <path d="M3 13h15a2.5 2.5 0 1 1-2.5 2.5" />
          <path d="M3 18h8" />
        </svg>
      ),
    },
    {
      label: 'Temp / Hum',
      value:
        weather && weather.temperatureC !== null
          ? `${weather.temperatureC}°C · ${weather.humidityPercent ?? '--'}%`
          : 'N/A',
      icon: (
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
          <path d="M14 14.76V5a2 2 0 0 0-4 0v9.76a4 4 0 1 0 4 0z" />
        </svg>
      ),
    },
  ];

  return (
    <section aria-labelledby="env-data-heading" className="dash-card flex h-full flex-col justify-between p-5">
      <div className="flex items-center justify-between gap-2">
        <h2 id="env-data-heading" className="text-base font-bold" style={{ color: 'var(--ink-primary)' }}>
          Environmental Data
        </h2>
        <span className="font-mono-tabular text-xs" style={{ color: 'var(--ink-secondary)' }}>
          {selectedGround.proximityLabel}
        </span>
      </div>

      <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {tiles.map((tile) => (
          <div
            key={tile.label}
            className="flex flex-col items-center justify-center rounded-xl border px-2.5 py-4 text-center"
            style={{
              backgroundColor: 'var(--bg-subtle)',
              borderColor: 'var(--border-default)',
            }}
          >
            <span className="mb-2" style={{ color: 'var(--ink-primary)' }}>
              {tile.icon}
            </span>
            <dd className="font-mono-tabular text-sm font-bold" style={{ color: 'var(--ink-primary)' }}>
              {tile.value}
            </dd>
            <dt className="mt-1 text-xs" style={{ color: 'var(--ink-secondary)' }}>
              {tile.label}
            </dt>
          </div>
        ))}
      </dl>

      <div
        className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-xs"
        style={{
          borderColor: 'var(--border-default)',
          color: 'var(--ink-secondary)',
        }}
      >
        <span>
          Source: <strong style={{ color: 'var(--ink-primary)' }}>{selectedGround.station.name}</strong> ({selectedGround.current.observationTypeLabel})
        </span>
        <span className="font-mono-tabular">
          Reported {formatTimestamp(selectedGround.current.reportedAt)} IST
        </span>
      </div>
    </section>
  );
}
