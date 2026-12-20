import { calculateCpcbNaqiDetailed, classifyAqiByStandard } from '../domain/scoring.js';
import type {
  AirQualityReading,
  Coordinates,
  HeatmapPoint,
  HourlyAirQualityPoint,
  MonitoringStation,
  StationReadingBundle,
  WeatherSnapshot,
} from '../types.js';

export interface AirQualityFetcher {
  fetchStationReadings(station: MonitoringStation): Promise<StationReadingBundle>;
  fetchCampusWeather?(coordinates: Coordinates): Promise<WeatherSnapshot | null>;
  fetchNcrReferencePoints?(
    points: Array<{ pointId: string; name: string; area: string; coordinates: Coordinates }>,
  ): Promise<HeatmapPoint[]>;
}

interface OpenMeteoAirQualityResponse {
  current?: {
    time?: string;
    pm10?: number | null;
    pm2_5?: number | null;
    nitrogen_dioxide?: number | null;
    sulphur_dioxide?: number | null;
    ozone?: number | null;
    carbon_monoxide?: number | null;
    us_aqi?: number | null;
  };
  hourly?: {
    time?: string[];
    pm10?: Array<number | null>;
    pm2_5?: Array<number | null>;
    nitrogen_dioxide?: Array<number | null>;
    sulphur_dioxide?: Array<number | null>;
    ozone?: Array<number | null>;
    carbon_monoxide?: Array<number | null>;
    us_aqi?: Array<number | null>;
  };
}

interface OpenMeteoWeatherResponse {
  current?: {
    time?: string;
    temperature_2m?: number | null;
    relative_humidity_2m?: number | null;
    wind_speed_10m?: number | null;
  };
  hourly?: {
    time?: string[];
    temperature_2m?: Array<number | null>;
    relative_humidity_2m?: Array<number | null>;
    wind_speed_10m?: Array<number | null>;
  };
}

interface WaqiFeedResponse {
  status?: string;
  data?: {
    aqi?: number | string;
    iaqi?: {
      pm25?: { v?: number };
      pm10?: { v?: number };
      no2?: { v?: number };
      so2?: { v?: number };
      o3?: { v?: number };
      co?: { v?: number };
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
    return Math.round(value * 10) / 10;
  }
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return Math.round(parsed * 10) / 10;
  }
  return null;
}

function toIntOrNull(value: unknown): number | null {
  const num = toFiniteNumber(value);
  return num !== null ? Math.round(num) : null;
}

// Open-Meteo returns local timestamps without an offset when timezone=Asia/Kolkata is requested.
function normalizeIstTimestamp(rawTime: string | undefined): string | null {
  if (!rawTime) return null;
  if (/[zZ]|[+-]\d{2}:\d{2}$/.test(rawTime)) {
    return rawTime;
  }
  return `${rawTime}:00+05:30`;
}

function trailingWindowMean(
  values: Array<number | null | undefined>,
  endIdx: number,
  windowHours: number,
): number | null {
  const start = Math.max(0, endIdx - windowHours + 1);
  let sum = 0;
  let count = 0;
  for (let i = start; i <= endIdx; i += 1) {
    const v = values[i];
    if (typeof v === 'number' && Number.isFinite(v) && v >= 0) {
      sum += v;
      count += 1;
    }
  }
  // CPCB requires at least 16 hours for 24h average or 6 hours for 8h average.
  const minRequired = windowHours >= 24 ? 16 : 6;
  if (count < minRequired) return null;
  return sum / count;
}

export class LiveAirQualityClient implements AirQualityFetcher {
  private readonly waqiToken?: string;

  constructor(options?: { waqiToken?: string }) {
    this.waqiToken = options?.waqiToken?.trim() || undefined;
  }

  async fetchStationReadings(station: MonitoringStation): Promise<StationReadingBundle> {
    const [openMeteo, waqiCurrent] = await Promise.all([
      this.fetchOpenMeteoWithWeather(station),
      this.waqiToken ? this.fetchWaqiCurrent(station) : Promise.resolve(null),
    ]);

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
      const temperatureC = toIntOrNull(payload.current?.temperature_2m);
      const humidityPercent = toIntOrNull(payload.current?.relative_humidity_2m);
      const windSpeedKmh = toIntOrNull(payload.current?.wind_speed_10m);

      if (temperatureC === null && windSpeedKmh === null && humidityPercent === null) {
        return null;
      }

      return {
        temperatureC,
        windSpeedKmh,
        humidityPercent,
        observedAt,
        source: 'Open-Meteo Weather Model (Live)',
      };
    } catch {
      return null;
    }
  }

  async fetchNcrReferencePoints(
    points: Array<{ pointId: string; name: string; area: string; coordinates: Coordinates }>,
  ): Promise<HeatmapPoint[]> {
    if (points.length === 0) return [];

    const url = new URL('https://air-quality-api.open-meteo.com/v1/air-quality');
    url.searchParams.set('latitude', points.map((p) => p.coordinates.lat).join(','));
    url.searchParams.set('longitude', points.map((p) => p.coordinates.lon).join(','));
    url.searchParams.set(
      'current',
      'pm10,pm2_5,nitrogen_dioxide,sulphur_dioxide,ozone,carbon_monoxide,us_aqi',
    );
    url.searchParams.set('timezone', 'Asia/Kolkata');

    try {
      const response = await fetch(url.toString(), {
        signal: AbortSignal.timeout(7000),
      });
      if (!response.ok) return [];

      const raw = (await response.json()) as
        | OpenMeteoAirQualityResponse[]
        | OpenMeteoAirQualityResponse;
      const list = Array.isArray(raw) ? raw : [raw];

      return points.map((pt, idx) => {
        const entry = list[idx];
        const pm25 = toIntOrNull(entry?.current?.pm2_5);
        const pm10 = toIntOrNull(entry?.current?.pm10);
        const no2 = toFiniteNumber(entry?.current?.nitrogen_dioxide);
        const so2 = toFiniteNumber(entry?.current?.sulphur_dioxide);
        const o3 = toFiniteNumber(entry?.current?.ozone);
        const coUg = toFiniteNumber(entry?.current?.carbon_monoxide);
        const coMg = coUg !== null ? Math.round((coUg / 1000) * 100) / 100 : null;
        const usAqi = toIntOrNull(entry?.current?.us_aqi);

        const cpcb = calculateCpcbNaqiDetailed(
          { pm25, pm10, no2, so2, o3, coMg },
          { isRollingWindowAverage: false, fallbackUsAqi: usAqi },
        );

        return {
          pointId: pt.pointId,
          name: pt.name,
          area: pt.area,
          kind: 'ncr_reference',
          coordinates: pt.coordinates,
          aqi: cpcb.aqi,
          category:
            cpcb.aqi !== null ? classifyAqiByStandard(cpcb.aqi, cpcb.standard) : 'Unavailable',
          pm25,
          pm10,
          aqiStandard: cpcb.standard,
          aqiStandardLabel: cpcb.standardLabel,
          observationType: 'model_estimate',
          observationTypeLabel: 'Model-Based Estimate (Open-Meteo)',
          source: 'Open-Meteo Atmospheric Model',
          reportedAt: normalizeIstTimestamp(entry?.current?.time),
          isDemo: false,
        };
      });
    } catch {
      return [];
    }
  }

  private async fetchOpenMeteoWithWeather(station: MonitoringStation): Promise<{
    current: AirQualityReading | null;
    hourly: HourlyAirQualityPoint[];
    historyHourly: HourlyAirQualityPoint[];
  }> {
    const aqUrl = new URL('https://air-quality-api.open-meteo.com/v1/air-quality');
    aqUrl.searchParams.set('latitude', String(station.coordinates.lat));
    aqUrl.searchParams.set('longitude', String(station.coordinates.lon));
    aqUrl.searchParams.set(
      'current',
      'pm10,pm2_5,nitrogen_dioxide,sulphur_dioxide,ozone,carbon_monoxide,us_aqi',
    );
    aqUrl.searchParams.set(
      'hourly',
      'pm10,pm2_5,nitrogen_dioxide,sulphur_dioxide,ozone,carbon_monoxide,us_aqi',
    );
    aqUrl.searchParams.set('timezone', 'Asia/Kolkata');
    aqUrl.searchParams.set('past_days', '14');
    aqUrl.searchParams.set('forecast_days', '2');

    const wxUrl = new URL('https://api.open-meteo.com/v1/forecast');
    wxUrl.searchParams.set('latitude', String(station.coordinates.lat));
    wxUrl.searchParams.set('longitude', String(station.coordinates.lon));
    wxUrl.searchParams.set('hourly', 'temperature_2m,relative_humidity_2m,wind_speed_10m');
    wxUrl.searchParams.set('timezone', 'Asia/Kolkata');
    wxUrl.searchParams.set('past_days', '14');
    wxUrl.searchParams.set('forecast_days', '2');

    try {
      const [aqRes, wxRes] = await Promise.all([
        fetch(aqUrl.toString(), { signal: AbortSignal.timeout(8000) }),
        fetch(wxUrl.toString(), { signal: AbortSignal.timeout(6000) }).catch(() => null),
      ]);

      if (!aqRes.ok) {
        return { current: null, hourly: [], historyHourly: [] };
      }

      const payload = (await aqRes.json()) as OpenMeteoAirQualityResponse;
      const wxPayload =
        wxRes && wxRes.ok ? ((await wxRes.json()) as OpenMeteoWeatherResponse) : null;

      const weatherByTime = new Map<
        string,
        { temperatureC: number | null; humidityPercent: number | null; windSpeedKmh: number | null }
      >();
      const wxTimes = wxPayload?.hourly?.time ?? [];
      for (let i = 0; i < wxTimes.length; i += 1) {
        const ts = normalizeIstTimestamp(wxTimes[i]);
        if (!ts) continue;
        weatherByTime.set(ts, {
          temperatureC: toFiniteNumber(wxPayload?.hourly?.temperature_2m?.[i]),
          humidityPercent: toFiniteNumber(wxPayload?.hourly?.relative_humidity_2m?.[i]),
          windSpeedKmh: toFiniteNumber(wxPayload?.hourly?.wind_speed_10m?.[i]),
        });
      }

      const times = payload.hourly?.time ?? [];
      const pm25s = (payload.hourly?.pm2_5 ?? []).map(toFiniteNumber);
      const pm10s = (payload.hourly?.pm10 ?? []).map(toFiniteNumber);
      const no2s = (payload.hourly?.nitrogen_dioxide ?? []).map(toFiniteNumber);
      const so2s = (payload.hourly?.sulphur_dioxide ?? []).map(toFiniteNumber);
      const o3s = (payload.hourly?.ozone ?? []).map(toFiniteNumber);
      const coMgs = (payload.hourly?.carbon_monoxide ?? []).map((v) => {
        const ug = toFiniteNumber(v);
        return ug !== null ? Math.round((ug / 1000) * 100) / 100 : null;
      });
      const usAqis = (payload.hourly?.us_aqi ?? []).map(toIntOrNull);

      const reportedAt = normalizeIstTimestamp(payload.current?.time);
      const reportedMs = reportedAt ? Date.parse(reportedAt) : Date.now();
      const todayPrefix = reportedAt ? reportedAt.slice(0, 10) : new Date().toISOString().slice(0, 10);

      const hourlyToday: HourlyAirQualityPoint[] = [];
      const historyHourly: HourlyAirQualityPoint[] = [];
      let latestHistoryIdx = -1;

      for (let i = 0; i < times.length; i += 1) {
        const ts = normalizeIstTimestamp(times[i]);
        if (!ts) continue;
        const pointMs = Date.parse(ts);
        const isForecast = !Number.isNaN(pointMs) && pointMs > reportedMs;

        // Use official 24h/8h rolling averages when sufficient trailing hours exist.
        const rollingPm25 = trailingWindowMean(pm25s, i, 24);
        const rollingPm10 = trailingWindowMean(pm10s, i, 24);
        const rollingNo2 = trailingWindowMean(no2s, i, 24);
        const rollingSo2 = trailingWindowMean(so2s, i, 24);
        const rollingO3 = trailingWindowMean(o3s, i, 8);
        const rollingCo = trailingWindowMean(coMgs, i, 8);

        const hasRolling = rollingPm25 !== null || rollingPm10 !== null;
        const calc = calculateCpcbNaqiDetailed(
          hasRolling
            ? {
                pm25: rollingPm25,
                pm10: rollingPm10,
                no2: rollingNo2,
                so2: rollingSo2,
                o3: rollingO3,
                coMg: rollingCo,
              }
            : {
                pm25: pm25s[i],
                pm10: pm10s[i],
                no2: no2s[i],
                so2: so2s[i],
                o3: o3s[i],
                coMg: coMgs[i],
              },
          { isRollingWindowAverage: hasRolling, fallbackUsAqi: usAqis[i] },
        );

        const wx = weatherByTime.get(ts);
        const point: HourlyAirQualityPoint = {
          timestamp: ts,
          aqi: calc.aqi,
          pm25: pm25s[i] !== null ? Math.round(pm25s[i]!) : null,
          pm10: pm10s[i] !== null ? Math.round(pm10s[i]!) : null,
          no2: no2s[i],
          so2: so2s[i],
          o3: o3s[i],
          coMg: coMgs[i],
          temperatureC: wx?.temperatureC ?? null,
          humidityPercent: wx?.humidityPercent ?? null,
          windSpeedKmh: wx?.windSpeedKmh ?? null,
          isForecast,
        };

        if (!isForecast) {
          historyHourly.push(point);
          latestHistoryIdx = i;
        }
        if (ts.startsWith(todayPrefix) || isForecast) {
          hourlyToday.push(point);
        }
      }

      // Compute current official CPCB NAQI from 24h/8h rolling history ending at current hour if available.
      const curPm25 = toIntOrNull(payload.current?.pm2_5);
      const curPm10 = toIntOrNull(payload.current?.pm10);
      const curNo2 = toFiniteNumber(payload.current?.nitrogen_dioxide);
      const curSo2 = toFiniteNumber(payload.current?.sulphur_dioxide);
      const curO3 = toFiniteNumber(payload.current?.ozone);
      const curCoUg = toFiniteNumber(payload.current?.carbon_monoxide);
      const curCoMg = curCoUg !== null ? Math.round((curCoUg / 1000) * 100) / 100 : null;
      const curUsAqi = toIntOrNull(payload.current?.us_aqi);

      const rollingForCurrent =
        latestHistoryIdx >= 15
          ? {
              pm25: trailingWindowMean(pm25s, latestHistoryIdx, 24),
              pm10: trailingWindowMean(pm10s, latestHistoryIdx, 24),
              no2: trailingWindowMean(no2s, latestHistoryIdx, 24),
              so2: trailingWindowMean(so2s, latestHistoryIdx, 24),
              o3: trailingWindowMean(o3s, latestHistoryIdx, 8),
              coMg: trailingWindowMean(coMgs, latestHistoryIdx, 8),
            }
          : null;

      const useRolling =
        rollingForCurrent !== null &&
        (rollingForCurrent.pm25 !== null || rollingForCurrent.pm10 !== null);

      const currentCalc = calculateCpcbNaqiDetailed(
        useRolling
          ? rollingForCurrent
          : {
              pm25: curPm25,
              pm10: curPm10,
              no2: curNo2,
              so2: curSo2,
              o3: curO3,
              coMg: curCoMg,
            },
        { isRollingWindowAverage: useRolling, fallbackUsAqi: curUsAqi },
      );

      const current: AirQualityReading | null =
        reportedAt && currentCalc.aqi !== null
          ? {
              stationId: station.stationId,
              reportedAt,
              aqi: currentCalc.aqi,
              pm25: curPm25,
              pm10: curPm10,
              no2: curNo2,
              so2: curSo2,
              o3: curO3,
              coMg: curCoMg,
              aqiStandard: currentCalc.standard,
              aqiStandardLabel: currentCalc.standardLabel,
              dominantPollutant: currentCalc.dominantPollutant,
              observationType: 'model_estimate',
              observationTypeLabel: 'Model-Based Estimate (Open-Meteo)',
              source: 'Open-Meteo Atmospheric Model',
              isDemo: false,
            }
          : null;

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

      const reportedAt = payload.data.time?.iso ?? null;
      const pm25 = toIntOrNull(payload.data.iaqi?.pm25?.v);
      const pm10 = toIntOrNull(payload.data.iaqi?.pm10?.v);
      const no2 = toFiniteNumber(payload.data.iaqi?.no2?.v);
      const so2 = toFiniteNumber(payload.data.iaqi?.so2?.v);
      const o3 = toFiniteNumber(payload.data.iaqi?.o3?.v);
      const rawUsAqi = toIntOrNull(payload.data.aqi);

      // WAQI reports US EPA sub-index values; label honestly as US AQI physical station observation.
      if (rawUsAqi === null || !reportedAt) return null;

      return {
        stationId: station.stationId,
        reportedAt,
        aqi: rawUsAqi,
        pm25,
        pm10,
        no2,
        so2,
        o3,
        aqiStandard: 'US_AQI_FALLBACK',
        aqiStandardLabel: 'US AQI (WAQI physical station)',
        dominantPollutant: pm25 !== null ? 'PM2.5' : pm10 !== null ? 'PM10' : null,
        observationType: 'physical_station',
        observationTypeLabel: 'Physical Monitoring Station (WAQI)',
        source: `WAQI Physical Station (${payload.data.city?.name ?? station.name})`,
        isDemo: false,
      };
    } catch {
      return null;
    }
  }
}
