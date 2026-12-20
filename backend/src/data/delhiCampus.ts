import type {
  CricketGround,
  HourlyAirQualityPoint,
  MonitoringStation,
  StationReadingBundle,
} from '../types.js';

export const DELHI_GROUNDS: CricketGround[] = [
  {
    groundId: 'north-oval',
    name: 'North Campus Cricket Oval',
    campusZone: 'University Enclave, North Delhi',
    pitchType: 'Turf wicket (4 practice strips)',
    coordinates: { lat: 28.6889, lon: 77.2116 },
    primaryStationId: 'station-du-north',
  },
  {
    groundId: 'hauz-khas-turf',
    name: 'Hauz Khas South Turf',
    campusZone: 'South Campus Sports Complex',
    pitchType: 'Turf + 2 astro-matting nets',
    coordinates: { lat: 28.545, lon: 77.1926 },
    primaryStationId: 'station-rk-puram',
  },
  {
    groundId: 'yamuna-east-ground',
    name: 'East Yamuna Practice Ground',
    campusZone: 'Mayur Vihar / East Corridor',
    pitchType: 'Matting wicket + open outfield',
    coordinates: { lat: 28.6512, lon: 77.315 },
    primaryStationId: 'station-east-corridor',
  },
];

export const DELHI_STATIONS: MonitoringStation[] = [
  {
    stationId: 'station-du-north',
    name: 'Civil Lines / DU North Grid Point',
    provider: 'Open-Meteo Atmospheric Model',
    coordinates: { lat: 28.6814, lon: 77.2208 },
    isPhysicalStation: false,
  },
  {
    stationId: 'station-rk-puram',
    name: 'R.K. Puram Sector Grid Point',
    provider: 'Open-Meteo Atmospheric Model',
    coordinates: { lat: 28.5633, lon: 77.1605 },
    isPhysicalStation: false,
  },
  {
    stationId: 'station-east-corridor',
    name: 'Ghaziabad East Corridor Grid Point',
    provider: 'Open-Meteo Atmospheric Model',
    coordinates: { lat: 28.6895, lon: 77.402 },
    isPhysicalStation: false,
  },
];

// Additional real Delhi NCR reference coordinates used for spatial AQI heatmap context.
export const DELHI_NCR_REFERENCE_POINTS: Array<{
  pointId: string;
  name: string;
  area: string;
  coordinates: { lat: number; lon: number };
}> = [
  { pointId: 'ncr-cp', name: 'Connaught Place', area: 'Central Delhi', coordinates: { lat: 28.6315, lon: 77.2167 } },
  { pointId: 'ncr-dwarka', name: 'Dwarka Sector 8', area: 'Southwest Delhi', coordinates: { lat: 28.5706, lon: 77.0715 } },
  { pointId: 'ncr-rohini', name: 'Rohini Sector 16', area: 'Northwest Delhi', coordinates: { lat: 28.7325, lon: 77.1199 } },
  { pointId: 'ncr-okhla', name: 'Okhla Phase II', area: 'Southeast Delhi', coordinates: { lat: 28.5308, lon: 77.2713 } },
  { pointId: 'ncr-noida', name: 'Noida Sector 62', area: 'Noida NCR', coordinates: { lat: 28.6279, lon: 77.3649 } },
  { pointId: 'ncr-gurugram', name: 'Gurugram Cyber City', area: 'Gurugram NCR', coordinates: { lat: 28.495, lon: 77.0895 } },
];

function getIstDatePrefix(nowIso: string): string {
  const date = new Date(nowIso);
  const istMs = date.getTime() + 5.5 * 60 * 60 * 1000;
  return new Date(istMs).toISOString().slice(0, 10);
}

function buildHourlyCurve(datePrefix: string, values: Record<number, number>): HourlyAirQualityPoint[] {
  const points: HourlyAirQualityPoint[] = [];
  for (let hour = 6; hour <= 19; hour += 1) {
    const aqi = values[hour] ?? 150;
    const hh = String(hour).padStart(2, '0');
    points.push({
      timestamp: `${datePrefix}T${hh}:00:00+05:30`,
      aqi,
      pm25: Math.round(aqi * 0.56),
      pm10: Math.round(aqi * 0.92),
    });
  }
  return points;
}

function shiftMinutesIso(nowIso: string, minutesAgo: number): string {
  return new Date(Date.parse(nowIso) - minutesAgo * 60_000).toISOString();
}

function buildDemoHistoricalSeries(
  nowIso: string,
  baseAqi: number,
  amplitude: number,
  phaseSeed: number,
): HourlyAirQualityPoint[] {
  const endMs = Date.parse(nowIso);
  const points: HourlyAirQualityPoint[] = [];
  for (let hoursAgo = 336; hoursAgo >= 0; hoursAgo -= 1) {
    const tsMs = endMs - hoursAgo * 3600_000;
    const istDate = new Date(tsMs + 5.5 * 3600_000);
    const hour = istDate.getUTCHours();
    const diurnal = amplitude * Math.cos(((hour - 6) / 24) * 2 * Math.PI);
    const weatherWave = Math.sin((hoursAgo + phaseSeed) / 26) * 18;
    const ripple = (((hoursAgo + phaseSeed) * 5) % 11) - 5;
    const aqi = Math.max(30, Math.min(460, Math.round(baseAqi + diurnal + weatherWave + ripple)));
    const temperatureC = Math.round(15 + 6 * Math.sin(((hour - 8) / 24) * 2 * Math.PI));
    const humidityPercent = Math.round(68 - 18 * Math.sin(((hour - 8) / 24) * 2 * Math.PI));
    const windSpeedKmh = Math.max(2, Math.round(7 - 0.015 * aqi + 3 * Math.sin(((hour - 10) / 24) * 2 * Math.PI)));
    const iso = `${istDate.toISOString().slice(0, 13)}:00:00+05:30`;
    points.push({
      timestamp: iso,
      aqi,
      pm25: Math.round(aqi * 0.56),
      pm10: Math.round(aqi * 0.92),
      temperatureC,
      humidityPercent,
      windSpeedKmh,
      isForecast: false,
    });
  }
  return points;
}

// Clearly labelled demo scenario showing why a stale low reading or distant station must not override fresh local data.
export function buildDemoStaleScenario(nowIso: string): Record<string, StationReadingBundle> {
  const day = getIstDatePrefix(nowIso);
  const source = 'DEMO DATA (Stale vs Fresh Scenario)';

  return {
    'station-du-north': {
      stationId: 'station-du-north',
      current: {
        stationId: 'station-du-north',
        reportedAt: shiftMinutesIso(nowIso, 315),
        aqi: 68,
        pm25: 29,
        pm10: 56,
        source,
        isDemo: true,
      },
      historyHourly: buildDemoHistoricalSeries(shiftMinutesIso(nowIso, 315), 92, 24, 3),
      hourly: buildHourlyCurve(day, {
        6: 82,
        7: 78,
        8: 74,
        9: 68,
        10: 70,
        11: 72,
        12: 70,
        13: 68,
        14: 66,
        15: 68,
        16: 74,
        17: 84,
        18: 92,
        19: 98,
      }),
    },
    'station-rk-puram': {
      stationId: 'station-rk-puram',
      current: {
        stationId: 'station-rk-puram',
        reportedAt: shiftMinutesIso(nowIso, 18),
        aqi: 118,
        pm25: 59,
        pm10: 104,
        source,
        isDemo: true,
      },
      historyHourly: buildDemoHistoricalSeries(nowIso, 134, 34, 11),
      hourly: buildHourlyCurve(day, {
        6: 184,
        7: 172,
        8: 158,
        9: 136,
        10: 122,
        11: 114,
        12: 104,
        13: 98,
        14: 91,
        15: 94,
        16: 108,
        17: 132,
        18: 156,
        19: 178,
      }),
    },
    'station-east-corridor': {
      stationId: 'station-east-corridor',
      current: {
        stationId: 'station-east-corridor',
        reportedAt: shiftMinutesIso(nowIso, 14),
        aqi: 96,
        pm25: 44,
        pm10: 82,
        source,
        isDemo: true,
      },
      historyHourly: buildDemoHistoricalSeries(nowIso, 122, 28, 19),
      hourly: buildHourlyCurve(day, {
        6: 162,
        7: 154,
        8: 144,
        9: 124,
        10: 112,
        11: 105,
        12: 98,
        13: 94,
        14: 90,
        15: 92,
        16: 104,
        17: 126,
        18: 148,
        19: 166,
      }),
    },
  };
}

// Clearly labelled demo scenario showing severe winter smog where all outdoor windows must be blocked.
export function buildDemoSevereScenario(nowIso: string): Record<string, StationReadingBundle> {
  const day = getIstDatePrefix(nowIso);
  const source = 'DEMO DATA (Severe Winter Smog Scenario)';

  return {
    'station-du-north': {
      stationId: 'station-du-north',
      current: {
        stationId: 'station-du-north',
        reportedAt: shiftMinutesIso(nowIso, 12),
        aqi: 332,
        pm25: 204,
        pm10: 326,
        source,
        isDemo: true,
      },
      historyHourly: buildDemoHistoricalSeries(nowIso, 320, 42, 5),
      hourly: buildHourlyCurve(day, {
        6: 378,
        7: 362,
        8: 344,
        9: 320,
        10: 302,
        11: 288,
        12: 274,
        13: 266,
        14: 262,
        15: 270,
        16: 292,
        17: 328,
        18: 356,
        19: 382,
      }),
    },
    'station-rk-puram': {
      stationId: 'station-rk-puram',
      current: {
        stationId: 'station-rk-puram',
        reportedAt: shiftMinutesIso(nowIso, 22),
        aqi: 286,
        pm25: 172,
        pm10: 278,
        source,
        isDemo: true,
      },
      historyHourly: buildDemoHistoricalSeries(nowIso, 294, 38, 13),
      hourly: buildHourlyCurve(day, {
        6: 342,
        7: 328,
        8: 308,
        9: 288,
        10: 272,
        11: 262,
        12: 252,
        13: 244,
        14: 238,
        15: 246,
        16: 268,
        17: 302,
        18: 330,
        19: 354,
      }),
    },
    'station-east-corridor': {
      stationId: 'station-east-corridor',
      current: {
        stationId: 'station-east-corridor',
        reportedAt: shiftMinutesIso(nowIso, 240),
        aqi: 388,
        pm25: 246,
        pm10: 392,
        source,
        isDemo: true,
      },
      historyHourly: buildDemoHistoricalSeries(shiftMinutesIso(nowIso, 240), 365, 45, 21),
      hourly: buildHourlyCurve(day, {
        6: 410,
        7: 396,
        8: 382,
        9: 364,
        10: 348,
        11: 336,
        12: 326,
        13: 318,
        14: 312,
        15: 320,
        16: 342,
        17: 374,
        18: 398,
        19: 420,
      }),
    },
  };
}
