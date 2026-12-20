import { useEffect, useState } from 'react';
import { AiCaptainsBriefing } from './components/AiCaptainsBriefing';
import { AlertsPanel } from './components/AlertsPanel';
import { CampusMap } from './components/CampusMap';
import { EnvironmentalDataCard } from './components/EnvironmentalDataCard';
import { ForecastHeatmap } from './components/ForecastHeatmap';
import { GroundsWatchlist } from './components/GroundsWatchlist';
import { Header } from './components/Header';
import { HealthTipsCard } from './components/HealthTipsCard';
import { HistoricalAnalyticsPanel } from './components/HistoricalAnalyticsPanel';
import { LiveAqiCard } from './components/LiveAqiCard';
import { MlForecastPanel } from './components/MlForecastPanel';
import { SafetyBanner } from './components/SafetyBanner';
import { SidebarRail } from './components/SidebarRail';
import { TimeSlotsTable } from './components/TimeSlotsTable';
import { TrendChartSection } from './components/TrendChartSection';
import { useDashboard } from './hooks/useDashboard';
import { useTheme } from './hooks/useTheme';

export function App() {
  const { theme, toggleTheme } = useTheme();
  const { mode, setMode, data, loading, refreshing, error, reload, refresh } = useDashboard('live');
  const [selectedGroundId, setSelectedGroundId] = useState<string>('');
  const [railExpanded, setRailExpanded] = useState<boolean>(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);
  const [activeSection, setActiveSection] = useState<string>('overview-row');

  useEffect(() => {
    if (!data || data.grounds.length === 0) return;
    const preferred =
      data.recommendation.recommendedGroundId ?? data.grounds[0].ground.groundId;
    setSelectedGroundId((current) =>
      data.grounds.some((g) => g.ground.groundId === current) ? current : preferred,
    );
  }, [data]);

  const selectedGround =
    data?.grounds.find((g) => g.ground.groundId === selectedGroundId) ?? data?.grounds[0] ?? null;

  return (
    <div className="flex min-h-dvh w-full">
      <a href="#main-content" className="skip-link">
        Skip to air-quality dashboard
      </a>

      <SidebarRail
        expanded={railExpanded}
        onToggleExpand={() => setRailExpanded((prev) => !prev)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        theme={theme}
        onToggleTheme={toggleTheme}
        onRefresh={refresh}
        refreshing={refreshing}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <Header
          mode={mode}
          onModeChange={setMode}
          onRefresh={refresh}
          refreshing={refreshing}
          theme={theme}
          onToggleTheme={toggleTheme}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
        />

        <main
          id="main-content"
          className="mx-auto w-full max-w-[1440px] flex-1 space-y-5 px-4 py-5 sm:px-6"
        >
          {loading && !data && (
            <section role="status" aria-live="polite" className="dash-card p-8 text-center">
              <p className="text-base font-semibold" style={{ color: 'var(--ink-primary)' }}>
                Fetching live air-quality readings for Delhi NCR cricket grounds...
              </p>
              <p className="mt-1 text-sm" style={{ color: 'var(--ink-secondary)' }}>
                Evaluating monitoring-station distance, reading freshness, weather, and practice windows.
              </p>
            </section>
          )}

          {error && (
            <section
              role="alert"
              className="rounded-2xl border p-6"
              style={{
                backgroundColor: 'var(--aqi-vpoor-bg)',
                borderColor: 'var(--aqi-vpoor-fg)',
                color: 'var(--aqi-vpoor-fg)',
              }}
            >
              <h2 className="text-lg font-bold">Unable to load air-quality readings</h2>
              <p className="mt-1 text-sm">{error}</p>
              <p className="mt-1 text-sm">
                Ensure the Clear Air Window backend is running on port 4000, or switch to a labelled demo scenario.
              </p>
              <div className="mt-4 flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={reload}
                  className="btn-primary min-h-[44px] rounded-lg px-4 text-sm font-semibold"
                >
                  Retry connection
                </button>
                <button
                  type="button"
                  onClick={() => setMode('demo_stale')}
                  className="btn-secondary min-h-[44px] rounded-lg px-4 text-sm font-semibold"
                >
                  Open Demo: Stale vs Fresh
                </button>
              </div>
            </section>
          )}

          {data && selectedGround && (
            <>
              <SafetyBanner
                isDemo={data.isDemo}
                demoLabel={data.demoLabel}
                unsuitable={data.recommendation.unsuitable}
                warnings={data.recommendation.safetyWarnings}
                onSwitchToLive={data.isDemo ? () => setMode('live') : undefined}
              />

              <div id="overview-row" className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                <div className="lg:col-span-8">
                  <CampusMap
                    grounds={data.grounds}
                    selectedGroundId={selectedGround.ground.groundId}
                    onSelectGround={setSelectedGroundId}
                    theme={theme}
                    mode={mode}
                  />
                </div>
                <div className="lg:col-span-4">
                  <LiveAqiCard data={data} selectedGround={selectedGround} />
                </div>
              </div>

              <div id="metrics-row" className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                <div className="lg:col-span-5">
                  <EnvironmentalDataCard
                    selectedGround={selectedGround}
                    weather={data.weather}
                  />
                </div>
                <div className="lg:col-span-4">
                  <TrendChartSection
                    grounds={data.grounds}
                    selectedGroundId={selectedGround.ground.groundId}
                    onSelectGround={setSelectedGroundId}
                  />
                </div>
                <div className="lg:col-span-3">
                  <HealthTipsCard data={data} selectedGround={selectedGround} />
                </div>
              </div>

              <div id="forecast-row" className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                <div className="lg:col-span-5">
                  <ForecastHeatmap
                    grounds={data.grounds}
                    selectedGroundId={selectedGround.ground.groundId}
                    onSelectGround={setSelectedGroundId}
                  />
                </div>
                <div className="lg:col-span-7">
                  <GroundsWatchlist
                    grounds={data.grounds}
                    recommendedGroundId={data.recommendation.recommendedGroundId}
                    selectedGroundId={selectedGround.ground.groundId}
                    onSelectGround={setSelectedGroundId}
                  />
                </div>
              </div>

              <MlForecastPanel
                groundId={selectedGround.ground.groundId}
                groundName={selectedGround.ground.name}
                mode={mode}
              />

              <HistoricalAnalyticsPanel mode={mode} />

              <AlertsPanel refreshSignal={`${mode}-${data.evaluatedAt}`} />

              <AiCaptainsBriefing data={data} />

              <TimeSlotsTable
                slots={data.timeSlots}
                recommendedGroundId={data.recommendation.recommendedGroundId}
                recommendedSlotId={data.recommendation.recommendedSlotId}
              />
            </>
          )}
        </main>

        <footer
          className="border-t px-4 py-4 text-xs sm:px-6"
          style={{
            backgroundColor: 'var(--bg-canvas)',
            borderColor: 'var(--border-default)',
            color: 'var(--ink-secondary)',
          }}
        >
          <div className="mx-auto flex max-w-[1440px] flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <p>
              Clear Air Window evaluates AQI, monitoring-station distance (Haversine km), and reading freshness (&gt;3 hr excluded).
            </p>
            <p>
              Live air quality & weather via Open-Meteo APIs. Map tiles by OpenStreetMap & CARTO.
            </p>
          </div>
        </footer>
      </div>
    </div>
  );
}

export default App;
