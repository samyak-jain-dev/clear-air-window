import {
  buildDemoSevereScenario,
  buildDemoStaleScenario,
  DELHI_GROUNDS,
  DELHI_STATIONS,
} from '../data/delhiCampus.js';
import { evaluateGroundsAndWindows } from '../domain/scoring.js';
import { trainAndForecastAqi } from '../ml/aqiForecaster.js';
import { generateCaptainAdvisory } from '../services/advisoryService.js';
import { LiveAirQualityClient, type AirQualityFetcher } from '../services/airQualityClient.js';
import { createRepositoryFromEnv, type AirQualityRepository } from '../services/repository.js';
import type { DashboardEvaluation, DataMode } from '../types.js';
import { runAirQualityIngestion } from './ingestAirQuality.js';

export interface ApiGatewayEvent {
  rawPath?: string;
  requestContext?: {
    http?: {
      method?: string;
      path?: string;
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
  now?: () => string;
  geminiApiKey?: string;
}

const CORS_HEADERS: Record<string, string> = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

function jsonResponse(statusCode: number, payload: unknown): ApiGatewayResponse {
  return {
    statusCode,
    headers: CORS_HEADERS,
    body: JSON.stringify(payload),
  };
}

function parseMode(rawMode: string | undefined): DataMode {
  if (rawMode === 'demo_stale' || rawMode === 'demo_severe') {
    return rawMode;
  }
  return 'live';
}

export function createDashboardHandler(deps: DashboardHandlerDeps = {}) {
  const repository = deps.repository ?? createRepositoryFromEnv();
  const fetcher =
    deps.fetcher ??
    new LiveAirQualityClient({
      waqiToken: process.env.WAQI_API_TOKEN,
    });
  const now = deps.now ?? (() => new Date().toISOString());

  return async function handleRequest(event: ApiGatewayEvent): Promise<ApiGatewayResponse> {
    const method = (event.requestContext?.http?.method ?? 'GET').toUpperCase();
    const path = event.requestContext?.http?.path ?? event.rawPath ?? '/';

    if (method === 'OPTIONS') {
      return { statusCode: 204, headers: CORS_HEADERS, body: '' };
    }

    try {
      if (method === 'GET' && path === '/api/health') {
        return jsonResponse(200, {
          status: 'ok',
          service: 'clear-air-window-api',
          storageMode: process.env.DATA_STORE_MODE === 'dynamodb' ? 'dynamodb' : 'local',
          timestamp: now(),
        });
      }

      if (method === 'GET' && path === '/api/dashboard') {
        const mode = parseMode(event.queryStringParameters?.mode);
        const nowIso = now();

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

      if (method === 'GET' && path === '/api/forecast') {
        const mode = parseMode(event.queryStringParameters?.mode);
        const nowIso = now();
        const rawHorizon = Number(event.queryStringParameters?.horizon ?? '48');
        const horizonHours: 24 | 48 = rawHorizon === 24 ? 24 : 48;
        const requestedGroundId = event.queryStringParameters?.groundId;

        const ground =
          DELHI_GROUNDS.find((g) => g.groundId === requestedGroundId) ?? DELHI_GROUNDS[0];
        const station =
          DELHI_STATIONS.find((s) => s.stationId === ground.primaryStationId) ?? DELHI_STATIONS[0];

        let historyHourly = [] as NonNullable<
          ReturnType<typeof buildDemoStaleScenario>[string]['historyHourly']
        >;
        let upstreamForecastHourly = [] as ReturnType<
          typeof buildDemoStaleScenario
        >[string]['hourly'];
        let source = station.provider;
        let isDemo = false;

        if (mode === 'demo_stale' || mode === 'demo_severe') {
          const demoBundles =
            mode === 'demo_stale'
              ? buildDemoStaleScenario(nowIso)
              : buildDemoSevereScenario(nowIso);
          const bundle = demoBundles[station.stationId];
          historyHourly = bundle?.historyHourly ?? [];
          upstreamForecastHourly = bundle?.hourly ?? [];
          source = bundle?.current?.source ?? 'DEMO DATA';
          isDemo = true;
        } else {
          const storedReadings = await repository.getLatestReadings();
          let bundle = storedReadings[station.stationId];
          if (!bundle || !bundle.historyHourly || bundle.historyHourly.length < 36) {
            bundle = await fetcher.fetchStationReadings(station);
            await repository.saveReadingBundle(bundle);
          }
          historyHourly = bundle.historyHourly ?? [];
          upstreamForecastHourly = bundle.hourly ?? [];
          source = bundle.current?.source ?? 'Open-Meteo Air Quality API (Live)';
        }

        const forecastResult = trainAndForecastAqi({
          groundId: ground.groundId,
          groundName: ground.name,
          stationId: station.stationId,
          stationName: station.name,
          isDemo,
          source,
          historyHourly,
          upstreamForecastHourly,
          horizonHours,
          nowIso,
        });

        return jsonResponse(200, forecastResult);
      }

      if (method === 'POST' && path === '/api/refresh') {
        const summary = await runAirQualityIngestion({
          repository,
          fetcher,
          now,
        });
        const weather = fetcher.fetchCampusWeather
          ? await fetcher.fetchCampusWeather(DELHI_GROUNDS[0].coordinates)
          : null;
        return jsonResponse(200, {
          mode: 'live',
          isDemo: false,
          refreshedAt: summary.ingestedAt,
          liveStationCount: summary.stationsWithCurrentData,
          weather,
          ...summary.evaluation,
        });
      }

      if (method === 'POST' && path === '/api/advisory') {
        if (!event.body) {
          return jsonResponse(400, { error: 'Missing request body with evaluation data.' });
        }

        let parsed: { evaluation?: DashboardEvaluation; forceRefresh?: boolean };
        try {
          parsed = JSON.parse(event.body) as {
            evaluation?: DashboardEvaluation;
            forceRefresh?: boolean;
          };
        } catch {
          return jsonResponse(400, { error: 'Request body must be valid JSON.' });
        }

        const evalPayload = parsed.evaluation;
        if (
          !evalPayload ||
          typeof evalPayload !== 'object' ||
          !evalPayload.recommendation ||
          !Array.isArray(evalPayload.grounds) ||
          !Array.isArray(evalPayload.timeSlots) ||
          typeof evalPayload.evaluatedAt !== 'string'
        ) {
          return jsonResponse(400, {
            error:
              'Invalid evaluation payload: evaluatedAt, grounds, timeSlots, and recommendation are required.',
          });
        }

        const key = deps.geminiApiKey !== undefined ? deps.geminiApiKey : process.env.GEMINI_API_KEY;
        const result = await generateCaptainAdvisory(evalPayload, {
          apiKey: key,
          forceRefresh: Boolean(parsed.forceRefresh),
          now,
        });
        return jsonResponse(200, result);
      }

      return jsonResponse(404, { error: `Route not found: ${method} ${path}` });
    } catch {
      return jsonResponse(500, {
        error: 'Failed to process air-quality request. Try refreshing or switching to a demo scenario.',
      });
    }
  };
}

// AWS API Gateway HTTP API v2 Lambda entrypoint.
export const handler = createDashboardHandler();
