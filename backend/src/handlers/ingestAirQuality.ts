import { DELHI_GROUNDS, DELHI_STATIONS } from '../data/delhiCampus.js';
import { evaluateGroundsAndWindows } from '../domain/scoring.js';
import { LiveAirQualityClient, type AirQualityFetcher } from '../services/airQualityClient.js';
import { dispatchAlertsToSns, evaluateAirQualityAlerts } from '../services/alertService.js';
import { createRepositoryFromEnv, type AirQualityRepository } from '../services/repository.js';
import { createAlertNotifierFromEnv, type AlertNotifier } from '../services/snsNotifier.js';
import type { DashboardEvaluation, StationReadingBundle } from '../types.js';

export interface IngestDependencies {
  repository?: AirQualityRepository;
  fetcher?: AirQualityFetcher;
  notifier?: AlertNotifier | null;
  now?: () => string;
}

export interface IngestSummary {
  ingestedAt: string;
  stationsFetched: number;
  stationsWithCurrentData: number;
  evaluation: DashboardEvaluation;
}

export async function runAirQualityIngestion(
  deps: IngestDependencies = {},
): Promise<IngestSummary> {
  const repository = deps.repository ?? createRepositoryFromEnv();
  const fetcher =
    deps.fetcher ??
    new LiveAirQualityClient({
      waqiToken: process.env.WAQI_API_TOKEN,
    });
  const nowIso = deps.now ? deps.now() : new Date().toISOString();

  await Promise.all([
    repository.saveGrounds(DELHI_GROUNDS),
    repository.saveStations(DELHI_STATIONS),
  ]);

  const bundles = await Promise.all(
    DELHI_STATIONS.map((station) => fetcher.fetchStationReadings(station)),
  );

  const readingsByStation: Record<string, StationReadingBundle> = {};
  for (const bundle of bundles) {
    readingsByStation[bundle.stationId] = bundle;
    await repository.saveReadingBundle(bundle);
  }

  const evaluation = evaluateGroundsAndWindows(
    DELHI_GROUNDS,
    DELHI_STATIONS,
    readingsByStation,
    nowIso,
  );
  await repository.saveRecommendation(evaluation.recommendation, nowIso);

  const alertState = await repository.getAlertState();
  const alertEval = evaluateAirQualityAlerts(evaluation, alertState, nowIso);
  const notifier = deps.notifier !== undefined ? deps.notifier : createAlertNotifierFromEnv();
  await dispatchAlertsToSns(alertEval.newlyTriggered, alertEval.state.preferences, notifier);
  await repository.saveAlertState(alertEval.state);

  const stationsWithCurrentData = bundles.filter((b) => b.current !== null).length;

  return {
    ingestedAt: nowIso,
    stationsFetched: bundles.length,
    stationsWithCurrentData,
    evaluation,
  };
}

// AWS EventBridge scheduled Lambda entrypoint.
export async function handler(): Promise<{ statusCode: number; body: string }> {
  const summary = await runAirQualityIngestion();
  return {
    statusCode: 200,
    body: JSON.stringify({
      message: 'Air quality ingestion completed',
      ingestedAt: summary.ingestedAt,
      stationsFetched: summary.stationsFetched,
      stationsWithCurrentData: summary.stationsWithCurrentData,
      recommendedGroundId: summary.evaluation.recommendation.recommendedGroundId,
      unsuitable: summary.evaluation.recommendation.unsuitable,
    }),
  };
}
