import { classifyAqi } from '../domain/scoring.js';
import type {
  CricketGround,
  HistoricalAnalyticsResult,
  HistoricalDailyPoint,
  HistoricalLocationSummary,
  HourlyAirQualityPoint,
  MonitoringStation,
  StationReadingBundle,
  TimeOfDayPatternPoint,
} from '../types.js';

const TIME_BUCKETS = [
  { slotId: 'morning', label: 'Morning (06:00 - 09:00)', start: 6, end: 8 },
  { slotId: 'mid_morning', label: 'Mid-Morning (09:00 - 12:00)', start: 9, end: 11 },
  { slotId: 'afternoon', label: 'Afternoon (12:00 - 16:00)', start: 12, end: 15 },
  { slotId: 'evening', label: 'Evening (16:00 - 20:00)', start: 16, end: 19 },
];

function extractHour(iso: string): number | null {
  const match = /T(\d{2}):/.exec(iso);
  return match ? Number(match[1]) : null;
}

function extractDate(iso: string): string {
  return iso.slice(0, 10);
}

// Restrict historical analytics strictly to observed/past records, never future forecasts.
function filterHistoricalOnly(points: HourlyAirQualityPoint[], nowMs: number): HourlyAirQualityPoint[] {
  return points.filter((p) => {
    if (p.isForecast) return false;
    const ms = Date.parse(p.timestamp);
    if (Number.isNaN(ms) || ms > nowMs) return false;
    return typeof p.aqi === 'number' && Number.isFinite(p.aqi);
  });
}

export function computeHistoricalAnalytics(input: {
  grounds: CricketGround[];
  stations: MonitoringStation[];
  readingsByStation: Record<string, StationReadingBundle>;
  range: 'daily' | 'weekly';
  isDemo: boolean;
  nowIso: string;
  retentionDays?: number;
}): HistoricalAnalyticsResult {
  const { grounds, stations, readingsByStation, range, isDemo, nowIso } = input;
  const retentionDays = input.retentionDays ?? Number(process.env.READINGS_TTL_DAYS || '90');
  const nowMs = Date.parse(nowIso) || Date.now();
  const windowDays = range === 'daily' ? 7 : 14;
  const cutoffMs = nowMs - windowDays * 24 * 3600_000;

  const stationMap = new Map(stations.map((s) => [s.stationId, s]));

  const dailyBuckets = new Map<
    string,
    { aqiSum: number; aqiMin: number; aqiMax: number; pm25Sum: number; pm25Count: number; count: number }
  >();
  const todBuckets = new Map<
    string,
    { aqiSum: number; pm25Sum: number; pm25Count: number; count: number }
  >(TIME_BUCKETS.map((b) => [b.slotId, { aqiSum: 0, pm25Sum: 0, pm25Count: 0, count: 0 }]));

  let earliestMs = Number.POSITIVE_INFINITY;
  let latestMs = Number.NEGATIVE_INFINITY;
  let totalObservations = 0;

  const locationComparison: HistoricalLocationSummary[] = grounds.map((ground) => {
    const station = stationMap.get(ground.primaryStationId);
    const bundle = readingsByStation[ground.primaryStationId];
    const rawHistory = bundle?.historyHourly ?? [];
    const observed = filterHistoricalOnly(rawHistory, nowMs).filter(
      (p) => Date.parse(p.timestamp) >= cutoffMs,
    );

    let locAqiSum = 0;
    let locPm25Sum = 0;
    let locPm25Count = 0;
    let suitableCount = 0;

    for (const pt of observed) {
      const aqi = pt.aqi as number;
      const ms = Date.parse(pt.timestamp);
      if (ms < earliestMs) earliestMs = ms;
      if (ms > latestMs) latestMs = ms;
      totalObservations += 1;

      locAqiSum += aqi;
      if (aqi <= 200) suitableCount += 1;
      if (typeof pt.pm25 === 'number' && Number.isFinite(pt.pm25)) {
        locPm25Sum += pt.pm25;
        locPm25Count += 1;
      }

      const dayKey = extractDate(pt.timestamp);
      const dayAcc = dailyBuckets.get(dayKey) ?? {
        aqiSum: 0,
        aqiMin: Number.POSITIVE_INFINITY,
        aqiMax: Number.NEGATIVE_INFINITY,
        pm25Sum: 0,
        pm25Count: 0,
        count: 0,
      };
      dayAcc.aqiSum += aqi;
      dayAcc.aqiMin = Math.min(dayAcc.aqiMin, aqi);
      dayAcc.aqiMax = Math.max(dayAcc.aqiMax, aqi);
      dayAcc.count += 1;
      if (typeof pt.pm25 === 'number' && Number.isFinite(pt.pm25)) {
        dayAcc.pm25Sum += pt.pm25;
        dayAcc.pm25Count += 1;
      }
      dailyBuckets.set(dayKey, dayAcc);

      const hour = extractHour(pt.timestamp);
      if (hour !== null) {
        const slot = TIME_BUCKETS.find((b) => hour >= b.start && hour <= b.end);
        if (slot) {
          const todAcc = todBuckets.get(slot.slotId)!;
          todAcc.aqiSum += aqi;
          todAcc.count += 1;
          if (typeof pt.pm25 === 'number' && Number.isFinite(pt.pm25)) {
            todAcc.pm25Sum += pt.pm25;
            todAcc.pm25Count += 1;
          }
        }
      }
    }

    const observationTypeLabel = isDemo
      ? 'Simulated Demo History'
      : bundle?.current?.observationTypeLabel ?? 'Model-Based Historical Archive (Open-Meteo)';

    return {
      groundId: ground.groundId,
      groundName: ground.name,
      stationName: station?.name ?? ground.primaryStationId,
      avgAqi: observed.length > 0 ? Math.round(locAqiSum / observed.length) : null,
      avgPm25: locPm25Count > 0 ? Math.round(locPm25Sum / locPm25Count) : null,
      pctHoursSuitable: observed.length > 0 ? Math.round((suitableCount / observed.length) * 100) : 0,
      sampleCount: observed.length,
      observationTypeLabel,
    };
  });

  const dailySeries: HistoricalDailyPoint[] = Array.from(dailyBuckets.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, acc]) => ({
      date,
      avgAqi: Math.round(acc.aqiSum / acc.count),
      minAqi: Math.round(acc.aqiMin),
      maxAqi: Math.round(acc.aqiMax),
      avgPm25: acc.pm25Count > 0 ? Math.round(acc.pm25Sum / acc.pm25Count) : null,
      sampleCount: acc.count,
    }));

  const timeOfDayPattern: TimeOfDayPatternPoint[] = TIME_BUCKETS.map((bucket) => {
    const acc = todBuckets.get(bucket.slotId)!;
    return {
      slotId: bucket.slotId,
      label: bucket.label,
      avgAqi: acc.count > 0 ? Math.round(acc.aqiSum / acc.count) : null,
      avgPm25: acc.pm25Count > 0 ? Math.round(acc.pm25Sum / acc.pm25Count) : null,
      sampleCount: acc.count,
    };
  });

  const populatedSlots = timeOfDayPattern.filter((s) => s.avgAqi !== null);
  const sortedSlots = [...populatedSlots].sort((a, b) => (a.avgAqi as number) - (b.avgAqi as number));

  const safest = sortedSlots[0] ?? null;
  const worst = sortedSlots[sortedSlots.length - 1] ?? null;

  return {
    range,
    isDemo,
    generatedAt: nowIso,
    retentionDays,
    observationTypeLabel: isDemo
      ? 'Simulated Demo History (not live observations)'
      : 'Historical Archive Only (Forecasts Excluded)',
    dataRangeStart: Number.isFinite(earliestMs) ? new Date(earliestMs).toISOString() : null,
    dataRangeEnd: Number.isFinite(latestMs) ? new Date(latestMs).toISOString() : null,
    totalObservations,
    dailySeries,
    locationComparison,
    timeOfDayPattern,
    safestPeriod: safest
      ? {
          label: safest.label,
          avgAqi: safest.avgAqi as number,
          category: classifyAqi(safest.avgAqi as number),
        }
      : null,
    mostPollutedPeriod: worst
      ? {
          label: worst.label,
          avgAqi: worst.avgAqi as number,
          category: classifyAqi(worst.avgAqi as number),
        }
      : null,
    note: `Aggregated strictly from historical past observations (${windowDays}-day view; DynamoDB retention policy configured for ${retentionDays} days). Future forecasts are excluded.`,
  };
}
