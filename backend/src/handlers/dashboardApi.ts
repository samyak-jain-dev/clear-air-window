import {
  buildDemoSevereScenario,
  buildDemoStaleScenario,
  DELHI_GROUNDS,
  DELHI_NCR_REFERENCE_POINTS,
  DELHI_STATIONS,
} from '../data/delhiCampus.js';
import { classifyAqi, evaluateGroundsAndWindows } from '../domain/scoring.js';
import { trainAndForecastAqi } from '../ml/aqiForecaster.js';
import { generateCaptainAdvisory } from '../services/advisoryService.js';
import { LiveAirQualityClient, type AirQualityFetcher } from '../services/airQualityClient.js';
import { dispatchAlertsToSns, evaluateAirQualityAlerts } from '../services/alertService.js';
import { computeHistoricalAnalytics } from '../services/analyticsService.js';
import { createRepositoryFromEnv, type AirQualityRepository } from '../services/repository.js';
import { createAlertNotifierFromEnv, type AlertNotifier } from '../services/snsNotifier.js';
import {
  acknowledgeAlertSchema,
  advisoryRequestSchema,
  alertPreferencesSchema,
  analyticsQuerySchema,
  buildCorsHeaders,
  dataModeSchema,
  forecastQuerySchema,
  MAX_REQUEST_BODY_BYTES,
  SlidingWindowRateLimiter,
} from '../services/security.js';
import type { DashboardEvaluation, DataMode, HeatmapPoint, StationReadingBundle } from '../types.js';
import { runAirQualityIngestion } from './ingestAirQuality.js';

export interface ApiGatewayEvent {
  rawPath?: string;
  headers?: Record<string, string | undefined>;
  requestContext?: {
    http?: {
      method?: string;
      path?: string;
      sourceIp?: string;
    };
  };
  queryStringParameters?: Record<string, string | undefined>;
  body?: string;
}

export interface ApiGatewayResponse {
  statusCode: number;
  headers: Record<string, string>;
  body: string;
}

export interface DashboardHandlerDeps {
  repository?: AirQualityRepository;
  fetcher?: AirQualityFetcher;
  notifier?: AlertNotifier | null;
  now?: () => string;
  geminiApiKey?: string;
  allowedOrigin?: string;
  rateLimiter?: SlidingWindowRateLimiter;
}

function getHeader(
  headers: Record<string, string | undefined> | undefined,
  name: string,
): string | undefined {
  if (!headers) return undefined;
  const lower = name.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === lower) return value;
  }
  return undefined;
}

function logStructured(level: 'info' | 'warn', event: string, meta: Record<string, unknown>) {
  if (process.env.VITEST) return;
  const line = JSON.stringify({ level, service: 'clear-air-window-api', event, ...meta });
  if (level === 'warn') console.warn(line);
  else console.info(line);
}

function parseMode(rawMode: string | undefined): DataMode {
  const result = dataModeSchema.safeParse(rawMode);
  return result.success ? result.data : 'live';
}

export function createDashboardHandler(deps: DashboardHandlerDeps = {}) {
  const repository = deps.repository ?? createRepositoryFromEnv();
  const fetcher =
    deps.fetcher ??
    new LiveAirQualityClient({
      waqiToken: process.env.WAQI_API_TOKEN,
    });
  const now = deps.now ?? (() => new Date().toISOString());
  const notifier = deps.notifier !== undefined ? deps.notifier : createAlertNotifierFromEnv();
  const rateLimiter = deps.rateLimiter ?? new SlidingWindowRateLimiter(120, 60_000);

  let ncrHeatmapCache: { expiresAtMs: number; points: HeatmapPoint[] } | null = null;

  return async function handleRequest(event: ApiGatewayEvent): Promise<ApiGatewayResponse> {
    const method = (event.requestContext?.http?.method ?? 'GET').toUpperCase();
    const path = event.requestContext?.http?.path ?? event.rawPath ?? '/';
    const requestOrigin = getHeader(event.headers, 'origin');
    const corsHeaders = buildCorsHeaders(
      requestOrigin,
      deps.allowedOrigin !== undefined ? deps.allowedOrigin : process.env.ALLOWED_ORIGIN,
    );

    const jsonResponse = (
      statusCode: number,
      payload: unknown,
      extraHeaders?: Record<string, string>,
    ): ApiGatewayResponse => ({
      statusCode,
      headers: { ...corsHeaders, ...extraHeaders },
      body: JSON.stringify(payload),
    });

    if (method === 'OPTIONS') {
      return { statusCode: 204, headers: corsHeaders, body: '' };
    }

    if (event.body && Buffer.byteLength(event.body, 'utf8') > MAX_REQUEST_BODY_BYTES) {
      logStructured('warn', 'payload_too_large', { path, bytes: Buffer.byteLength(event.body, 'utf8') });
      return jsonResponse(413, {
        error: `Request body exceeds the ${MAX_REQUEST_BODY_BYTES / 1024} KB size limit.`,
      });
    }

    const clientIp =
      event.requestContext?.http?.sourceIp ??
      getHeader(event.headers, 'x-forwarded-for')?.split(',')[0]?.trim() ??
      'local';
    const nowIso = now();
    const nowMs = Date.parse(nowIso) || Date.now();
    const limitResult = rateLimiter.check(clientIp, nowMs);
    if (!limitResult.allowed) {
      logStructured('warn', 'rate_limit_exceeded', { path, clientIp });
      return jsonResponse(
        429,
        { error: 'Too many requests. Please wait before retrying.' },
        { 'Retry-After': String(limitResult.retryAfterSeconds) },
      );
    }

    const loadReadingsForMode = async (
      mode: DataMode,
    ): Promise<{ bundles: Record<string, StationReadingBundle>; isDemo: boolean }> => {
      if (mode === 'demo_stale' || mode === 'demo_severe') {
        return {
          bundles:
            mode === 'demo_stale'
              ? buildDemoStaleScenario(nowIso)
              : buildDemoSevereScenario(nowIso),
          isDemo: true,
        };
      }

      const stored = await repository.getLatestReadings();
      const hasLive = Object.values(stored).some(
        (b) => b.current !== null && !b.current.isDemo,
      );
      if (hasLive) {
        return { bundles: stored, isDemo: false };
      }
      await runAirQualityIngestion({ repository, fetcher, now: () => nowIso });
      return { bundles: await repository.getLatestReadings(), isDemo: false };
    };

    try {
      if (method === 'GET' && path === '/api/health') {
        return jsonResponse(200, {
          status: 'ok',
          service: 'clear-air-window-api',
          storageMode: process.env.DATA_STORE_MODE === 'dynamodb' ? 'dynamodb' : 'local',
          readingsRetentionDays: Number(process.env.READINGS_TTL_DAYS || '90'),
          timestamp: nowIso,
        });
      }

      if (method === 'GET' && path === '/api/dashboard') {
        const mode = parseMode(event.queryStringParameters?.mode);

        if (mode === 'demo_stale' || mode === 'demo_severe') {
          const demoReadings =
            mode === 'demo_stale'
              ? buildDemoStaleScenario(nowIso)
              : buildDemoSevereScenario(nowIso);
          const evaluation = evaluateGroundsAndWindows(
            DELHI_GROUNDS,
            DELHI_STATIONS,
            demoReadings,
            nowIso,
          );
          return jsonResponse(200, {
            mode,
            isDemo: true,
            demoLabel:
              mode === 'demo_stale'
                ? 'DEMO DATA: Stale nearby reading vs. fresh moderate-distance reading'
                : 'DEMO DATA: Severe winter smog inversion across Delhi NCR',
            ...evaluation,
          });
        }

        const storedReadings = await repository.getLatestReadings();
        const hasStoredLiveData = Object.values(storedReadings).some(
          (bundle) => bundle.current !== null && !bundle.current.isDemo,
        );

        let evaluation: DashboardEvaluation;
        if (hasStoredLiveData) {
          const storedGrounds = await repository.getGrounds();
          const storedStations = await repository.getStations();
          evaluation = evaluateGroundsAndWindows(
            storedGrounds.length > 0 ? storedGrounds : DELHI_GROUNDS,
            storedStations.length > 0 ? storedStations : DELHI_STATIONS,
            storedReadings,
            nowIso,
          );
        } else {
          const ingested = await runAirQualityIngestion({
            repository,
            fetcher,
            now: () => nowIso,
          });
          evaluation = ingested.evaluation;
        }

        // Evaluate live alerts cleanly and publish to AWS SNS when configured & enabled.
        const alertState = await repository.getAlertState();
        const alertEval = evaluateAirQualityAlerts(evaluation, alertState, nowIso);
        await dispatchAlertsToSns(alertEval.newlyTriggered, alertEval.state.preferences, notifier);
        await repository.saveAlertState(alertEval.state);

        const liveStationCount = evaluation.grounds.filter((g) => g.current.aqi !== null).length;
        const weather = fetcher.fetchCampusWeather
          ? await fetcher.fetchCampusWeather(DELHI_GROUNDS[0].coordinates)
          : null;

        return jsonResponse(200, {
          mode: 'live',
          isDemo: false,
          liveStationCount,
          weather,
          ...evaluation,
        });
      }

      if (method === 'GET' && path === '/api/heatmap') {
        const mode = parseMode(event.queryStringParameters?.mode);
        const { bundles, isDemo } = await loadReadingsForMode(mode);
        const evaluation = evaluateGroundsAndWindows(
          DELHI_GROUNDS,
          DELHI_STATIONS,
          bundles,
          nowIso,
        );

        const campusPoints: HeatmapPoint[] = evaluation.grounds.map((g) => ({
          pointId: g.ground.groundId,
          name: g.ground.name,
          area: g.ground.campusZone,
          kind: 'campus_ground',
          coordinates: g.ground.coordinates,
          aqi: g.current.aqi,
          category: g.current.category,
          pm25: g.current.pm25,
          pm10: g.current.pm10,
          aqiStandard: g.current.aqiStandard,
          aqiStandardLabel: g.current.aqiStandardLabel,
          observationType: g.current.observationType,
          observationTypeLabel: g.current.observationTypeLabel,
          source: g.current.source,
          reportedAt: g.current.reportedAt,
          isDemo: g.current.isDemo,
        }));

        let surroundingPoints: HeatmapPoint[] = [];
        if (!isDemo && fetcher.fetchNcrReferencePoints) {
          if (ncrHeatmapCache && nowMs < ncrHeatmapCache.expiresAtMs) {
            surroundingPoints = ncrHeatmapCache.points;
          } else {
            surroundingPoints = await fetcher.fetchNcrReferencePoints(DELHI_NCR_REFERENCE_POINTS);
            if (surroundingPoints.length > 0) {
              ncrHeatmapCache = {
                expiresAtMs: nowMs + 10 * 60_000,
                points: surroundingPoints,
              };
            }
          }
        } else if (isDemo) {
          const baseDemoAqi = evaluation.grounds[0]?.current.aqi ?? 140;
          surroundingPoints = DELHI_NCR_REFERENCE_POINTS.map((pt, idx) => {
            const demoAqi = Math.max(40, Math.min(460, baseDemoAqi + (idx - 2) * 22));
            return {
              pointId: pt.pointId,
              name: pt.name,
              area: pt.area,
              kind: 'ncr_reference',
              coordinates: pt.coordinates,
              aqi: demoAqi,
              category: classifyAqi(demoAqi),
              pm25: Math.round(demoAqi * 0.56),
              pm10: Math.round(demoAqi * 0.92),
              aqiStandard: 'CPCB_ESTIMATE',
              aqiStandardLabel: 'CPCB Estimate (demo scenario)',
              observationType: 'demo',
              observationTypeLabel: 'Simulated Demo Scenario',
              source: 'DEMO DATA (Spatial Context)',
              reportedAt: nowIso,
              isDemo: true,
            };
          });
        }

        return jsonResponse(200, {
          mode,
          isDemo,
          generatedAt: nowIso,
          spatialCoverageNote: isDemo
            ? 'Showing labelled simulated points only. No continuous surface is fabricated between points.'
            : surroundingPoints.length > 0
              ? `Showing ${campusPoints.length} campus grounds + ${surroundingPoints.length} Delhi NCR Open-Meteo model grid points. Discrete location coverage is displayed honestly without inventing unmeasured areas.`
              : `Showing ${campusPoints.length} campus locations only. Surrounding NCR grid points were unavailable; no continuous heatmap surface was fabricated.`,
          points: [...campusPoints, ...surroundingPoints],
        });
      }

      if (method === 'GET' && path === '/api/forecast') {
        const parsedQuery = forecastQuerySchema.safeParse(event.queryStringParameters ?? {});
        if (!parsedQuery.success) {
          return jsonResponse(400, {
            error: 'Invalid forecast query parameters.',
            details: parsedQuery.error.flatten().fieldErrors,
          });
        }

        const { mode, groundId: requestedGroundId, horizon: horizonHours } = parsedQuery.data;
        const ground =
          DELHI_GROUNDS.find((g) => g.groundId === requestedGroundId) ?? DELHI_GROUNDS[0];
        const station =
          DELHI_STATIONS.find((s) => s.stationId === ground.primaryStationId) ?? DELHI_STATIONS[0];

        const { bundles, isDemo } = await loadReadingsForMode(mode);
        let bundle = bundles[station.stationId];
        if (!isDemo && (!bundle || !bundle.historyHourly || bundle.historyHourly.length < 36)) {
          bundle = await fetcher.fetchStationReadings(station);
          await repository.saveReadingBundle(bundle);
        }

        const forecastResult = trainAndForecastAqi({
          groundId: ground.groundId,
          groundName: ground.name,
          stationId: station.stationId,
          stationName: station.name,
          isDemo,
          source: bundle?.current?.source ?? station.provider,
          observationTypeLabel: bundle?.current?.observationTypeLabel,
          historyHourly: bundle?.historyHourly ?? [],
          upstreamForecastHourly: bundle?.hourly ?? [],
          horizonHours,
          nowIso,
        });

        return jsonResponse(200, forecastResult);
      }

      if (method === 'GET' && path === '/api/analytics') {
        const parsedQuery = analyticsQuerySchema.safeParse(event.queryStringParameters ?? {});
        if (!parsedQuery.success) {
          return jsonResponse(400, {
            error: 'Invalid analytics query parameters.',
            details: parsedQuery.error.flatten().fieldErrors,
          });
        }

        const { mode, range } = parsedQuery.data;
        const { bundles, isDemo } = await loadReadingsForMode(mode);

        // Ensure live stations have 14-day history loaded for analytics if cache only held older schema.
        if (!isDemo) {
          const needsBackfill = DELHI_STATIONS.some(
            (s) => (bundles[s.stationId]?.historyHourly?.length ?? 0) < 24,
          );
          if (needsBackfill) {
            await runAirQualityIngestion({ repository, fetcher, now: () => nowIso });
            const refreshed = await repository.getLatestReadings();
            Object.assign(bundles, refreshed);
          }
        }

        const analytics = computeHistoricalAnalytics({
          grounds: DELHI_GROUNDS,
          stations: DELHI_STATIONS,
          readingsByStation: bundles,
          range,
          isDemo,
          nowIso,
        });

        return jsonResponse(200, analytics);
      }

      if (method === 'GET' && path === '/api/alerts') {
        const alertState = await repository.getAlertState();
        return jsonResponse(200, {
          preferences: alertState.preferences,
          alerts: alertState.alerts,
          unreadCount: alertState.alerts.filter((a) => !a.acknowledged).length,
          snsConfigured: Boolean(process.env.ALERTS_SNS_TOPIC_ARN),
        });
      }

      if (method === 'PUT' && path === '/api/alerts/preferences') {
        if (!event.body) {
          return jsonResponse(400, { error: 'Missing alert preferences payload.' });
        }
        let raw: unknown;
        try {
          raw = JSON.parse(event.body);
        } catch {
          return jsonResponse(400, { error: 'Request body must be valid JSON.' });
        }

        const parsed = alertPreferencesSchema.safeParse(raw);
        if (!parsed.success) {
          return jsonResponse(400, {
            error: 'Invalid alert preferences.',
            details: parsed.error.flatten().fieldErrors,
          });
        }

        const currentState = await repository.getAlertState();
        const updatedState = {
          ...currentState,
          preferences: parsed.data,
        };
        await repository.saveAlertState(updatedState);

        let snsSubscriptionStatus: string | undefined;
        if (parsed.data.emailEnabled && parsed.data.emailAddress) {
          if (notifier) {
            const subResult = await notifier.subscribeEmail(parsed.data.emailAddress);
            snsSubscriptionStatus = subResult.message;
          } else {
            snsSubscriptionStatus =
              'Email saved in preferences. Configure ALERTS_SNS_TOPIC_ARN on AWS to activate SNS email delivery.';
          }
        }

        logStructured('info', 'alert_preferences_updated', {
          aqiThreshold: parsed.data.aqiThreshold,
          rapidSpikeDelta: parsed.data.rapidSpikeDelta,
          snsConfigured: Boolean(notifier),
        });

        return jsonResponse(200, {
          preferences: updatedState.preferences,
          alerts: updatedState.alerts,
          unreadCount: updatedState.alerts.filter((a) => !a.acknowledged).length,
          snsConfigured: Boolean(notifier),
          snsSubscriptionStatus,
        });
      }

      if (method === 'POST' && path === '/api/alerts/acknowledge') {
        let raw: unknown = {};
        if (event.body) {
          try {
            raw = JSON.parse(event.body);
          } catch {
            return jsonResponse(400, { error: 'Request body must be valid JSON.' });
          }
        }
        const parsed = acknowledgeAlertSchema.safeParse(raw);
        if (!parsed.success) {
          return jsonResponse(400, { error: 'Invalid acknowledge payload.' });
        }

        const currentState = await repository.getAlertState();
        const updatedAlerts = currentState.alerts.map((alert) => {
          if (parsed.data.acknowledgeAll || alert.alertId === parsed.data.alertId) {
            return { ...alert, acknowledged: true };
          }
          return alert;
        });

        const updatedState = { ...currentState, alerts: updatedAlerts };
        await repository.saveAlertState(updatedState);

        return jsonResponse(200, {
          preferences: updatedState.preferences,
          alerts: updatedState.alerts,
          unreadCount: updatedState.alerts.filter((a) => !a.acknowledged).length,
          snsConfigured: Boolean(process.env.ALERTS_SNS_TOPIC_ARN),
        });
      }

      if (method === 'POST' && path === '/api/refresh') {
        const summary = await runAirQualityIngestion({
          repository,
          fetcher,
          notifier,
          now,
        });
        ncrHeatmapCache = null;

        const alertState = await repository.getAlertState();
        const weather = fetcher.fetchCampusWeather
          ? await fetcher.fetchCampusWeather(DELHI_GROUNDS[0].coordinates)
          : null;
        return jsonResponse(200, {
          mode: 'live',
          isDemo: false,
          refreshedAt: summary.ingestedAt,
          liveStationCount: summary.stationsWithCurrentData,
          unreadAlerts: alertState.alerts.filter((a) => !a.acknowledged).length,
          weather,
          ...summary.evaluation,
        });
      }

      if (method === 'POST' && path === '/api/advisory') {
        if (!event.body) {
          return jsonResponse(400, { error: 'Missing request body with evaluation data.' });
        }

        let raw: unknown;
        try {
          raw = JSON.parse(event.body);
        } catch {
          return jsonResponse(400, { error: 'Request body must be valid JSON.' });
        }

        const parsed = advisoryRequestSchema.safeParse(raw);
        if (!parsed.success) {
          return jsonResponse(400, {
            error:
              'Invalid evaluation payload: evaluatedAt, grounds, timeSlots, and recommendation are required.',
            details: parsed.error.flatten().fieldErrors,
          });
        }

        const key = deps.geminiApiKey !== undefined ? deps.geminiApiKey : process.env.GEMINI_API_KEY;
        const result = await generateCaptainAdvisory(
          parsed.data.evaluation as unknown as DashboardEvaluation,
          {
            apiKey: key,
            forceRefresh: parsed.data.forceRefresh,
            now,
          },
        );
        return jsonResponse(200, result);
      }

      return jsonResponse(404, { error: `Route not found: ${method} ${path}` });
    } catch (err) {
      logStructured('warn', 'unhandled_request_error', {
        path,
        method,
        errorName: err instanceof Error ? err.name : 'UnknownError',
      });
      return jsonResponse(500, {
        error: 'Failed to process air-quality request. Try refreshing or switching to a demo scenario.',
      });
    }
  };
}

// AWS API Gateway HTTP API v2 Lambda entrypoint.
export const handler = createDashboardHandler();
