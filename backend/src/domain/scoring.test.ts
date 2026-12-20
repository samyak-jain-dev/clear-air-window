import { describe, expect, it } from 'vitest';
import {
  calculateCpcbNaqi,
  calculateCpcbNaqiDetailed,
  calculateDistanceKm,
  classifyAqi,
  classifyAqiByStandard,
  classifyFreshness,
  classifyProximity,
  classifyUsAqi,
  computeConfidence,
  evaluateGroundsAndWindows,
} from './scoring.js';
import type {
  CricketGround,
  HourlyAirQualityPoint,
  MonitoringStation,
  StationReadingBundle,
} from '../types.js';

function makeHourlySeries(baseDate: string, aqiByHour: Record<number, number>): HourlyAirQualityPoint[] {
  const points: HourlyAirQualityPoint[] = [];
  for (let hour = 6; hour <= 19; hour += 1) {
    const aqi = aqiByHour[hour] ?? 140;
    const hh = String(hour).padStart(2, '0');
    points.push({
      timestamp: `${baseDate}T${hh}:00:00+05:30`,
      aqi,
      pm25: Math.round(aqi * 0.55),
      pm10: Math.round(aqi * 0.9),
    });
  }
  return points;
}

describe('domain air-quality helpers', () => {
  it('calculates real Haversine distance in kilometers between coordinates', () => {
    const northOval = { lat: 28.6889, lon: 77.2116 };
    const duNorthStation = { lat: 28.6814, lon: 77.2208 };
    const distantStation = { lat: 28.6469, lon: 77.3164 };

    const nearKm = calculateDistanceKm(northOval, duNorthStation);
    const farKm = calculateDistanceKm(northOval, distantStation);

    expect(nearKm).toBeGreaterThan(0.8);
    expect(nearKm).toBeLessThan(1.6);
    expect(farKm).toBeGreaterThan(10);
    expect(farKm).toBeLessThan(13);
  });

  it('classifies all six official Indian CPCB NAQI categories accurately', () => {
    expect(classifyAqi(32)).toBe('Good');
    expect(classifyAqi(50)).toBe('Good');
    expect(classifyAqi(78)).toBe('Satisfactory');
    expect(classifyAqi(100)).toBe('Satisfactory');
    expect(classifyAqi(145)).toBe('Moderate');
    expect(classifyAqi(200)).toBe('Moderate');
    expect(classifyAqi(245)).toBe('Poor');
    expect(classifyAqi(300)).toBe('Poor');
    expect(classifyAqi(362)).toBe('Very Poor');
    expect(classifyAqi(400)).toBe('Very Poor');
    expect(classifyAqi(435)).toBe('Severe');
  });

  it('calculates official Indian CPCB NAQI from PM2.5 and PM10 sub-indices', () => {
    expect(calculateCpcbNaqi(30, 50)).toBe(50);
    expect(calculateCpcbNaqi(60, 100)).toBe(100);
    expect(calculateCpcbNaqi(90, 200)).toBe(200);
    expect(calculateCpcbNaqi(120, 250)).toBe(300);
    expect(calculateCpcbNaqi(250, 350)).toBe(400);
    expect(calculateCpcbNaqi(300, 400)).toBeGreaterThan(400);
    // Uses the higher sub-index when PM10 dominates over PM2.5.
    expect(calculateCpcbNaqi(30, 350)).toBe(300);
    // Handles single missing pollutant and both missing cleanly.
    expect(calculateCpcbNaqi(60, null)).toBe(100);
    expect(calculateCpcbNaqi(null, 250)).toBe(200);
    expect(calculateCpcbNaqi(null, null)).toBeNull();
  });

  it('distinguishes official 24h/8h CPCB NAQI from hourly estimates and US AQI fallback', () => {
    const official = calculateCpcbNaqiDetailed(
      { pm25: 90, pm10: 180, no2: 45, so2: 15, o3: 110, coMg: 1.5 },
      { isRollingWindowAverage: true },
    );
    expect(official.standard).toBe('CPCB_NAQI');
    expect(official.aqi).toBe(200);
    expect(official.dominantPollutant).toBe('PM2.5');
    expect(official.pollutantCount).toBe(6);

    const hourlyOnly = calculateCpcbNaqiDetailed(
      { pm25: 90, pm10: 180 },
      { isRollingWindowAverage: false },
    );
    expect(hourlyOnly.standard).toBe('CPCB_ESTIMATE');

    const fallback = calculateCpcbNaqiDetailed({}, { fallbackUsAqi: 142 });
    expect(fallback.standard).toBe('US_AQI_FALLBACK');
    expect(fallback.aqi).toBe(142);

    // Supports O3 (8h) and CO (8h mg/m3) dominating when particulates are low.
    const ozoneDominated = calculateCpcbNaqiDetailed(
      { pm25: 20, pm10: 35, o3: 208, coMg: 0.8 },
      { isRollingWindowAverage: true },
    );
    expect(ozoneDominated.dominantPollutant).toBe('O3');
    expect(ozoneDominated.aqi).toBe(300);
  });

  it('classifies US AQI (WAQI) readings using official US EPA categories instead of CPCB categories', () => {
    expect(classifyUsAqi(42)).toBe('Good');
    expect(classifyUsAqi(88)).toBe('Moderate');
    expect(classifyUsAqi(135)).toBe('Unhealthy for Sensitive Groups');
    expect(classifyUsAqi(168)).toBe('Unhealthy');
    expect(classifyUsAqi(240)).toBe('Very Unhealthy');
    expect(classifyUsAqi(325)).toBe('Hazardous');

    expect(classifyAqiByStandard(168, 'US_AQI_FALLBACK')).toBe('Unhealthy');
    expect(classifyAqiByStandard(168, 'CPCB_NAQI')).toBe('Moderate');
  });

  it('classifies proximity into nearby, moderate, and distant bands', () => {
    expect(classifyProximity(1.2)).toBe('nearby');
    expect(classifyProximity(3.0)).toBe('nearby');
    expect(classifyProximity(4.5)).toBe('moderate');
    expect(classifyProximity(7.0)).toBe('moderate');
    expect(classifyProximity(8.4)).toBe('distant');
  });

  it('evaluates reading freshness and flags readings older than 180 minutes as outdated', () => {
    const now = '2026-12-20T09:00:00+05:30';

    const fresh = classifyFreshness('2026-12-20T08:35:00+05:30', now);
    expect(fresh.status).toBe('fresh');
    expect(fresh.ageMinutes).toBe(25);
    expect(fresh.warning).toBeNull();

    const aging = classifyFreshness('2026-12-20T07:00:00+05:30', now);
    expect(aging.status).toBe('aging');
    expect(aging.ageMinutes).toBe(120);
    expect(aging.warning).toContain('hours');

    const outdated = classifyFreshness('2026-12-20T04:00:00+05:30', now);
    expect(outdated.status).toBe('outdated');
    expect(outdated.ageMinutes).toBe(300);
    expect(outdated.warning).toContain('outdated');

    const missing = classifyFreshness(null, now);
    expect(missing.status).toBe('missing');
    expect(missing.ageMinutes).toBeNull();
    expect(missing.warning).toBeTruthy();
  });

  it('computes confidence from proximity and freshness', () => {
    expect(computeConfidence('nearby', 'fresh')).toBe('High');
    expect(computeConfidence('moderate', 'fresh')).toBe('Medium');
    expect(computeConfidence('nearby', 'aging')).toBe('Medium');
    expect(computeConfidence('distant', 'fresh')).toBe('Low');
    expect(computeConfidence('nearby', 'outdated')).toBe('Low');
    expect(computeConfidence('nearby', 'missing')).toBe('Low');
  });
});

describe('evaluateGroundsAndWindows decision rules', () => {
  const grounds: CricketGround[] = [
    {
      groundId: 'ground-stale-low',
      name: 'North Campus Cricket Oval',
      campusZone: 'North Campus',
      pitchType: 'Turf',
      coordinates: { lat: 28.6889, lon: 77.2116 },
      primaryStationId: 'station-stale',
    },
    {
      groundId: 'ground-fresh-near',
      name: 'Hauz Khas South Turf',
      campusZone: 'South Campus',
      pitchType: 'Turf',
      coordinates: { lat: 28.545, lon: 77.1926 },
      primaryStationId: 'station-fresh',
    },
    {
      groundId: 'ground-distant',
      name: 'East Yamuna Practice Ground',
      campusZone: 'East Campus',
      pitchType: 'Matting',
      coordinates: { lat: 28.6512, lon: 77.315 },
      primaryStationId: 'station-distant',
    },
  ];

  const stations: MonitoringStation[] = [
    {
      stationId: 'station-stale',
      name: 'Civil Lines Station',
      provider: 'Demo Network',
      coordinates: { lat: 28.6814, lon: 77.2208 },
    },
    {
      stationId: 'station-fresh',
      name: 'IIT Gate Air Monitor',
      provider: 'Demo Network',
      coordinates: { lat: 28.552, lon: 77.196 },
    },
    {
      stationId: 'station-distant',
      name: 'Far Ghaziabad Border Station',
      provider: 'Demo Network',
      coordinates: { lat: 28.675, lon: 77.415 },
    },
  ];

  it('never treats an outdated low AQI reading as safer than a fresh nearby reading', () => {
    const now = '2026-12-20T09:00:00+05:30';
    const readings: Record<string, StationReadingBundle> = {
      'station-stale': {
        stationId: 'station-stale',
        current: {
          stationId: 'station-stale',
          reportedAt: '2026-12-20T03:30:00+05:30',
          aqi: 65,
          pm25: 28,
          pm10: 54,
          source: 'Demo Scenario',
          isDemo: true,
        },
        hourly: makeHourlySeries('2026-12-20', { 14: 68, 15: 70 }),
      },
      'station-fresh': {
        stationId: 'station-fresh',
        current: {
          stationId: 'station-fresh',
          reportedAt: '2026-12-20T08:45:00+05:30',
          aqi: 118,
          pm25: 58,
          pm10: 102,
          source: 'Demo Scenario',
          isDemo: true,
        },
        hourly: makeHourlySeries('2026-12-20', {
          6: 185,
          7: 176,
          8: 162,
          9: 138,
          10: 126,
          14: 96,
          15: 94,
          16: 112,
          17: 135,
          18: 158,
        }),
      },
      'station-distant': {
        stationId: 'station-distant',
        current: {
          stationId: 'station-distant',
          reportedAt: '2026-12-20T08:50:00+05:30',
          aqi: 95,
          pm25: 44,
          pm10: 81,
          source: 'Demo Scenario',
          isDemo: true,
        },
        hourly: makeHourlySeries('2026-12-20', {
          14: 92,
          15: 94,
        }),
      },
    };

    const result = evaluateGroundsAndWindows(grounds, stations, readings, now);
    const staleEval = result.grounds.find((g) => g.ground.groundId === 'ground-stale-low');
    const distantEval = result.grounds.find((g) => g.ground.groundId === 'ground-distant');

    expect(staleEval?.freshness.status).toBe('outdated');
    expect(staleEval?.confidence).toBe('Low');
    expect(distantEval?.proximity).toBe('distant');
    expect(distantEval?.confidence).toBe('Low');

    expect(result.recommendation.unsuitable).toBe(false);
    expect(result.recommendation.recommendedGroundId).toBe('ground-fresh-near');
    expect(result.recommendation.recommendedSlotId).toBe('afternoon');
    expect(result.recommendation.confidence).toBe('High');
    expect(result.recommendation.safetyWarnings.some((w) => w.toLowerCase().includes('outdated'))).toBe(true);
  });

  it('prefers a nearby fresh station over a distant station with slightly lower AQI', () => {
    const now = '2026-12-20T09:00:00+05:30';
    const twoGrounds = [grounds[1], grounds[2]];
    const twoStations = [stations[1], stations[2]];
    const readings: Record<string, StationReadingBundle> = {
      'station-fresh': {
        stationId: 'station-fresh',
        current: {
          stationId: 'station-fresh',
          reportedAt: '2026-12-20T08:50:00+05:30',
          aqi: 108,
          pm25: 50,
          pm10: 88,
          source: 'Live API',
          isDemo: false,
        },
        hourly: makeHourlySeries('2026-12-20', { 14: 108, 15: 108 }),
      },
      'station-distant': {
        stationId: 'station-distant',
        current: {
          stationId: 'station-distant',
          reportedAt: '2026-12-20T08:50:00+05:30',
          aqi: 95,
          pm25: 42,
          pm10: 76,
          source: 'Live API',
          isDemo: false,
        },
        hourly: makeHourlySeries('2026-12-20', { 14: 95, 15: 95 }),
      },
    };

    const result = evaluateGroundsAndWindows(twoGrounds, twoStations, readings, now);
    expect(result.recommendation.recommendedGroundId).toBe('ground-fresh-near');
  });

  it('handles missing station readings and null pollutants gracefully', () => {
    const now = '2026-12-20T09:00:00+05:30';
    const readings: Record<string, StationReadingBundle> = {
      'station-stale': {
        stationId: 'station-stale',
        current: null,
        hourly: [],
      },
      'station-fresh': {
        stationId: 'station-fresh',
        current: {
          stationId: 'station-fresh',
          reportedAt: '2026-12-20T08:45:00+05:30',
          aqi: 92,
          pm25: 38,
          pm10: null,
          source: 'Live API',
          isDemo: false,
        },
        hourly: makeHourlySeries('2026-12-20', { 14: 88, 15: 90 }),
      },
      'station-distant': {
        stationId: 'station-distant',
        current: null,
        hourly: [],
      },
    };

    const result = evaluateGroundsAndWindows(grounds, stations, readings, now);
    const missingGround = result.grounds.find((g) => g.ground.groundId === 'ground-stale-low');

    expect(missingGround?.current.category).toBe('Unavailable');
    expect(missingGround?.freshness.status).toBe('missing');
    expect(missingGround?.warnings.length).toBeGreaterThan(0);
    expect(result.recommendation.recommendedGroundId).toBe('ground-fresh-near');
  });

  it('marks practice unsuitable when all windows exceed AQI 200 during severe smog', () => {
    const now = '2026-12-20T09:00:00+05:30';
    const severeSeries = makeHourlySeries('2026-12-20', {
      6: 365,
      7: 350,
      8: 335,
      9: 310,
      10: 295,
      14: 268,
      15: 274,
      16: 290,
      17: 325,
      18: 355,
    });

    const readings: Record<string, StationReadingBundle> = {
      'station-stale': {
        stationId: 'station-stale',
        current: {
          stationId: 'station-stale',
          reportedAt: '2026-12-20T08:40:00+05:30',
          aqi: 340,
          pm25: 210,
          pm10: 330,
          source: 'Demo Severe',
          isDemo: true,
        },
        hourly: severeSeries,
      },
      'station-fresh': {
        stationId: 'station-fresh',
        current: {
          stationId: 'station-fresh',
          reportedAt: '2026-12-20T08:45:00+05:30',
          aqi: 290,
          pm25: 178,
          pm10: 280,
          source: 'Demo Severe',
          isDemo: true,
        },
        hourly: severeSeries,
      },
      'station-distant': {
        stationId: 'station-distant',
        current: {
          stationId: 'station-distant',
          reportedAt: '2026-12-20T08:50:00+05:30',
          aqi: 380,
          pm25: 240,
          pm10: 390,
          source: 'Demo Severe',
          isDemo: true,
        },
        hourly: severeSeries,
      },
    };

    const result = evaluateGroundsAndWindows(grounds, stations, readings, now);

    expect(result.recommendation.unsuitable).toBe(true);
    expect(result.recommendation.safetyWarnings.some((w) => w.toLowerCase().includes('indoor'))).toBe(true);
  });

  it('classifies WAQI US_AQI_FALLBACK readings using US EPA categories and 150 unsuitability limit', () => {
    const now = '2026-12-20T09:00:00+05:30';
    const singleGround = [grounds[1]];
    const singleStation = [stations[1]];
    const readings: Record<string, StationReadingBundle> = {
      'station-fresh': {
        stationId: 'station-fresh',
        current: {
          stationId: 'station-fresh',
          reportedAt: '2026-12-20T08:50:00+05:30',
          aqi: 168,
          aqiStandard: 'US_AQI_FALLBACK',
          aqiStandardLabel: 'US AQI (WAQI physical feed)',
          observationType: 'physical_station',
          observationTypeLabel: 'Physical Monitoring Station (WAQI)',
          pm25: null,
          pm10: null,
          source: 'WAQI Physical Station',
          isDemo: false,
        },
        hourly: makeHourlySeries('2026-12-20', {
          6: 178,
          7: 174,
          8: 172,
          9: 170,
          10: 168,
          14: 168,
          15: 168,
          16: 170,
          17: 172,
          18: 176,
        }),
      },
    };

    const result = evaluateGroundsAndWindows(singleGround, singleStation, readings, now);
    expect(result.grounds[0].current.category).toBe('Unhealthy');
    expect(result.recommendation.unsuitable).toBe(true);
    expect(result.recommendation.category).toBe('Unhealthy');
    expect(result.recommendation.rationale.some((r) => r.includes('US AQI 150'))).toBe(true);
    expect(result.recommendation.rationale.some((r) => r.includes('CPCB NAQI'))).toBe(false);
  });
});
