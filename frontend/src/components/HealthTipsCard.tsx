import type { DashboardResponse, GroundEvaluation } from '../types/dashboard';

interface HealthTipsCardProps {
  data: DashboardResponse;
  selectedGround: GroundEvaluation;
}

export function HealthTipsCard({ data, selectedGround }: HealthTipsCardProps) {
  const { recommendation } = data;
  const aqi = selectedGround.current.aqi;

  const tips: Array<{ text: string; kind: 'exertion' | 'sensor' | 'health' }> = [];

  if (recommendation.unsuitable || (aqi !== null && aqi > 200)) {
    tips.push({
      text: 'Move cricket drills indoors while AQI exceeds 200.',
      kind: 'exertion',
    });
  } else if (aqi !== null && aqi > 100) {
    tips.push({
      text: 'Shorten sprint drills and rotate bowlers in Poor air.',
      kind: 'exertion',
    });
  } else {
    tips.push({
      text: 'Keep hydration breaks steady and monitor player breathing.',
      kind: 'exertion',
    });
  }

  if (selectedGround.freshness.status === 'outdated' || selectedGround.freshness.status === 'missing') {
    tips.push({
      text: 'Sensor data is outdated; never assume air is clear.',
      kind: 'sensor',
    });
  } else if (selectedGround.proximity === 'distant') {
    tips.push({
      text: `Station is ${selectedGround.distanceKm.toFixed(1)} km away; treat as approximate.`,
      kind: 'sensor',
    });
  } else {
    tips.push({
      text: 'Recheck live station readings 30 min before warm-up.',
      kind: 'sensor',
    });
  }

  tips.push({
    text: 'Follow local public-health advisories during winter smog.',
    kind: 'health',
  });

  return (
    <section aria-labelledby="health-tips-heading" className="dash-card flex h-full flex-col justify-between p-5">
      <div>
        <div className="flex items-center justify-between gap-2">
          <h2 id="health-tips-heading" className="text-base font-bold" style={{ color: 'var(--ink-primary)' }}>
            Health tips
          </h2>
          <a
            href="#captains-briefing"
            className="text-xs font-semibold underline underline-offset-2"
            style={{ color: 'var(--accent-text)' }}
          >
            AI Briefing
          </a>
        </div>

        <ul className="mt-4 space-y-3">
          {tips.map((tip, idx) => (
            <li key={`${tip.text}-${idx}`} className="flex items-start gap-2.5 text-xs leading-relaxed">
              <span
                className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border"
                style={{
                  backgroundColor: 'var(--bg-subtle)',
                  borderColor: 'var(--border-default)',
                  color: 'var(--ink-primary)',
                }}
                aria-hidden="true"
              >
                {tip.kind === 'exertion' ? (
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M13 4a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM7 21l3-6 2 2v4M10 11l3-2 3 3 3-1" />
                  </svg>
                ) : tip.kind === 'sensor' ? (
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <circle cx="12" cy="12" r="9" />
                    <path d="M12 8v4l2.5 2.5" />
                  </svg>
                ) : (
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M12 3l8 4v5c0 5-3.5 8.5-8 9-4.5-.5-8-4-8-9V7l8-4z" />
                  </svg>
                )}
              </span>
              <span style={{ color: 'var(--ink-secondary)' }}>{tip.text}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
