import { classifyAqi } from '../domain/scoring.js';
import type {
  ConfidenceLevel,
  HourlyAirQualityPoint,
  MlBacktestPoint,
  MlBaselineComparison,
  MlFeatureWeight,
  MlForecastPoint,
  MlForecastResult,
  MlModelErrorMetrics,
  MlPracticeWindowPick,
} from '../types.js';

export interface TrainAndForecastInput {
  groundId: string;
  groundName: string;
  stationId: string;
  stationName: string;
  isDemo: boolean;
  source: string;
  observationTypeLabel?: string;
  historyHourly: HourlyAirQualityPoint[];
  upstreamForecastHourly: HourlyAirQualityPoint[];
  horizonHours: 24 | 48;
  nowIso: string;
}

const MIN_REQUIRED_HOURS = 36;
const MAX_LAG = 24;
const RIDGE_LAMBDA = 2.5;

const BASE_FEATURE_NAMES = [
  'Lag 1h AQI',
  'Lag 2h AQI',
  'Lag 3h AQI',
  'Lag 6h AQI',
  'Lag 24h Diurnal AQI',
  '6h Rolling Mean',
  '3h Momentum',
  'Diurnal Sin(hour)',
  'Diurnal Cos(hour)',
] as const;

const WEATHER_FEATURE_NAMES = [
  'Lag 1h PM2.5',
  'Temperature (°C)',
  'Humidity (%)',
  'Wind Speed (km/h)',
] as const;

interface CleanPoint {
  ms: number;
  timestamp: string;
  hour: number;
  aqi: number;
  pm25: number | null;
  temperatureC: number | null;
  humidityPercent: number | null;
  windSpeedKmh: number | null;
}

function extractLocalHour(iso: string): number {
  const match = /T(\d{2}):/.exec(iso);
  if (match) return Number(match[1]);
  const istDate = new Date(Date.parse(iso) + 5.5 * 3600_000);
  return istDate.getUTCHours();
}

function formatIstIso(epochMs: number): string {
  const ist = new Date(epochMs + 5.5 * 3600_000);
  return `${ist.toISOString().slice(0, 16)}:00+05:30`;
}

function prepareHistoricalSeries(raw: HourlyAirQualityPoint[]): CleanPoint[] {
  const deduped = new Map<number, CleanPoint>();

  for (const point of raw) {
    if (point.isForecast) continue;
    const ms = Date.parse(point.timestamp);
    if (Number.isNaN(ms)) continue;
    if (typeof point.aqi !== 'number' || !Number.isFinite(point.aqi)) continue;
    deduped.set(ms, {
      ms,
      timestamp: point.timestamp,
      hour: extractLocalHour(point.timestamp),
      aqi: point.aqi,
      pm25: typeof point.pm25 === 'number' && Number.isFinite(point.pm25) ? point.pm25 : null,
      temperatureC:
        typeof point.temperatureC === 'number' && Number.isFinite(point.temperatureC)
          ? point.temperatureC
          : null,
      humidityPercent:
        typeof point.humidityPercent === 'number' && Number.isFinite(point.humidityPercent)
          ? point.humidityPercent
          : null,
      windSpeedKmh:
        typeof point.windSpeedKmh === 'number' && Number.isFinite(point.windSpeedKmh)
          ? point.windSpeedKmh
          : null,
    });
  }

  return Array.from(deduped.values()).sort((a, b) => a.ms - b.ms);
}

function hasSufficientWeatherCoverage(points: CleanPoint[]): boolean {
  const complete = points.filter(
    (p) =>
      p.pm25 !== null &&
      p.temperatureC !== null &&
      p.humidityPercent !== null &&
      p.windSpeedKmh !== null,
  ).length;
  return points.length > 0 && complete / points.length >= 0.7;
}

function buildFeatureVector(
  values: number[],
  idx: number,
  targetHour: number,
  weatherCtx?: {
    pm25Lag1: number;
    temperatureC: number;
    humidityPercent: number;
    windSpeedKmh: number;
  },
): number[] {
  const lag1 = values[idx - 1];
  const lag2 = values[idx - 2];
  const lag3 = values[idx - 3];
  const lag6 = values[idx - 6];
  const lag24 = values[idx - 24];

  let sum6 = 0;
  for (let k = 1; k <= 6; k += 1) sum6 += values[idx - k];
  const rolling6 = sum6 / 6;

  const momentum3 = lag1 - values[idx - 4];
  const angle = (2 * Math.PI * targetHour) / 24;

  const base = [
    lag1,
    lag2,
    lag3,
    lag6,
    lag24,
    rolling6,
    momentum3,
    Math.sin(angle),
    Math.cos(angle),
  ];

  if (!weatherCtx) return base;
  return [
    ...base,
    weatherCtx.pm25Lag1,
    weatherCtx.temperatureC,
    weatherCtx.humidityPercent,
    weatherCtx.windSpeedKmh,
  ];
}

interface Scaler {
  means: number[];
  stds: number[];
}

function fitScaler(rows: number[][]): Scaler {
  const cols = rows[0].length;
  const means = new Array<number>(cols).fill(0);
  const stds = new Array<number>(cols).fill(1);

  for (const row of rows) {
    for (let j = 0; j < cols; j += 1) means[j] += row[j];
  }
  for (let j = 0; j < cols; j += 1) means[j] /= rows.length;

  for (const row of rows) {
    for (let j = 0; j < cols; j += 1) {
      const diff = row[j] - means[j];
      stds[j] += diff * diff;
    }
  }
  for (let j = 0; j < cols; j += 1) {
    const variance = stds[j] / rows.length;
    stds[j] = variance > 1e-8 ? Math.sqrt(variance) : 1;
  }

  return { means, stds };
}

function transformWithBias(features: number[], scaler: Scaler): number[] {
  const scaled = new Array<number>(features.length + 1);
  scaled[0] = 1;
  for (let j = 0; j < features.length; j += 1) {
    scaled[j + 1] = (features[j] - scaler.means[j]) / scaler.stds[j];
  }
  return scaled;
}

function solveLinearSystem(matrix: number[][], rhs: number[]): number[] {
  const n = rhs.length;
  const aug = matrix.map((row, i) => [...row, rhs[i]]);

  for (let col = 0; col < n; col += 1) {
    let pivotRow = col;
    for (let row = col + 1; row < n; row += 1) {
      if (Math.abs(aug[row][col]) > Math.abs(aug[pivotRow][col])) {
        pivotRow = row;
      }
    }

    if (pivotRow !== col) {
      const tmp = aug[col];
      aug[col] = aug[pivotRow];
      aug[pivotRow] = tmp;
    }

    if (Math.abs(aug[col][col]) < 1e-10) {
      aug[col][col] = 1e-10;
    }

    for (let row = col + 1; row < n; row += 1) {
      const factor = aug[row][col] / aug[col][col];
      for (let k = col; k <= n; k += 1) {
        aug[row][k] -= factor * aug[col][k];
      }
    }
  }

  const solution = new Array<number>(n).fill(0);
  for (let row = n - 1; row >= 0; row -= 1) {
    let sum = aug[row][n];
    for (let k = row + 1; k < n; k += 1) {
      sum -= aug[row][k] * solution[k];
    }
    solution[row] = sum / aug[row][row];
  }

  return solution;
}

function fitRidgeModel(
  rawFeatures: number[][],
  targets: number[],
  lambda: number,
): { weights: number[]; scaler: Scaler } {
  const scaler = fitScaler(rawFeatures);
  const design = rawFeatures.map((row) => transformWithBias(row, scaler));
  const cols = design[0].length;

  const xtx = Array.from({ length: cols }, () => new Array<number>(cols).fill(0));
  const xty = new Array<number>(cols).fill(0);

  for (let i = 0; i < design.length; i += 1) {
    const row = design[i];
    const y = targets[i];
    for (let a = 0; a < cols; a += 1) {
      xty[a] += row[a] * y;
      for (let b = 0; b < cols; b += 1) {
        xtx[a][b] += row[a] * row[b];
      }
    }
  }

  for (let j = 1; j < cols; j += 1) {
    xtx[j][j] += lambda;
  }

  const weights = solveLinearSystem(xtx, xty);
  return { weights, scaler };
}

function predictSingle(
  rawFeature: number[],
  model: { weights: number[]; scaler: Scaler },
): number {
  const x = transformWithBias(rawFeature, model.scaler);
  let sum = 0;
  for (let j = 0; j < x.length; j += 1) {
    sum += x[j] * model.weights[j];
  }
  return Math.max(0, Math.min(500, sum));
}

function computeMaeRmse(pairs: Array<{ actual: number; predicted: number }>): {
  mae: number;
  rmse: number;
} {
  let absSum = 0;
  let sqSum = 0;
  for (const p of pairs) {
    const err = p.predicted - p.actual;
    absSum += Math.abs(err);
    sqSum += err * err;
  }
  return {
    mae: Math.round((absSum / pairs.length) * 10) / 10,
    rmse: Math.round(Math.sqrt(sqSum / pairs.length) * 10) / 10,
  };
}

function computeErrorMetrics(backtest: MlBacktestPoint[]): MlModelErrorMetrics {
  const n = backtest.length;
  let absSum = 0;
  let sqSum = 0;
  let apeSum = 0;
  let actualSum = 0;

  for (const pt of backtest) {
    const err = pt.predictedAqi - pt.actualAqi;
    absSum += Math.abs(err);
    sqSum += err * err;
    apeSum += Math.abs(err) / Math.max(10, pt.actualAqi);
    actualSum += pt.actualAqi;
  }

  const meanActual = actualSum / n;
  let ssTot = 0;
  for (const pt of backtest) {
    const diff = pt.actualAqi - meanActual;
    ssTot += diff * diff;
  }

  const mae = Math.round((absSum / n) * 10) / 10;
  const rmse = Math.round(Math.sqrt(sqSum / n) * 10) / 10;
  const mapePercent = Math.round((apeSum / n) * 1000) / 10;
  const rawR2 = ssTot > 1e-6 ? 1 - sqSum / ssTot : 0;
  const r2 = Math.round(Math.max(-1, Math.min(1, rawR2)) * 100) / 100;
  const residualStd = Math.max(6, Math.round(Math.sqrt(sqSum / Math.max(1, n - 1)) * 10) / 10);

  return {
    mae,
    rmse,
    mapePercent,
    r2,
    residualStd,
    evaluatedHours: n,
  };
}

function pctImprovement(baselineErr: number, modelErr: number): number {
  if (baselineErr <= 1e-6) return 0;
  return Math.round(((baselineErr - modelErr) / baselineErr) * 1000) / 10;
}

function confidenceFromHorizon(
  horizonHour: number,
  mapePercent: number,
): { percent: number; level: ConfidenceLevel } {
  const baseFromAccuracy = Math.max(48, Math.min(94, 96 - mapePercent * 0.9));
  const horizonDecay = horizonHour * 0.72;
  const percent = Math.round(Math.max(30, Math.min(95, baseFromAccuracy - horizonDecay)));
  const level: ConfidenceLevel = percent >= 75 ? 'High' : percent >= 55 ? 'Medium' : 'Low';
  return { percent, level };
}

function findBestDaytimeWindow(
  forecast: MlForecastPoint[],
  horizonLabel: 'Next 24h' | 'Next 48h',
  limitHours: number,
): MlPracticeWindowPick | null {
  const slice = forecast.slice(0, limitHours);
  if (slice.length < 2) return null;

  let best: MlPracticeWindowPick | null = null;
  for (let i = 0; i < slice.length - 1; i += 1) {
    const first = slice[i];
    const second = slice[i + 1];
    const startHour = extractLocalHour(first.timestamp);
    if (startHour < 6 || startHour > 18) continue;

    const avgAqi = Math.round((first.predictedAqi + second.predictedAqi) / 2);
    const avgConf = Math.round((first.confidencePercent + second.confidencePercent) / 2);
    const candidate: MlPracticeWindowPick = {
      horizonLabel,
      startTimestamp: first.timestamp,
      endTimestamp: formatIstIso(Date.parse(second.timestamp) + 3600_000),
      averagePredictedAqi: avgAqi,
      category: classifyAqi(avgAqi),
      confidencePercent: avgConf,
      suitable: avgAqi <= 200,
    };

    if (!best || candidate.averagePredictedAqi < best.averagePredictedAqi) {
      best = candidate;
    }
  }

  return best;
}

export function trainAndForecastAqi(input: TrainAndForecastInput): MlForecastResult {
  const cleanHistory = prepareHistoricalSeries(input.historyHourly);
  const observationTypeLabel =
    input.observationTypeLabel ??
    (input.isDemo ? 'Simulated Demo History' : 'Model-Based Historical Archive (Open-Meteo)');

  if (cleanHistory.length < MIN_REQUIRED_HOURS) {
    return {
      status: 'insufficient_data',
      reason: `At least ${MIN_REQUIRED_HOURS} valid hourly observations are required to train and validate the forecasting model (received ${cleanHistory.length}).`,
      groundId: input.groundId,
      groundName: input.groundName,
      stationId: input.stationId,
      stationName: input.stationName,
      isDemo: input.isDemo,
      source: input.source,
      observationTypeLabel,
      trainedAt: input.nowIso,
      horizonHours: input.horizonHours,
      model: {
        name: 'Ridge Autoregressive Diurnal Model (AR-24 + Weather)',
        algorithm: 'L2-Regularized OLS evaluated against Persistence & 24h Seasonal Naive baselines',
        usesWeatherFeatures: false,
        trainedSamples: 0,
        validationSamples: 0,
        regularizationLambda: RIDGE_LAMBDA,
        topFeatures: [],
      },
      metrics: null,
      baselines: [],
      backtest: [],
      forecast: [],
      bestWindows: [],
    };
  }

  const useWeather = hasSufficientWeatherCoverage(cleanHistory);
  const featureNames = useWeather
    ? [...BASE_FEATURE_NAMES, ...WEATHER_FEATURE_NAMES]
    : [...BASE_FEATURE_NAMES];

  const aqiSeries = cleanHistory.map((p) => p.aqi);
  const allFeatures: number[][] = [];
  const allTargets: number[] = [];
  const samplePoints: CleanPoint[] = [];
  const sampleIndices: number[] = [];

  for (let i = MAX_LAG; i < cleanHistory.length; i += 1) {
    const pt = cleanHistory[i];
    const prev = cleanHistory[i - 1];
    const weatherCtx = useWeather
      ? {
          pm25Lag1: prev.pm25 ?? Math.round(prev.aqi * 0.56),
          temperatureC: pt.temperatureC ?? prev.temperatureC ?? 18,
          humidityPercent: pt.humidityPercent ?? prev.humidityPercent ?? 60,
          windSpeedKmh: pt.windSpeedKmh ?? prev.windSpeedKmh ?? 5,
        }
      : undefined;

    allFeatures.push(buildFeatureVector(aqiSeries, i, pt.hour, weatherCtx));
    allTargets.push(pt.aqi);
    samplePoints.push(pt);
    sampleIndices.push(i);
  }

  const totalSamples = allFeatures.length;
  const valSize = Math.min(48, Math.max(12, Math.floor(totalSamples * 0.25)));
  const trainEnd = totalSamples - valSize;

  const trainX = allFeatures.slice(0, trainEnd);
  const trainY = allTargets.slice(0, trainEnd);
  const valX = allFeatures.slice(trainEnd);
  const valY = allTargets.slice(trainEnd);
  const valPoints = samplePoints.slice(trainEnd);
  const valIndices = sampleIndices.slice(trainEnd);

  const validationModel = fitRidgeModel(trainX, trainY, RIDGE_LAMBDA);
  const persistencePairs: Array<{ actual: number; predicted: number }> = [];
  const seasonal24Pairs: Array<{ actual: number; predicted: number }> = [];

  const backtest: MlBacktestPoint[] = valX.map((features, i) => {
    const predicted = Math.round(predictSingle(features, validationModel));
    const actual = Math.round(valY[i]);
    const histIdx = valIndices[i];
    const persistencePred = Math.round(aqiSeries[histIdx - 1]);
    const seasonal24Pred = Math.round(aqiSeries[histIdx - 24]);

    persistencePairs.push({ actual, predicted: persistencePred });
    seasonal24Pairs.push({ actual, predicted: seasonal24Pred });

    return {
      timestamp: valPoints[i].timestamp,
      actualAqi: actual,
      predictedAqi: predicted,
      baselinePersistenceAqi: persistencePred,
      error: predicted - actual,
    };
  });

  const metrics = computeErrorMetrics(backtest);
  const persErr = computeMaeRmse(persistencePairs);
  const seasErr = computeMaeRmse(seasonal24Pairs);

  const baselines: MlBaselineComparison[] = [
    {
      baselineName: 'Persistence Baseline (t-1h)',
      mae: persErr.mae,
      rmse: persErr.rmse,
      maeImprovementPercent: pctImprovement(persErr.mae, metrics.mae),
      rmseImprovementPercent: pctImprovement(persErr.rmse, metrics.rmse),
    },
    {
      baselineName: 'Seasonal Naive Baseline (t-24h)',
      mae: seasErr.mae,
      rmse: seasErr.rmse,
      maeImprovementPercent: pctImprovement(seasErr.mae, metrics.mae),
      rmseImprovementPercent: pctImprovement(seasErr.rmse, metrics.rmse),
    },
  ];

  // Refit on all historical observations for the forward 24-48h projection.
  const fullModel = fitRidgeModel(allFeatures, allTargets, RIDGE_LAMBDA);

  const topFeatures: MlFeatureWeight[] = featureNames
    .map((feature, idx) => ({
      feature,
      weight: Math.round(fullModel.weights[idx + 1] * 100) / 100,
    }))
    .sort((a, b) => Math.abs(b.weight) - Math.abs(a.weight))
    .slice(0, 6);

  const upstreamByEpoch = new Map<number, HourlyAirQualityPoint>();
  for (const pt of input.upstreamForecastHourly) {
    const ms = Date.parse(pt.timestamp);
    if (!Number.isNaN(ms)) {
      upstreamByEpoch.set(ms, pt);
    }
  }

  const rollingValues = [...aqiSeries];
  const lastClean = cleanHistory[cleanHistory.length - 1];
  const lastMs = lastClean.ms;
  const forecast: MlForecastPoint[] = [];

  for (let step = 1; step <= input.horizonHours; step += 1) {
    const nextMs = lastMs + step * 3600_000;
    const nextIso = formatIstIso(nextMs);
    const nextHour = extractLocalHour(nextIso);
    const upstreamPt = upstreamByEpoch.get(nextMs);

    const weatherCtx = useWeather
      ? {
          pm25Lag1:
            upstreamPt?.pm25 ??
            lastClean.pm25 ??
            Math.round(rollingValues[rollingValues.length - 1] * 0.56),
          temperatureC: upstreamPt?.temperatureC ?? lastClean.temperatureC ?? 18,
          humidityPercent: upstreamPt?.humidityPercent ?? lastClean.humidityPercent ?? 60,
          windSpeedKmh: upstreamPt?.windSpeedKmh ?? lastClean.windSpeedKmh ?? 5,
        }
      : undefined;

    const features = buildFeatureVector(rollingValues, rollingValues.length, nextHour, weatherCtx);
    const predictedFloat = predictSingle(features, fullModel);
    const predictedAqi = Math.round(predictedFloat);
    rollingValues.push(predictedFloat);

    const halfWidth = Math.round(1.645 * metrics.residualStd * Math.sqrt(1 + 0.055 * step));
    const lowerBound = Math.max(0, predictedAqi - halfWidth);
    const upperBound = Math.min(500, predictedAqi + halfWidth);
    const conf = confidenceFromHorizon(step, metrics.mapePercent);

    forecast.push({
      timestamp: nextIso,
      horizonHour: step,
      predictedAqi,
      lowerBound,
      upperBound,
      category: classifyAqi(predictedAqi),
      confidencePercent: conf.percent,
      confidenceLevel: conf.level,
      upstreamForecastAqi:
        typeof upstreamPt?.aqi === 'number' && Number.isFinite(upstreamPt.aqi)
          ? Math.round(upstreamPt.aqi)
          : null,
    });
  }

  const bestWindows: MlPracticeWindowPick[] = [];
  const best24 = findBestDaytimeWindow(forecast, 'Next 24h', 24);
  if (best24) bestWindows.push(best24);
  if (input.horizonHours === 48) {
    const best48 = findBestDaytimeWindow(forecast, 'Next 48h', 48);
    if (best48) bestWindows.push(best48);
  }

  return {
    status: 'ready',
    groundId: input.groundId,
    groundName: input.groundName,
    stationId: input.stationId,
    stationName: input.stationName,
    isDemo: input.isDemo,
    source: input.source,
    observationTypeLabel,
    trainedAt: input.nowIso,
    horizonHours: input.horizonHours,
    model: {
      name: useWeather
        ? 'Ridge AR-24 + Weather & Diurnal Fourier'
        : 'Ridge Autoregressive Diurnal Model (AR-24 + Fourier)',
      algorithm: useWeather
        ? 'L2-Regularized OLS with 1h-24h AQI lags, PM2.5, temp, humidity, wind, and diurnal sin/cos'
        : 'L2-Regularized OLS with 1h-24h AQI lags, 6h rolling mean, 3h momentum, and diurnal sin/cos',
      usesWeatherFeatures: useWeather,
      trainedSamples: trainX.length,
      validationSamples: valX.length,
      regularizationLambda: RIDGE_LAMBDA,
      topFeatures,
    },
    metrics,
    baselines,
    backtest,
    forecast,
    bestWindows,
  };
}
