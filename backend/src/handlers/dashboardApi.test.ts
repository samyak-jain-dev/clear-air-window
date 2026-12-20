import { describe, expect, it } from 'vitest';
import { createDashboardHandler } from './dashboardApi.js';
import type { AirQualityFetcher } from '../services/airQualityClient.js';
import { InMemoryRepository } from '../services/repository.js';
import { SlidingWindowRateLimiter } from '../services/security.js';
import type { MonitoringStation, StationReadingBundle } from '../types.js';

function makeApiEvent(
  method: string,
  path: string,
  query?: Record<string, string>,
  body?: unknown,
  headers?: Record<string, string>,
) {
  return {
    headers,
    requestContext: {
      http: {
        method,
        path,
        sourceIp: '127.0.0.1',
      },
    },
    rawPath: path,
    queryStringParameters: query,
    body: body ? JSON.stringify(body) : undefined,
  };
}

describe('dashboardApi Lambda handler', () => {
  it('returns service status on GET /api/health', async () => {
    const repo = new InMemoryRepository();
    const handler = createDashboardHandler({ repository: repo });

    const response = await handler(makeApiEvent('GET', '/api/health'));
    const parsed = JSON.parse(response.body);

    expect(response.statusCode).toBe(200);
    expect(parsed.status).toBe('ok');
    expect(parsed.service).toBe('clear-air-window-api');
  });

  it('serves clearly labelled demo_stale scenario without claiming readings are live', async () => {
    const repo = new InMemoryRepository();
    const handler = createDashboardHandler({ repository: repo });

    const response = await handler(makeApiEvent('GET', '/api/dashboard', { mode: 'demo_stale' }));
    const parsed = JSON.parse(response.body);

    expect(response.statusCode).toBe(200);
    expect(parsed.mode).toBe('demo_stale');
    expect(parsed.isDemo).toBe(true);
    expect(parsed.grounds).toHaveLength(3);
    expect(parsed.grounds.every((g: { current: { isDemo: boolean } }) => g.current.isDemo)).toBe(true);
    expect(parsed.recommendation.unsuitable).toBe(false);
    expect(parsed.recommendation.recommendedGroundId).toBe('hauz-khas-turf');
  });

  it('marks practice unsuitable in demo_severe scenario', async () => {
    const repo = new InMemoryRepository();
    const handler = createDashboardHandler({ repository: repo });

    const response = await handler(makeApiEvent('GET', '/api/dashboard', { mode: 'demo_severe' }));
    const parsed = JSON.parse(response.body);

    expect(response.statusCode).toBe(200);
    expect(parsed.mode).toBe('demo_severe');
    expect(parsed.isDemo).toBe(true);
    expect(parsed.recommendation.unsuitable).toBe(true);
  });

  it('returns live error metadata honestly when upstream API fails instead of faking live data', async () => {
    const repo = new InMemoryRepository();
    const failingFetcher: AirQualityFetcher = {
      async fetchStationReadings(station: MonitoringStation): Promise<StationReadingBundle> {
        return {
          stationId: station.stationId,
          current: null,
          hourly: [],
        };
      },
    };

    const handler = createDashboardHandler({
      repository: repo,
      fetcher: failingFetcher,
    });

    const response = await handler(makeApiEvent('GET', '/api/dashboard', { mode: 'live' }));
    const parsed = JSON.parse(response.body);

    expect(response.statusCode).toBe(200);
    expect(parsed.mode).toBe('live');
    expect(parsed.isDemo).toBe(false);
    expect(parsed.recommendation.unsuitable).toBe(true);
    expect(parsed.grounds.every((g: { current: { aqi: number | null } }) => g.current.aqi === null)).toBe(true);
  });

  it('returns a structured deterministic briefing on POST /api/advisory when GEMINI_API_KEY is unset', async () => {
    const repo = new InMemoryRepository();
    const handler = createDashboardHandler({
      repository: repo,
      geminiApiKey: '',
    });

    const dashboardRes = await handler(makeApiEvent('GET', '/api/dashboard', { mode: 'demo_stale' }));
    const dashboard = JSON.parse(dashboardRes.body);

    const advisoryRes = await handler(
      makeApiEvent('POST', '/api/advisory', undefined, { evaluation: dashboard, forceRefresh: true }),
    );
    const advisoryBody = JSON.parse(advisoryRes.body);

    expect(advisoryRes.statusCode).toBe(200);
    expect(advisoryBody.source).toBe('deterministic');
    expect(advisoryBody.advisory.length).toBeGreaterThan(20);
    expect(advisoryBody.briefing.title).toBe("AI Captain's Briefing");
    expect(advisoryBody.briefing.recommended_ground.name).toBe('Hauz Khas South Turf');
    expect(Array.isArray(advisoryBody.briefing.safety_advisory)).toBe(true);
  });

  it('returns 400 on POST /api/advisory for malformed JSON or incomplete payload', async () => {
    const repo = new InMemoryRepository();
    const handler = createDashboardHandler({ repository: repo, geminiApiKey: '' });

    const malformed = await handler({
      requestContext: { http: { method: 'POST', path: '/api/advisory' } },
      rawPath: '/api/advisory',
      body: '{invalid json',
    });
    expect(malformed.statusCode).toBe(400);

    const incomplete = await handler(
      makeApiEvent('POST', '/api/advisory', undefined, { evaluation: { evaluatedAt: '2026-12-20T09:00:00Z' } }),
    );
    expect(incomplete.statusCode).toBe(400);
  });

  it('serves trained 48-hour ML forecast with backtest and error metrics on GET /api/forecast', async () => {
    const repo = new InMemoryRepository();
    const handler = createDashboardHandler({ repository: repo });

    const response = await handler(
      makeApiEvent('GET', '/api/forecast', {
        mode: 'demo_stale',
        groundId: 'hauz-khas-turf',
        horizon: '48',
      }),
    );
    const body = JSON.parse(response.body);

    expect(response.statusCode).toBe(200);
    expect(body.status).toBe('ready');
    expect(body.isDemo).toBe(true);
    expect(body.groundId).toBe('hauz-khas-turf');
    expect(body.forecast).toHaveLength(48);
    expect(body.backtest.length).toBeGreaterThanOrEqual(20);
    expect(body.metrics.mae).toBeGreaterThanOrEqual(0);
    expect(body.metrics.rmse).toBeGreaterThanOrEqual(body.metrics.mae);
    expect(body.baselines).toHaveLength(2);
  });

  it('enforces configured CORS origin, rejects oversized bodies (413), and rate limits bursts (429)', async () => {
    const repo = new InMemoryRepository();
    const strictLimiter = new SlidingWindowRateLimiter(2, 60_000);
    const handler = createDashboardHandler({
      repository: repo,
      allowedOrigin: 'https://clearair.example.com',
      rateLimiter: strictLimiter,
    });

    const okRes = await handler(
      makeApiEvent('GET', '/api/health', undefined, undefined, {
        origin: 'https://clearair.example.com',
      }),
    );
    expect(okRes.statusCode).toBe(200);
    expect(okRes.headers['Access-Control-Allow-Origin']).toBe('https://clearair.example.com');
    expect(okRes.headers['Access-Control-Allow-Origin']).not.toBe('*');

    // Oversized body > 64 KB must return 413.
    const hugeBody = JSON.stringify({ pad: 'x'.repeat(70_000) });
    const tooLarge = await handler({
      requestContext: { http: { method: 'POST', path: '/api/advisory', sourceIp: '10.0.0.1' } },
      rawPath: '/api/advisory',
      body: hugeBody,
    });
    expect(tooLarge.statusCode).toBe(413);

    // Rate limit allows 2 hits per IP, 3rd returns 429 with Retry-After.
    await handler(makeApiEvent('GET', '/api/health'));
    const limited = await handler(makeApiEvent('GET', '/api/health'));
    expect(limited.statusCode).toBe(429);
    expect(limited.headers['Retry-After']).toBeTruthy();
  });

  it('serves heatmap, historical analytics, and alert preferences with zod validation', async () => {
    const repo = new InMemoryRepository();
    const handler = createDashboardHandler({ repository: repo });

    const heatmapRes = await handler(makeApiEvent('GET', '/api/heatmap', { mode: 'demo_stale' }));
    const heatmap = JSON.parse(heatmapRes.body);
    expect(heatmapRes.statusCode).toBe(200);
    expect(heatmap.points.length).toBeGreaterThanOrEqual(3);

    const analyticsRes = await handler(
      makeApiEvent('GET', '/api/analytics', { mode: 'demo_stale', range: 'weekly' }),
    );
    const analytics = JSON.parse(analyticsRes.body);
    expect(analyticsRes.statusCode).toBe(200);
    expect(analytics.dailySeries.length).toBeGreaterThan(7);
    expect(analytics.timeOfDayPattern).toHaveLength(4);

    // Invalid alert threshold (out of range) returns 400.
    const badPrefs = await handler(
      makeApiEvent('PUT', '/api/alerts/preferences', undefined, {
        aqiThreshold: 10,
        rapidSpikeDelta: 40,
        notifySlotChanges: true,
        emailEnabled: false,
        emailAddress: '',
      }),
    );
    expect(badPrefs.statusCode).toBe(400);

    const goodPrefs = await handler(
      makeApiEvent('PUT', '/api/alerts/preferences', undefined, {
        aqiThreshold: 180,
        rapidSpikeDelta: 35,
        notifySlotChanges: true,
        emailEnabled: false,
        emailAddress: '',
        cooldownMinutes: 45,
      }),
    );
    expect(goodPrefs.statusCode).toBe(200);
    expect(JSON.parse(goodPrefs.body).preferences.aqiThreshold).toBe(180);
  });
});
