interface SafetyBannerProps {
  isDemo: boolean;
  demoLabel?: string;
  unsuitable: boolean;
  warnings: string[];
  onSwitchToLive?: () => void;
}

export function SafetyBanner({
  isDemo,
  demoLabel,
  unsuitable,
  warnings,
  onSwitchToLive,
}: SafetyBannerProps) {
  if (!isDemo && !unsuitable && warnings.length === 0) {
    return null;
  }

  return (
    <section aria-label="Active data and safety notices" className="space-y-3">
      {isDemo && (
        <div
          role="status"
          className="flex flex-col gap-2 rounded-xl border px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
          style={{
            backgroundColor: 'var(--aqi-mod-bg)',
            borderColor: 'var(--aqi-mod-fg)',
            color: 'var(--aqi-mod-fg)',
          }}
        >
          <div className="text-sm font-medium">
            <span className="font-bold">DEMO MODE ACTIVE: </span>
            {demoLabel ?? 'Displaying simulated demonstration data, not live monitoring stations.'}
          </div>
          {onSwitchToLive && (
            <button
              type="button"
              onClick={onSwitchToLive}
              className="min-h-[44px] shrink-0 rounded-lg border px-3 text-xs font-semibold"
              style={{
                borderColor: 'var(--aqi-mod-fg)',
                backgroundColor: 'var(--bg-surface)',
                color: 'var(--ink-primary)',
              }}
            >
              Return to live API
            </button>
          )}
        </div>
      )}

      {(unsuitable || warnings.length > 0) && (
        <div
          role="alert"
          className="rounded-xl border px-4 py-3"
          style={{
            backgroundColor: unsuitable ? 'var(--aqi-vpoor-bg)' : 'var(--aqi-poor-bg)',
            borderColor: unsuitable ? 'var(--aqi-vpoor-fg)' : 'var(--aqi-poor-fg)',
            color: unsuitable ? 'var(--aqi-vpoor-fg)' : 'var(--aqi-poor-fg)',
          }}
        >
          <p className="text-sm font-bold">
            {unsuitable ? 'Safety Warning: Outdoor Practice Unsuitable' : 'Air Quality & Freshness Notices'}
          </p>
          <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm">
            {warnings.map((warning, index) => (
              <li key={`${warning}-${index}`}>{warning}</li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
