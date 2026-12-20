import { describe, expect, it } from 'vitest';
import {
  buildDemoStaleScenario,
  DELHI_GROUNDS,
  DELHI_STATIONS,
} from '../data/delhiCampus.js';
import { computeHistoricalAnalytics } from './analyticsService.js';

const NOW = '2026-12-20T18:00:00+05:30';

describe('Historical Air-Quality Analytics Service', () => {
  it('computes daily and weekly aggregates, location comparisons, and safest/most polluted practice periods', () => {
    const bundles = buildDemoStaleScenario(NOW);

    const daily = computeHistoricalAnalytics({
      grounds: DELHI_GROUNDS,
      stations: DELHI_STATIONS,
      readingsByStation: bundles,
      range: 'daily',
      isDemo: true,
      nowIso: NOW,
      retentionDays: 90,
    });

    const weekly = computeHistoricalAnalytics({
      grounds: DELHI_GROUNDS,
      stations: DELHI_STATIONS,
      readingsByStation: bundles,
      range: 'weekly',
      isDemo: true,
      nowIso: NOW,
      retentionDays: 90,
    });

    expect(daily.retentionDays).toBe(90);
    expect(daily.dailySeries.length).toBeGreaterThanOrEqual(6);
    expect(weekly.dailySeries.length).toBeGreaterThan(daily.dailySeries.length);
    expect(daily.locationComparison).toHaveLength(3);
    expect(daily.timeOfDayPattern).toHaveLength(4);
    expect(daily.safestPeriod).not.toBeNull();
    expect(daily.mostPollutedPeriod).not.toBeNull();
    expect(daily.safestPeriod!.avgAqi).toBeLessThanOrEqual(daily.mostPollutedPeriod!.avgAqi);
  });

  it('strictly excludes future forecast records from historical analytics', () => {
    const bundles = buildDemoStaleScenario(NOW);
    // Inject a future forecast point with AQI 500 to confirm historical analytics ignores it.
    bundles['station-rk-puram'].historyHourly = [
      ...(bundles['station-rk-puram'].historyHourly ?? []),
      {
        timestamp: '2026-12-21T10:00:00+05:30',
        aqi: 500,
        pm25: 400,
        pm10: 500,
        isForecast: true,
      },
    ];

    const result = computeHistoricalAnalytics({
      grounds: DELHI_GROUNDS,
      stations: DELHI_STATIONS,
      readingsByStation: bundles,
      range: 'daily',
      isDemo: true,
      nowIso: NOW,
    });

    expect(result.dailySeries.some((d) => d.date === '2026-12-21')).toBe(false);
    expect(result.dailySeries.every((d) => d.maxAqi < 500)).toBe(true);
  });
});
