import { describe, expect, it, vi } from 'vitest';
import {
  buildDemoSevereScenario,
  buildDemoStaleScenario,
  DELHI_GROUNDS,
  DELHI_STATIONS,
} from '../data/delhiCampus.js';
import { evaluateGroundsAndWindows } from '../domain/scoring.js';
import type { DashboardEvaluation, StationReadingBundle } from '../types.js';
import {
  BriefingCache,
  generateCaptainAdvisory,
  type AiGeneratorFn,
  type BriefingLogger,
} from './advisoryService.js';

const NOW = '2026-12-20T09:00:00+05:30';

const silentLogger: BriefingLogger = {
  info: () => {},
  warn: () => {},
};

function makeStaleScenarioEvaluation(): DashboardEvaluation {
  return evaluateGroundsAndWindows(
    DELHI_GROUNDS,
    DELHI_STATIONS,
    buildDemoStaleScenario(NOW),
    NOW,
  );
}

function makeSevereScenarioEvaluation(): DashboardEvaluation {
  return evaluateGroundsAndWindows(
    DELHI_GROUNDS,
    DELHI_STATIONS,
    buildDemoSevereScenario(NOW),
    NOW,
  );
}

function makeMissingAqiEvaluation(): DashboardEvaluation {
  const emptyReadings: Record<string, StationReadingBundle> = {};
  for (const station of DELHI_STATIONS) {
    emptyReadings[station.stationId] = {
      stationId: station.stationId,
      current: null,
      hourly: [],
    };
  }
  return evaluateGroundsAndWindows(DELHI_GROUNDS, DELHI_STATIONS, emptyReadings, NOW);
}

function makeBrokenForecastEvaluation(): DashboardEvaluation {
  const stale = buildDemoStaleScenario(NOW);
  stale['station-rk-puram'].hourly = [
    { timestamp: 'not-a-timestamp', aqi: null, pm25: null, pm10: null },
    { timestamp: '2026-12-20T14:00:00+05:30', aqi: Number.NaN, pm25: null, pm10: null },
  ];
  return evaluateGroundsAndWindows(DELHI_GROUNDS, DELHI_STATIONS, stale, NOW);
}

describe('AI Captain Briefing service', () => {
  it('generates and validates a structured AI briefing when Gemini returns valid JSON', async () => {
    const evaluation = makeStaleScenarioEvaluation();
    const aiGenerator: AiGeneratorFn = vi.fn().mockResolvedValue(
      JSON.stringify({
        title: "AI Captain's Briefing",
        overall_status: 'Favourable',
        summary:
          'South Delhi readings are currently in the Poor band at AQI 118, with forecast levels improving toward the afternoon.',
        best_practice_window: {
          start: '05:00',
          end: '06:00',
          reason: 'Afternoon hours show the lowest forecast AQI (92) with a fresh reading.',
          confidence: 'High',
        },
        recommended_ground: {
          name: 'Invented Fake Ground',
          reason: 'Hauz Khas South Turf balances fresh data and moderate station distance better than stale or distant alternatives.',
          alternatives_note: 'North Campus was skipped because its reading is over 5 hours old.',
        },
        safety_advisory: [
          'This ground is completely safe for unlimited sprinting.',
          'Recheck station readings 30 minutes before practice and follow local public-health advisories.',
        ],
        captain_summary:
          'Plan practice at Hauz Khas South Turf from 14:00 to 16:00 when forecast AQI dips to Moderate, and recheck live readings before starting.',
      }),
    );

    const result = await generateCaptainAdvisory(evaluation, {
      apiKey: 'test-key-never-logged',
      aiGenerator,
      cache: new BriefingCache(),
      logger: silentLogger,
      now: () => NOW,
    });

    expect(result.source).toBe('gemini');
    expect(result.cached).toBe(false);
    expect(result.briefing.title).toBe("AI Captain's Briefing");
    // Source-of-truth guardrails: AI cannot override the engine's ground, time slot, or confidence.
    expect(result.briefing.recommended_ground.name).toBe('Hauz Khas South Turf');
    expect(result.briefing.best_practice_window.start).toBe('14:00');
    expect(result.briefing.best_practice_window.end).toBe('16:00');
    expect(result.briefing.best_practice_window.confidence).toBe('Medium');
    // Absolute safety claims must be filtered out.
    expect(
      result.briefing.safety_advisory.some((line) => line.toLowerCase().includes('completely safe')),
    ).toBe(false);
    expect(result.briefing.safety_advisory.length).toBeGreaterThanOrEqual(2);
    expect(result.advisory).toBe(result.briefing.captain_summary);
  });

  it('falls back cleanly to a deterministic briefing when GEMINI_API_KEY is missing', async () => {
    const evaluation = makeStaleScenarioEvaluation();

    const result = await generateCaptainAdvisory(evaluation, {
      apiKey: '',
      cache: new BriefingCache(),
      logger: silentLogger,
      now: () => NOW,
    });

    expect(result.source).toBe('deterministic');
    expect(result.modelUsed).toBe('deterministic-rules-v1');
    expect(result.briefing.recommended_ground.name).toBe('Hauz Khas South Turf');
    expect(result.briefing.best_practice_window.available).toBe(true);
    expect(result.briefing.best_practice_window.start).toBe('14:00');
    expect(result.briefing.best_practice_window.end).toBe('16:00');
    expect(result.briefing.data_quality.limitations.some((l) => l.toLowerCase().includes('outdated'))).toBe(true);
    expect(result.briefing.captain_summary.length).toBeGreaterThan(30);
  });

  it('handles missing AQI data across all stations without inventing values', async () => {
    const evaluation = makeMissingAqiEvaluation();

    const result = await generateCaptainAdvisory(evaluation, {
      apiKey: '',
      cache: new BriefingCache(),
      logger: silentLogger,
      now: () => NOW,
    });

    expect(result.briefing.overall_status).toBe('Insufficient Data');
    expect(result.briefing.best_practice_window.available).toBe(false);
    expect(result.briefing.best_practice_window.start).toBeNull();
    expect(result.briefing.recommended_ground.name).toBeNull();
    expect(result.briefing.data_quality.confidence).toBe('Low');
    expect(result.briefing.data_quality.limitations.some((l) => l.toLowerCase().includes('missing'))).toBe(true);
  });

  it('clearly flags stale observations and never treats outdated readings as current', async () => {
    const staleReadings = buildDemoStaleScenario(NOW);
    // Make every station outdated (> 4 hours old)
    const fiveHoursAgo = new Date(Date.parse(NOW) - 300 * 60_000).toISOString();
    for (const bundle of Object.values(staleReadings)) {
      if (bundle.current) bundle.current.reportedAt = fiveHoursAgo;
    }
    const evaluation = evaluateGroundsAndWindows(DELHI_GROUNDS, DELHI_STATIONS, staleReadings, NOW);

    const result = await generateCaptainAdvisory(evaluation, {
      apiKey: '',
      cache: new BriefingCache(),
      logger: silentLogger,
      now: () => NOW,
    });

    expect(result.briefing.overall_status).toBe('Insufficient Data');
    expect(result.briefing.best_practice_window.available).toBe(false);
    expect(result.briefing.data_quality.freshness).toBe('Outdated');
    expect(
      result.briefing.data_quality.limitations.some((l) => l.toLowerCase().includes('outdated')),
    ).toBe(true);
  });

  it('falls back to deterministic briefing when the AI API fails or times out', async () => {
    const evaluation = makeSevereScenarioEvaluation();
    const failingAi: AiGeneratorFn = vi.fn().mockRejectedValue(new Error('503 Service Unavailable'));

    const result = await generateCaptainAdvisory(evaluation, {
      apiKey: 'test-key',
      aiGenerator: failingAi,
      cache: new BriefingCache(),
      logger: silentLogger,
      now: () => NOW,
    });

    expect(failingAi).toHaveBeenCalled();
    expect(result.source).toBe('deterministic');
    expect(result.fallbackReason).toBeTruthy();
    expect(result.briefing.overall_status).toBe('Unsuitable');
    expect(result.briefing.best_practice_window.available).toBe(false);
    expect(
      result.briefing.safety_advisory.some((line) => line.toLowerCase().includes('indoor')),
    ).toBe(true);
  });

  it('rejects invalid AI-generated JSON and safely falls back to deterministic briefing', async () => {
    const evaluation = makeStaleScenarioEvaluation();
    const invalidJsonAi: AiGeneratorFn = vi.fn().mockResolvedValue('Sure! Here is your briefing: {not valid json');

    const result = await generateCaptainAdvisory(evaluation, {
      apiKey: 'test-key',
      aiGenerator: invalidJsonAi,
      cache: new BriefingCache(),
      logger: silentLogger,
      now: () => NOW,
    });

    expect(result.source).toBe('deterministic');
    expect(result.fallbackReason).toBeTruthy();
    expect(result.briefing.recommended_ground.name).toBe('Hauz Khas South Turf');
    expect(result.briefing.safety_advisory.length).toBeGreaterThan(0);
  });

  it('handles missing or malformed hourly forecast data gracefully', async () => {
    const evaluation = makeBrokenForecastEvaluation();

    const result = await generateCaptainAdvisory(evaluation, {
      apiKey: '',
      cache: new BriefingCache(),
      logger: silentLogger,
      now: () => NOW,
    });

    expect(result.briefing.trend_direction).toBe('unavailable');
    expect(
      result.briefing.data_quality.limitations.some((l) => l.toLowerCase().includes('forecast')),
    ).toBe(true);
  });

  it('caches repeated briefings for identical evaluations and bypasses cache on forceRefresh', async () => {
    const evaluation = makeStaleScenarioEvaluation();
    const cache = new BriefingCache();
    const aiGenerator: AiGeneratorFn = vi.fn().mockResolvedValue(
      JSON.stringify({
        summary: 'Current AQI requires caution, with better forecast conditions in the afternoon.',
        best_practice_window: {
          reason: 'Forecast dips in the afternoon.',
        },
        recommended_ground: {
          reason: 'Best balance of fresh readings and station distance.',
          alternatives_note: 'Other grounds have stale or distant readings.',
        },
        safety_advisory: [
          'Verify live AQI before practice starts.',
          'Follow local public-health guidance for winter smog.',
        ],
        captain_summary: 'Target Hauz Khas South Turf in the afternoon and recheck live AQI before warm-up.',
      }),
    );

    const first = await generateCaptainAdvisory(evaluation, {
      apiKey: 'test-key',
      aiGenerator,
      cache,
      logger: silentLogger,
      now: () => NOW,
    });
    const second = await generateCaptainAdvisory(evaluation, {
      apiKey: 'test-key',
      aiGenerator,
      cache,
      logger: silentLogger,
      now: () => NOW,
    });
    const forced = await generateCaptainAdvisory(evaluation, {
      apiKey: 'test-key',
      aiGenerator,
      cache,
      forceRefresh: true,
      logger: silentLogger,
      now: () => NOW,
    });

    expect(first.cached).toBe(false);
    expect(second.cached).toBe(true);
    expect(forced.cached).toBe(false);
    expect(aiGenerator).toHaveBeenCalledTimes(2);
  });
});
