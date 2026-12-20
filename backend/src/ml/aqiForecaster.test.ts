import { describe, expect, it } from 'vitest';
import type { HourlyAirQualityPoint } from '../types.js';
import { trainAndForecastAqi } from './aqiForecaster.js';

function generateSyntheticDiurnalHistory(
  hours: number,
  endIso: string,
): HourlyAirQualityPoint[] {
  const endMs = Date.parse(endIso);
  const points: HourlyAirQualityPoint[] = [];

  for (let i = hours - 1; i >= 0; i -= 1) {
    const tsMs = endMs - i * 3600_000;
    const istDate = new Date(tsMs + 5.5 * 3600_000);
    const hour = istDate.getUTCHours();
    // Realistic Delhi winter diurnal curve: higher early morning/late night, lower mid-afternoon.
    const diurnal = 38 * Math.cos(((hour - 6) / 24) * 2 * Math.PI);
    const slowDrift = Math.sin(i / 28) * 14;
    const deterministicRipple = ((i * 7) % 9) - 4;
    const aqi = Math.max(25, Math.round(150 + diurnal + slowDrift + deterministicRipple));

    const iso = `${istDate.toISOString().slice(0, 13)}:00:00+05:30`;
    points.push({
      timestamp: iso,
      aqi,
      pm25: Math.round(aqi * 0.56),
      pm10: Math.round(aqi * 0.9),
      temperatureC: Math.round(16 + 5 * Math.sin(((hour - 8) / 24) * 2 * Math.PI)),
      humidityPercent: Math.round(65 - 15 * Math.sin(((hour - 8) / 24) * 2 * Math.PI)),
      windSpeedKmh: Math.max(2, Math.round(8 - aqi * 0.02)),
      isForecast: false,
    });
  }

  return points;
}

describe('ML AQI Forecaster (Ridge AR-24 + Diurnal Fourier)', () => {
  const NOW = '2026-12-20T22:00:00+05:30';

  it('trains on 144h historical AQI data, computes real validation metrics, and predicts 48h ahead', () => {
    const history = generateSyntheticDiurnalHistory(144, NOW);

    const result = trainAndForecastAqi({
      groundId: 'north-oval',
      groundName: 'North Campus Cricket Oval',
      stationId: 'station-du-north',
      stationName: 'Civil Lines / DU North Monitor',
      isDemo: false,
      source: 'Open-Meteo Air Quality API (Live)',
      historyHourly: history,
      upstreamForecastHourly: [],
      horizonHours: 48,
      nowIso: NOW,
    });

    expect(result.status).toBe('ready');
    expect(result.forecast).toHaveLength(48);
    expect(result.backtest.length).toBeGreaterThanOrEqual(20);
    expect(result.metrics).not.toBeNull();
    expect(result.metrics!.mae).toBeGreaterThanOrEqual(0);
    expect(result.metrics!.mae).toBeLessThan(25);
    expect(result.metrics!.rmse).toBeGreaterThanOrEqual(result.metrics!.mae);
    expect(result.metrics!.mapePercent).toBeGreaterThanOrEqual(0);
    expect(result.metrics!.r2).toBeGreaterThan(0.5);
    expect(result.model.usesWeatherFeatures).toBe(true);
    expect(result.baselines).toHaveLength(2);
    expect(result.baselines[0].baselineName).toContain('Persistence');
    expect(result.baselines[1].baselineName).toContain('Seasonal Naive');
    expect(result.model.trainedSamples).toBeGreaterThan(60);
    expect(result.model.topFeatures.length).toBeGreaterThan(0);
  });

  it('widens prediction intervals and reduces confidence smoothly across 1h to 48h horizon', () => {
    const history = generateSyntheticDiurnalHistory(144, NOW);

    const result = trainAndForecastAqi({
      groundId: 'north-oval',
      groundName: 'North Campus Cricket Oval',
      stationId: 'station-du-north',
      stationName: 'Civil Lines / DU North Monitor',
      isDemo: false,
      source: 'Open-Meteo Air Quality API (Live)',
      historyHourly: history,
      upstreamForecastHourly: [],
      horizonHours: 48,
      nowIso: NOW,
    });

    const first = result.forecast[0];
    const last = result.forecast[47];

    expect(first.horizonHour).toBe(1);
    expect(last.horizonHour).toBe(48);
    expect(first.upperBound).toBeGreaterThanOrEqual(first.predictedAqi);
    expect(first.lowerBound).toBeLessThanOrEqual(first.predictedAqi);
    expect(first.lowerBound).toBeGreaterThanOrEqual(0);
    expect(last.upperBound - last.lowerBound).toBeGreaterThan(first.upperBound - first.lowerBound);
    expect(last.confidencePercent).toBeLessThan(first.confidencePercent);
    expect(result.bestWindows.length).toBeGreaterThanOrEqual(1);
  });

  it('returns insufficient_data without inventing metrics when fewer than 36 valid historical hours exist', () => {
    const shortHistory = generateSyntheticDiurnalHistory(20, NOW);

    const result = trainAndForecastAqi({
      groundId: 'north-oval',
      groundName: 'North Campus Cricket Oval',
      stationId: 'station-du-north',
      stationName: 'Civil Lines / DU North Monitor',
      isDemo: false,
      source: 'Open-Meteo Air Quality API (Live)',
      historyHourly: shortHistory,
      upstreamForecastHourly: [],
      horizonHours: 24,
      nowIso: NOW,
    });

    expect(result.status).toBe('insufficient_data');
    expect(result.metrics).toBeNull();
    expect(result.forecast).toHaveLength(0);
    expect(result.backtest).toHaveLength(0);
    expect(result.reason).toContain('36');
  });

  it('handles null gaps inside historical data cleanly without producing NaN predictions', () => {
    const history = generateSyntheticDiurnalHistory(120, NOW);
    history[35].aqi = null;
    history[70].aqi = null;

    const result = trainAndForecastAqi({
      groundId: 'hauz-khas-turf',
      groundName: 'Hauz Khas South Turf',
      stationId: 'station-rk-puram',
      stationName: 'R.K. Puram Sector Air Station',
      isDemo: true,
      source: 'Demo History',
      historyHourly: history,
      upstreamForecastHourly: [],
      horizonHours: 24,
      nowIso: NOW,
    });

    expect(result.status).toBe('ready');
    expect(result.forecast).toHaveLength(24);
    expect(result.forecast.every((p) => Number.isFinite(p.predictedAqi))).toBe(true);
    expect(Number.isFinite(result.metrics!.rmse)).toBe(true);
  });
});
