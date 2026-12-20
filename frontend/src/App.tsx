import { useEffect, useState } from 'react';
import { AiCaptainsBriefing } from './components/AiCaptainsBriefing';
import { CampusMap } from './components/CampusMap';
import { GroundComparisonGrid } from './components/GroundComparisonGrid';
import { Header } from './components/Header';
import { RecommendationHero } from './components/RecommendationHero';
import { SafetyBanner } from './components/SafetyBanner';
import { TimeSlotsTable } from './components/TimeSlotsTable';
import { TrendChartSection } from './components/TrendChartSection';
import { useDashboard } from './hooks/useDashboard';
import { useTheme } from './hooks/useTheme';

export function App() {
  const { theme, toggleTheme } = useTheme();
  const { mode, setMode, data, loading, refreshing, error, reload, refresh } = useDashboard('live');
  const [selectedGroundId, setSelectedGroundId] = useState<string>('');

  useEffect(() => {
    if (!data || data.grounds.length === 0) return;
    const preferred =
      data.recommendation.recommendedGroundId ?? data.grounds[0].ground.groundId;
    setSelectedGroundId((current) =>
      data.grounds.some((g) => g.ground.groundId === current) ? current : preferred,
    );
  }, [data]);

  const handleInspectGround = (groundId: string) => {
    setSelectedGroundId(groundId);
    const target = document.getElementById('trend-section');
    target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="min-h-dvh flex flex-col">
      <a href="#main-content" className="skip-link">
        Skip to air-quality dashboard
      </a>

      <Header
        mode={mode}
        onModeChange={setMode}
        onRefresh={refresh}
        refreshing={refreshing}
        theme={theme}
        onToggleTheme={toggleTheme}
      />

      <main id="main-content" className="mx-auto w-full max-w-7xl flex-1 space-y-6 px-4 py-6 sm:px-6 sm:py-8">
        {loading && !data && (
          <section
            role="status"
            aria-live="polite"
            className="rounded-xl border p-8 text-center"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-default)',
            }}
          >
            <p className="text-base font-semibold" style={{ color: 'var(--ink-primary)' }}>
              Fetching air-quality readings for Delhi NCR cricket grounds...
            </p>
            <p className="mt-1 text-sm" style={{ color: 'var(--ink-secondary)' }}>
              Checking station proximity, reading freshness, and hourly practice windows.
            </p>
          </section>
        )}

        {error && (
          <section
            role="alert"
            className="rounded-xl border p-6"
            style={{
              backgroundColor: 'var(--aqi-vpoor-bg)',
              borderColor: 'var(--aqi-vpoor-fg)',
              color: 'var(--aqi-vpoor-fg)',
            }}
          >
            <h1 className="text-lg font-bold">Unable to load air-quality readings</h1>
            <p className="mt-1 text-sm">{error}</p>
            <p className="mt-1 text-sm">
              Ensure the Clear Air Window API server is running on port 4000, or switch to a labelled demo scenario to inspect the dashboard.
            </p>
            <div className="mt-4 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={reload}
                className="min-h-[44px] rounded-lg px-4 text-sm font-semibold"
                style={{
                  backgroundColor: 'var(--accent-bg)',
                  color: 'var(--accent-ink)',
                }}
              >
                Retry connection
              </button>
              <button
                type="button"
                onClick={() => setMode('demo_stale')}
                className="min-h-[44px] rounded-lg border px-4 text-sm font-semibold"
                style={{
                  borderColor: 'var(--aqi-vpoor-fg)',
                  backgroundColor: 'var(--bg-surface)',
                  color: 'var(--ink-primary)',
                }}
              >
                Open Demo: Stale vs Fresh
              </button>
            </div>
          </section>
        )}

        {data && (
          <>
            <SafetyBanner
              isDemo={data.isDemo}
              demoLabel={data.demoLabel}
              unsuitable={data.recommendation.unsuitable}
              warnings={data.recommendation.safetyWarnings}
              onSwitchToLive={data.isDemo ? () => setMode('live') : undefined}
            />

            <RecommendationHero
              data={data}
              onInspectRecommendedGround={handleInspectGround}
            />

            <AiCaptainsBriefing data={data} />

            <GroundComparisonGrid
              grounds={data.grounds}
              recommendedGroundId={data.recommendation.recommendedGroundId}
              selectedGroundId={selectedGroundId}
              onSelectGround={setSelectedGroundId}
            />

            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              <div className="lg:col-span-7">
                <TrendChartSection
                  grounds={data.grounds}
                  selectedGroundId={selectedGroundId}
                  onSelectGround={setSelectedGroundId}
                />
              </div>
              <div className="lg:col-span-5">
                <CampusMap
                  grounds={data.grounds}
                  selectedGroundId={selectedGroundId}
                  onSelectGround={setSelectedGroundId}
                />
              </div>
            </div>

            <TimeSlotsTable
              slots={data.timeSlots}
              recommendedGroundId={data.recommendation.recommendedGroundId}
              recommendedSlotId={data.recommendation.recommendedSlotId}
            />
          </>
        )}
      </main>

      <footer
        className="border-t px-4 py-5 text-xs sm:px-6"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-default)',
          color: 'var(--ink-secondary)',
        }}
      >
        <div className="mx-auto flex max-w-7xl flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <p>
            Clear Air Window combines AQI, station distance (Haversine km), and reading freshness (&gt;3 hr readings excluded).
          </p>
          <p>
            Live air-quality data via Open-Meteo Air Quality API. Map tiles by OpenStreetMap contributors.
          </p>
        </div>
      </footer>
    </div>
  );
}

export default App;
