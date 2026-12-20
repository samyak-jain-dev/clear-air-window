import type { GroundEvaluation } from '../types/dashboard';

interface ForecastHeatmapProps {
  grounds: GroundEvaluation[];
  selectedGroundId: string;
  onSelectGround: (groundId: string) => void;
}

const TARGET_HOURS = [
  { hour: 6, label: '6 am' },
  { hour: 9, label: '9 am' },
  { hour: 12, label: '12 pm' },
  { hour: 14, label: '2 pm' },
  { hour: 16, label: '4 pm' },
  { hour: 18, label: '6 pm' },
];

function extractHour(iso: string): number | null {
  const match = /T(\d{2}):/.exec(iso);
  return match ? Number(match[1]) : null;
}

function getHeatmapCellStyle(aqi: number | null): { bg: string; fg: string } {
  if (aqi === null) {
    return { bg: 'var(--bg-subtle)', fg: 'var(--ink-secondary)' };
  }
  if (aqi <= 50) {
    return { bg: 'var(--aqi-good-bg)', fg: 'var(--aqi-good-fg)' };
  }
  if (aqi <= 100) {
    return { bg: 'var(--aqi-sat-bg)', fg: 'var(--aqi-sat-fg)' };
  }
  if (aqi <= 200) {
    return { bg: 'var(--aqi-mod-bg)', fg: 'var(--aqi-mod-fg)' };
  }
  if (aqi <= 300) {
    return { bg: 'var(--aqi-poor-bg)', fg: 'var(--aqi-poor-fg)' };
  }
  if (aqi <= 400) {
    return { bg: 'var(--aqi-vpoor-bg)', fg: 'var(--aqi-vpoor-fg)' };
  }
  return { bg: 'var(--aqi-severe-bg)', fg: 'var(--aqi-severe-fg)' };
}

function shortGroundName(name: string): string {
  if (name.includes('North')) return 'North Oval';
  if (name.includes('Hauz')) return 'Hauz Khas';
  if (name.includes('Yamuna')) return 'East Yamuna';
  return name.split(' ').slice(0, 2).join(' ');
}

export function ForecastHeatmap({
  grounds,
  selectedGroundId,
  onSelectGround,
}: ForecastHeatmapProps) {
  return (
    <section aria-labelledby="forecast-heatmap-heading" className="dash-card flex h-full flex-col justify-between p-5">
      <div>
        <div className="flex items-center justify-between gap-2">
          <h2 id="forecast-heatmap-heading" className="text-base font-bold" style={{ color: 'var(--ink-primary)' }}>
            Forecast
          </h2>
          <span className="font-mono-tabular text-xs" style={{ color: 'var(--ink-secondary)' }}>
            Hourly AQI matrix
          </span>
        </div>

        <div className="mt-4">
          <div className="grid grid-cols-[48px_repeat(3,minmax(0,1fr))] gap-1.5 text-center">
            <div />
            {grounds.map((g) => {
              const active = g.ground.groundId === selectedGroundId;
              return (
                <button
                  key={g.ground.groundId}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onSelectGround(g.ground.groundId)}
                  className="min-h-[34px] truncate rounded-md border px-1.5 text-[11px] font-semibold transition-colors"
                  style={
                    active
                      ? {
                          backgroundColor: 'var(--accent-soft)',
                          borderColor: 'var(--accent-bg)',
                          color: 'var(--accent-text)',
                        }
                      : {
                          backgroundColor: 'transparent',
                          borderColor: 'transparent',
                          color: 'var(--ink-secondary)',
                        }
                  }
                >
                  {shortGroundName(g.ground.name)}
                </button>
              );
            })}

            {TARGET_HOURS.map((slot) => (
              <div key={slot.hour} className="contents">
                <div
                  className="font-mono-tabular flex items-center text-left text-[11px]"
                  style={{ color: 'var(--ink-secondary)' }}
                >
                  {slot.label}
                </div>
                {grounds.map((g) => {
                  const point = g.hourlyTrend.find((p) => extractHour(p.timestamp) === slot.hour);
                  const val = point?.aqi ?? null;
                  const cell = getHeatmapCellStyle(val);
                  return (
                    <div
                      key={`${g.ground.groundId}-${slot.hour}`}
                      title={`${g.ground.name} at ${slot.label}: AQI ${val ?? 'N/A'}`}
                      className="font-mono-tabular flex h-9 items-center justify-center rounded-md border text-xs font-bold"
                      style={{
                        backgroundColor: cell.bg,
                        color: cell.fg,
                        borderColor: 'var(--border-default)',
                      }}
                    >
                      {val ?? '--'}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </div>

      <div
        className="mt-4 flex flex-wrap items-center justify-center gap-3 border-t pt-3 text-[11px]"
        style={{
          borderColor: 'var(--border-default)',
          color: 'var(--ink-secondary)',
        }}
      >
        <span className="inline-flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: 'var(--aqi-good-solid)' }} />
          0-50
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: 'var(--aqi-sat-solid)' }} />
          51-100
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: 'var(--aqi-mod-solid)' }} />
          101-200
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: 'var(--aqi-poor-solid)' }} />
          201-300
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: 'var(--aqi-vpoor-solid)' }} />
          301+
        </span>
      </div>
    </section>
  );
}
