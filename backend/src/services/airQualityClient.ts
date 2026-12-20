import { calculateCpcbNaqi } from '../domain/scoring.js';
import type {
  AirQualityReading,
  Coordinates,
  HourlyAirQualityPoint,
  MonitoringStation,
  StationReadingBundle,
  WeatherSnapshot,
} from '../types.js';

export interface AirQualityFetcher {
  fetchStationReadings(station: MonitoringStation): Promise<StationReadingBundle>;
  fetchCampusWeather?(coordinates: Coordinates): Promise<WeatherSnapshot | null>;
}

interface OpenMeteoWeatherResponse {
  current?: {
    time?: string;
    temperature_2m?: number | null;
    relative_humidity_2m?: number | null;
    wind_speed_10m?: number | null;
  };
}

interface OpenMeteoAirQualityResponse {
  current?: {
    time?: string;
    pm10?: number | null;
    pm2_5?: number | null;
    us_aqi?: number | null;
  };
  hourly?: {
    time?: string[];
    pm10?: Array<number | null>;
    pm2_5?: Array<number | null>;
    us_aqi?: Array<number | null>;
  };
}

interface WaqiFeedResponse {
  status?: string;
  data?: {
    aqi?: number | string;
    iaqi?: {
      pm25?: { v?: number };
      pm10?: { v?: number };
    };
    time?: {
      iso?: string;
    };
    city?: {
      name?: string;
    };
  };
}

function toFiniteNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return Math.round(value);
  }
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return Math.round(parsed);
  }
  return null;
}

// Open-Meteo returns local timestamps without an offset when timezone=Asia/Kolkata is requested.
function normalizeIstTimestamp(rawTime: string | undefined): string | null {
  if (!rawTime) return null;
  if (/[zZ]|[+-]\d{2}:\d{2}$/.test(rawTime)) {
    return rawTime;
  }
  return `${rawTime}:00+05:30`;
}

export class LiveAirQualityClient implements AirQualityFetcher {
  private readonly waqiToken?: string;

  constructor(options?: { waqiToken?: string }) {
    this.waqiToken = options?.waqiToken?.trim() || undefined;
  }

  async fetchStationReadings(station: MonitoringStation): Promise<StationReadingBundle> {
    const openMeteo = await this.fetchOpenMeteo(station);
    const waqiCurrent = this.waqiToken ? await this.fetchWaqiCurrent(station) : null;

    const current = waqiCurrent ?? openMeteo.current;
    return {
      stationId: station.stationId,
      current,
      hourly: openMeteo.hourly,
      historyHourly: openMeteo.historyHourly,
    };
  }

  async fetchCampusWeather(coordinates: Coordinates): Promise<WeatherSnapshot | null> {
    const url = new URL('https://api.open-meteo.com/v1/forecast');
    url.searchParams.set('latitude', String(coordinates.lat));
    url.searchParams.set('longitude', String(coordinates.lon));
    url.searchParams.set('current', 'temperature_2m,relative_humidity_2m,wind_speed_10m');
    url.searchParams.set('timezone', 'Asia/Kolkata');

    try {
      const response = await fetch(url.toString(), {
        signal: AbortSignal.timeout(5000),
      });
      if (!response.ok) return null;

      const payload = (await response.json()) as OpenMeteoWeatherResponse;
      const observedAt = normalizeIstTimestamp(payload.current?.time);
      const temperatureC = toFiniteNumber(payload.current?.temperature_2m);
      const humidityPercent = toFiniteNumber(payload.current?.relative_humidity_2m);
      const windSpeedKmh = toFiniteNumber(payload.current?.wind_speed_10m);

      if (temperatureC === null && windSpeedKmh === null && humidityPercent === null) {
        return null;
      }

      return {
        temperatureC,
        windSpeedKmh,
        humidityPercent,
        observedAt,
        source: 'Open-Meteo Weather API (Live)',
      };
    } catch {
      return null;
    }
  }

  private async fetchOpenMeteo(
    station: MonitoringStation,
  ): Promise<{
    current: AirQualityReading | null;
    hourly: HourlyAirQualityPoint[];
    historyHourly: HourlyAirQualityPoint[];
  }> {
    const url = new URL('https://air-quality-api.open-meteo.com/v1/air-quality');
    url.searchParams.set('latitude', String(station.coordinates.lat));
    url.searchParams.set('longitude', String(station.coordinates.lon));
    url.searchParams.set('current', 'pm10,pm2_5,us_aqi');
    url.searchParams.set('hourly', 'pm10,pm2_5,us_aqi');
    url.searchParams.set('timezone', 'Asia/Kolkata');
    url.searchParams.set('past_days', '7');
    url.searchParams.set('forecast_days', '2');

    try {
      const response = await fetch(url.toString(), {
        signal: AbortSignal.timeout(8000),
      });
      if (!response.ok) {
        return { current: null, hourly: [], historyHourly: [] };
      }

      const payload = (await response.json()) as OpenMeteoAirQualityResponse;
      const reportedAt = normalizeIstTimestamp(payload.current?.time);
      const pm25 = toFiniteNumber(payload.current?.pm2_5);
      const pm10 = toFiniteNumber(payload.current?.pm10);
      const aqi = calculateCpcbNaqi(pm25, pm10) ?? toFiniteNumber(payload.current?.us_aqi);

      const current: AirQualityReading | null =
        reportedAt && aqi !== null
          ? {
              stationId: station.stationId,
              reportedAt,
              aqi,
              pm25,
              pm10,
              source: 'Open-Meteo PM2.5/PM10 (CPCB NAQI)',
              isDemo: false,
            }
          : null;

      const times = payload.hourly?.time ?? [];
      const aqis = payload.hourly?.us_aqi ?? [];
      const pm25s = payload.hourly?.pm2_5 ?? [];
      const pm10s = payload.hourly?.pm10 ?? [];

      const reportedMs = reportedAt ? Date.parse(reportedAt) : Date.now();
      const todayPrefix = reportedAt ? reportedAt.slice(0, 10) : new Date().toISOString().slice(0, 10);

      const hourlyToday: HourlyAirQualityPoint[] = [];
      const historyHourly: HourlyAirQualityPoint[] = [];

      for (let i = 0; i < times.length; i += 1) {
        const ts = normalizeIstTimestamp(times[i]);
        if (!ts) continue;
        const pointPm25 = toFiniteNumber(pm25s[i]);
        const pointPm10 = toFiniteNumber(pm10s[i]);
        const point: HourlyAirQualityPoint = {
          timestamp: ts,
          aqi: calculateCpcbNaqi(pointPm25, pointPm10) ?? toFiniteNumber(aqis[i]),
          pm25: pointPm25,
          pm10: pointPm10,
        };

        const pointMs = Date.parse(ts);
        if (!Number.isNaN(pointMs) && pointMs <= reportedMs) {
          historyHourly.push(point);
        }
        if (ts.startsWith(todayPrefix) || (!Number.isNaN(pointMs) && pointMs > reportedMs)) {
          hourlyToday.push(point);
        }
      }

      return { current, hourly: hourlyToday, historyHourly };
    } catch {
      return { current: null, hourly: [], historyHourly: [] };
    }
  }

  private async fetchWaqiCurrent(station: MonitoringStation): Promise<AirQualityReading | null> {
    if (!this.waqiToken) return null;

    const endpoint = `https://api.waqi.info/feed/geo:${station.coordinates.lat};${station.coordinates.lon}/?token=${encodeURIComponent(this.waqiToken)}`;
    try {
      const response = await fetch(endpoint, {
        signal: AbortSignal.timeout(6000),
      });
      if (!response.ok) return null;

      const payload = (await response.json()) as WaqiFeedResponse;
      if (payload.status !== 'ok' || !payload.data) return null;

      const aqi = toFiniteNumber(payload.data.aqi);
      const reportedAt = payload.data.time?.iso ?? null;
      if (aqi === null || !reportedAt) return null;

      return {
        stationId: station.stationId,
        reportedAt,
        aqi,
        pm25: toFiniteNumber(payload.data.iaqi?.pm25?.v),
        pm10: toFiniteNumber(payload.data.iaqi?.pm10?.v),
        source: `WAQI Live Station (${payload.data.city?.name ?? station.name})`,
        isDemo: false,
      };
    } catch {
      return null;
    }
  }
}
