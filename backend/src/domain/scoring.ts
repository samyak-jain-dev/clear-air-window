import type {
  AqiCategory,
  AqiStandard,
  ConfidenceLevel,
  Coordinates,
  CpcbCalculationResult,
  CricketGround,
  DashboardEvaluation,
  FreshnessAssessment,
  FreshnessStatus,
  GroundEvaluation,
  HourlyAirQualityPoint,
  MonitoringStation,
  ObservationType,
  PollutantConcentrations,
  PracticeRecommendation,
  PracticeSlotDefinition,
  PracticeSlotEvaluation,
  ProximityLevel,
  StationReadingBundle,
} from '../types.js';

export const PRACTICE_SLOTS: PracticeSlotDefinition[] = [
  { slotId: 'morning', label: 'Morning (06:30 - 08:30)', startHour: 6, endHour: 8 },
  { slotId: 'mid_morning', label: 'Mid-Morning (09:00 - 11:00)', startHour: 9, endHour: 11 },
  { slotId: 'afternoon', label: 'Afternoon (14:00 - 16:00)', startHour: 14, endHour: 15 },
  { slotId: 'late_afternoon', label: 'Late Afternoon (16:30 - 18:30)', startHour: 16, endHour: 18 },
];

const DISTANCE_PENALTY: Record<ProximityLevel, number> = {
  nearby: 0,
  moderate: 18,
  distant: 45,
};

// Large penalty prevents outdated readings with artificially low AQI from beating fresh stations.
const FRESHNESS_PENALTY: Record<FreshnessStatus, number> = {
  fresh: 0,
  aging: 25,
  outdated: 120,
  missing: 999,
};

const EARTH_RADIUS_KM = 6371;

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

export function calculateDistanceKm(a: Coordinates, b: Coordinates): number {
  const dLat = toRadians(b.lat - a.lat);
  const dLon = toRadians(b.lon - a.lon);
  const lat1 = toRadians(a.lat);
  const lat2 = toRadians(b.lat);

  const h =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) * Math.sin(dLon / 2);

  const km = 2 * EARTH_RADIUS_KM * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  return Math.round(km * 100) / 100;
}

interface CpcbBreakpoint {
  cLow: number;
  cHigh: number;
  iLow: number;
  iHigh: number;
}

// Official Indian CPCB National AQI (NAQI) concentration breakpoints.
// PM2.5, PM10, NO2, SO2 use 24-hr averages (µg/m³); O3 (µg/m³) and CO (mg/m³) use 8-hr averages.
const CPCB_PM25_BREAKPOINTS: CpcbBreakpoint[] = [
  { cLow: 0, cHigh: 30, iLow: 0, iHigh: 50 },
  { cLow: 30, cHigh: 60, iLow: 51, iHigh: 100 },
  { cLow: 60, cHigh: 90, iLow: 101, iHigh: 200 },
  { cLow: 90, cHigh: 120, iLow: 201, iHigh: 300 },
  { cLow: 120, cHigh: 250, iLow: 301, iHigh: 400 },
  { cLow: 250, cHigh: 380, iLow: 401, iHigh: 500 },
];

const CPCB_PM10_BREAKPOINTS: CpcbBreakpoint[] = [
  { cLow: 0, cHigh: 50, iLow: 0, iHigh: 50 },
  { cLow: 50, cHigh: 100, iLow: 51, iHigh: 100 },
  { cLow: 100, cHigh: 250, iLow: 101, iHigh: 200 },
  { cLow: 250, cHigh: 350, iLow: 201, iHigh: 300 },
  { cLow: 350, cHigh: 430, iLow: 301, iHigh: 400 },
  { cLow: 430, cHigh: 510, iLow: 401, iHigh: 500 },
];

const CPCB_NO2_BREAKPOINTS: CpcbBreakpoint[] = [
  { cLow: 0, cHigh: 40, iLow: 0, iHigh: 50 },
  { cLow: 40, cHigh: 80, iLow: 51, iHigh: 100 },
  { cLow: 80, cHigh: 180, iLow: 101, iHigh: 200 },
  { cLow: 180, cHigh: 280, iLow: 201, iHigh: 300 },
  { cLow: 280, cHigh: 400, iLow: 301, iHigh: 400 },
  { cLow: 400, cHigh: 520, iLow: 401, iHigh: 500 },
];

const CPCB_SO2_BREAKPOINTS: CpcbBreakpoint[] = [
  { cLow: 0, cHigh: 40, iLow: 0, iHigh: 50 },
  { cLow: 40, cHigh: 80, iLow: 51, iHigh: 100 },
  { cLow: 80, cHigh: 380, iLow: 101, iHigh: 200 },
  { cLow: 380, cHigh: 800, iLow: 201, iHigh: 300 },
  { cLow: 800, cHigh: 1600, iLow: 301, iHigh: 400 },
  { cLow: 1600, cHigh: 2400, iLow: 401, iHigh: 500 },
];

const CPCB_O3_BREAKPOINTS: CpcbBreakpoint[] = [
  { cLow: 0, cHigh: 50, iLow: 0, iHigh: 50 },
  { cLow: 50, cHigh: 100, iLow: 51, iHigh: 100 },
  { cLow: 100, cHigh: 168, iLow: 101, iHigh: 200 },
  { cLow: 168, cHigh: 208, iLow: 201, iHigh: 300 },
  { cLow: 208, cHigh: 748, iLow: 301, iHigh: 400 },
  { cLow: 748, cHigh: 1000, iLow: 401, iHigh: 500 },
];

const CPCB_CO_MG_BREAKPOINTS: CpcbBreakpoint[] = [
  { cLow: 0, cHigh: 1.0, iLow: 0, iHigh: 50 },
  { cLow: 1.0, cHigh: 2.0, iLow: 51, iHigh: 100 },
  { cLow: 2.0, cHigh: 10.0, iLow: 101, iHigh: 200 },
  { cLow: 10.0, cHigh: 17.0, iLow: 201, iHigh: 300 },
  { cLow: 17.0, cHigh: 34.0, iLow: 301, iHigh: 400 },
  { cLow: 34.0, cHigh: 50.0, iLow: 401, iHigh: 500 },
];

function computeSubIndex(concentration: number, table: CpcbBreakpoint[]): number {
  const c = Math.max(0, concentration);
  for (const bp of table) {
    if (c <= bp.cHigh) {
      const ratio = (c - bp.cLow) / (bp.cHigh - bp.cLow);
      return bp.iLow + ratio * (bp.iHigh - bp.iLow);
    }
  }
  const last = table[table.length - 1];
  const slope = (last.iHigh - last.iLow) / (last.cHigh - last.cLow);
  return Math.min(500, last.iHigh + (c - last.cHigh) * slope);
}

// Official CPCB NAQI requires at least 3 pollutants (including PM2.5 or PM10) with 24h/8h averaging.
export function calculateCpcbNaqiDetailed(
  pollutants: PollutantConcentrations,
  options?: { isRollingWindowAverage?: boolean; fallbackUsAqi?: number | null },
): CpcbCalculationResult {
  const subIndices: Record<string, number> = {};
  const entries: Array<[string, number | null | undefined, CpcbBreakpoint[]]> = [
    ['PM2.5', pollutants.pm25, CPCB_PM25_BREAKPOINTS],
    ['PM10', pollutants.pm10, CPCB_PM10_BREAKPOINTS],
    ['NO2', pollutants.no2, CPCB_NO2_BREAKPOINTS],
    ['SO2', pollutants.so2, CPCB_SO2_BREAKPOINTS],
    ['O3', pollutants.o3, CPCB_O3_BREAKPOINTS],
    ['CO', pollutants.coMg, CPCB_CO_MG_BREAKPOINTS],
  ];

  let maxSub = -1;
  let dominantPollutant: string | null = null;

  for (const [name, value, table] of entries) {
    if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
      const sub = Math.round(computeSubIndex(value, table));
      subIndices[name] = sub;
      if (sub > maxSub) {
        maxSub = sub;
        dominantPollutant = name;
      }
    }
  }

  const pollutantCount = Object.keys(subIndices).length;
  const hasParticulate = 'PM2.5' in subIndices || 'PM10' in subIndices;

  if (pollutantCount === 0) {
    const fallback =
      typeof options?.fallbackUsAqi === 'number' && Number.isFinite(options.fallbackUsAqi)
        ? Math.round(options.fallbackUsAqi)
        : null;
    return {
      aqi: fallback,
      standard: 'US_AQI_FALLBACK',
      standardLabel: 'US AQI (fallback)',
      dominantPollutant: null,
      subIndices: {},
      pollutantCount: 0,
    };
  }

  const meetsOfficialCriteria =
    Boolean(options?.isRollingWindowAverage) && pollutantCount >= 3 && hasParticulate;

  return {
    aqi: maxSub,
    standard: meetsOfficialCriteria ? 'CPCB_NAQI' : 'CPCB_ESTIMATE',
    standardLabel: meetsOfficialCriteria
      ? 'Indian CPCB NAQI (24h/8h rolling)'
      : 'CPCB Estimate (hourly concentrations)',
    dominantPollutant,
    subIndices,
    pollutantCount,
  };
}

export function calculateCpcbNaqi(pm25: number | null, pm10: number | null): number | null {
  return calculateCpcbNaqiDetailed({ pm25, pm10 }).aqi;
}

export function classifyAqi(aqi: number): AqiCategory {
  if (aqi <= 50) return 'Good';
  if (aqi <= 100) return 'Satisfactory';
  if (aqi <= 200) return 'Moderate';
  if (aqi <= 300) return 'Poor';
  if (aqi <= 400) return 'Very Poor';
  return 'Severe';
}

export function classifyUsAqi(aqi: number): AqiCategory {
  if (aqi <= 50) return 'Good';
  if (aqi <= 100) return 'Moderate';
  if (aqi <= 150) return 'Unhealthy for Sensitive Groups';
  if (aqi <= 200) return 'Unhealthy';
  if (aqi <= 300) return 'Very Unhealthy';
  return 'Hazardous';
}

export function classifyAqiByStandard(aqi: number, standard?: AqiStandard): AqiCategory {
  if (standard === 'US_AQI_FALLBACK') {
    return classifyUsAqi(aqi);
  }
  return classifyAqi(aqi);
}

export function getUnsuitableAqiThreshold(standard?: AqiStandard): number {
  return standard === 'US_AQI_FALLBACK' ? 150 : 200;
}

export function classifyProximity(distanceKm: number): ProximityLevel {
  if (distanceKm <= 3.0) return 'nearby';
  if (distanceKm <= 7.0) return 'moderate';
  return 'distant';
}

export function formatProximityLabel(proximity: ProximityLevel, distanceKm: number): string {
  const rounded = distanceKm.toFixed(1);
  if (proximity === 'nearby') return `Nearby (${rounded} km)`;
  if (proximity === 'moderate') return `Moderate distance (${rounded} km)`;
  return `Distant (${rounded} km)`;
}

export function classifyFreshness(reportedAtIso: string | null, nowIso: string): FreshnessAssessment {
  if (!reportedAtIso) {
    return {
      status: 'missing',
      ageMinutes: null,
      label: 'No timestamp',
      warning: 'Monitoring station has no recent report. Do not assume safe air quality.',
    };
  }

  const reportedMs = Date.parse(reportedAtIso);
  const nowMs = Date.parse(nowIso);
  if (Number.isNaN(reportedMs) || Number.isNaN(nowMs)) {
    return {
      status: 'missing',
      ageMinutes: null,
      label: 'Invalid timestamp',
      warning: 'Station timestamp could not be parsed. Treat reading as unavailable.',
    };
  }

  const ageMinutes = Math.max(0, Math.round((nowMs - reportedMs) / 60000));

  if (ageMinutes <= 60) {
    return {
      status: 'fresh',
      ageMinutes,
      label: ageMinutes <= 1 ? 'Just updated' : `${ageMinutes} min ago`,
      warning: null,
    };
  }

  const hours = (ageMinutes / 60).toFixed(1);
  if (ageMinutes <= 180) {
    return {
      status: 'aging',
      ageMinutes,
      label: `${hours} hours ago`,
      warning: `Reading is ${hours} hours old; verify again before high-intensity drills.`,
    };
  }

  return {
    status: 'outdated',
    ageMinutes,
    label: `${hours} hours ago (Outdated)`,
    warning: `Reading is outdated (${hours} hours old) and must not be treated as current air quality.`,
  };
}

export function computeConfidence(
  proximity: ProximityLevel,
  freshness: FreshnessStatus,
): ConfidenceLevel {
  if (freshness === 'missing' || freshness === 'outdated' || proximity === 'distant') {
    return 'Low';
  }
  if (proximity === 'nearby' && freshness === 'fresh') {
    return 'High';
  }
  return 'Medium';
}

function buildConfidenceReason(
  confidence: ConfidenceLevel,
  proximity: ProximityLevel,
  freshness: FreshnessAssessment,
  distanceKm: number,
): string {
  if (freshness.status === 'missing') {
    return 'Low confidence: station data is currently missing.';
  }
  if (freshness.status === 'outdated') {
    return `Low confidence: reading is ${freshness.label.toLowerCase()} and cannot represent current smog.`;
  }
  if (proximity === 'distant') {
    return `Low confidence: station is ${distanceKm.toFixed(1)} km away, so ground-level smog may differ.`;
  }
  if (confidence === 'High') {
    const recency = freshness.label === 'Just updated' ? 'just now' : freshness.label.toLowerCase();
    return `High confidence: nearby sensor (${distanceKm.toFixed(1)} km) updated ${recency}.`;
  }
  if (proximity === 'moderate') {
    return `Medium confidence: station is ${distanceKm.toFixed(1)} km away with ${freshness.status} data.`;
  }
  return `Medium confidence: nearby sensor (${distanceKm.toFixed(1)} km), but data is ${freshness.label.toLowerCase()}.`;
}

// Parse wall-clock hour directly from ISO timestamps so slot grouping stays local to Delhi NCR.
function extractLocalHour(isoTimestamp: string): number | null {
  const match = /T(\d{2}):/.exec(isoTimestamp);
  if (!match) return null;
  const hour = Number(match[1]);
  return Number.isInteger(hour) && hour >= 0 && hour <= 23 ? hour : null;
}

function averageNumeric(values: Array<number | null>): number | null {
  const valid = values.filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  if (valid.length === 0) return null;
  const sum = valid.reduce((acc, value) => acc + value, 0);
  return Math.round(sum / valid.length);
}

function buildSlotEvaluations(
  groundEval: GroundEvaluation,
  hourly: HourlyAirQualityPoint[],
): PracticeSlotEvaluation[] {
  const { ground, station, distanceKm, proximity, freshness, confidence, penalties } = groundEval;

  return PRACTICE_SLOTS.map((slot) => {
    const slotPoints = hourly.filter((point) => {
      const hour = extractLocalHour(point.timestamp);
      return hour !== null && hour >= slot.startHour && hour <= slot.endHour;
    });

    const avgAqi =
      slotPoints.length > 0
        ? averageNumeric(slotPoints.map((p) => p.aqi))
        : groundEval.current.aqi;
    const avgPm25 =
      slotPoints.length > 0
        ? averageNumeric(slotPoints.map((p) => p.pm25))
        : groundEval.current.pm25;
    const avgPm10 =
      slotPoints.length > 0
        ? averageNumeric(slotPoints.map((p) => p.pm10))
        : groundEval.current.pm10;

    const standard = groundEval.current.aqiStandard;
    const unsuitableLimit = getUnsuitableAqiThreshold(standard);
    const category = avgAqi !== null ? classifyAqiByStandard(avgAqi, standard) : 'Unavailable';
    const riskScore =
      avgAqi !== null
        ? avgAqi + penalties.distancePenalty + penalties.freshnessPenalty
        : 9999;

    let warning: string | null = null;
    if (freshness.status === 'missing' || avgAqi === null) {
      warning = 'No usable reading for this window.';
    } else if (freshness.status === 'outdated') {
      warning = 'Station data is outdated; do not rely on this AQI.';
    } else if (standard === 'US_AQI_FALLBACK') {
      if (avgAqi > 300) {
        warning = 'Hazardous air quality (US AQI > 300). Cancel outdoor practice.';
      } else if (avgAqi > 200) {
        warning = 'Very Unhealthy air quality (US AQI 201-300). Move session indoors.';
      } else if (avgAqi > 150) {
        warning = 'Unhealthy air quality (US AQI 151-200). Move session indoors or avoid sustained drills.';
      } else if (proximity === 'distant') {
        warning = `Station is ${distanceKm.toFixed(1)} km away; treat as approximate.`;
      } else if (avgAqi > 100) {
        warning = 'Unhealthy for Sensitive Groups (US AQI 101-150). Shorten high-exertion drills.';
      }
    } else if (avgAqi > 400) {
      warning = 'Severe air quality (CPCB NAQI > 400). Cancel outdoor practice.';
    } else if (avgAqi > 300) {
      warning = 'Very Poor air quality (CPCB NAQI 301-400). Move session indoors or cancel.';
    } else if (avgAqi > 200) {
      warning = 'Poor air quality (CPCB NAQI 201-300). Move session indoors or avoid sustained drills.';
    } else if (proximity === 'distant') {
      warning = `Station is ${distanceKm.toFixed(1)} km away; treat as approximate.`;
    } else if (avgAqi > 100) {
      warning = 'Moderate air quality (CPCB NAQI 101-200). Shorten high-exertion drills and monitor players.';
    }

    const suitable =
      avgAqi !== null &&
      avgAqi <= unsuitableLimit &&
      freshness.status !== 'outdated' &&
      freshness.status !== 'missing';

    return {
      slotId: slot.slotId,
      label: slot.label,
      groundId: ground.groundId,
      groundName: ground.name,
      stationName: station.name,
      averageAqi: avgAqi,
      averagePm25: avgPm25,
      averagePm10: avgPm10,
      category,
      distanceKm,
      proximity,
      freshnessStatus: freshness.status,
      confidence,
      riskScore,
      suitable,
      warning,
    };
  });
}

function buildRecommendation(
  grounds: GroundEvaluation[],
  timeSlots: PracticeSlotEvaluation[],
): PracticeRecommendation {
  const safetyWarnings: string[] = [];

  for (const ground of grounds) {
    if (ground.freshness.status === 'outdated') {
      safetyWarnings.push(
        `${ground.ground.name} (${ground.station.name}) has an outdated reading (${ground.freshness.label}) and was excluded from reliable current picks.`,
      );
    } else if (ground.freshness.status === 'missing') {
      safetyWarnings.push(
        `${ground.ground.name} (${ground.station.name}) is missing current sensor readings.`,
      );
    } else if (ground.proximity === 'distant') {
      safetyWarnings.push(
        `${ground.ground.name} relies on a distant station (${ground.distanceKm.toFixed(1)} km away), reducing confidence.`,
      );
    }
  }

  const reliableSlots = timeSlots.filter(
    (s) => s.averageAqi !== null && s.freshnessStatus !== 'outdated' && s.freshnessStatus !== 'missing',
  );

  if (reliableSlots.length === 0) {
    safetyWarnings.unshift(
      'No monitoring station has fresh air-quality readings right now. Delay outdoor cricket practice or move drills indoors until fresh data arrives.',
    );
    return {
      unsuitable: true,
      recommendedGroundId: null,
      recommendedGroundName: null,
      recommendedSlotId: null,
      recommendedSlotLabel: null,
      effectiveAqi: null,
      category: 'Unavailable',
      confidence: 'Low',
      headline: 'No reliable practice window available',
      rationale: [
        'All linked monitoring stations are either outdated (>3 hours old) or missing readings.',
        'Clear Air Window never recommends a ground based on stale readings.',
      ],
      safetyWarnings,
    };
  }

  const sorted = [...reliableSlots].sort((a, b) => a.riskScore - b.riskScore);
  const best = sorted[0];
  const bestGround = grounds.find((g) => g.ground.groundId === best.groundId);
  const bestStandard: AqiStandard = bestGround?.current.aqiStandard ?? 'CPCB_ESTIMATE';
  const unsuitableLimit = getUnsuitableAqiThreshold(bestStandard);
  const standardShortName = bestStandard === 'US_AQI_FALLBACK' ? 'US AQI' : 'CPCB NAQI';

  if (best.averageAqi === null || !best.suitable) {
    safetyWarnings.unshift(
      `Even the lowest-risk window (${best.groundName}, ${best.label}) is ${best.category} (${standardShortName} ${best.averageAqi}). Move practice indoors or cancel outdoor conditioning.`,
    );
    return {
      unsuitable: true,
      recommendedGroundId: best.groundId,
      recommendedGroundName: best.groundName,
      recommendedSlotId: best.slotId,
      recommendedSlotLabel: best.label,
      effectiveAqi: best.averageAqi,
      category: best.category,
      confidence: best.confidence,
      headline: 'Outdoor practice not recommended today',
      rationale: [
        `Every reliable ground and time slot exceeds ${standardShortName} ${unsuitableLimit} (${best.category} or worse).`,
        `Lowest-risk option is ${best.groundName} during ${best.label} at ${standardShortName} ${best.averageAqi}, which remains unsafe for sustained athletic exertion.`,
        'Consider indoor net drills, fielding technique in a covered hall, or team video review.',
      ],
      safetyWarnings,
    };
  }

  const rationale: string[] = [
    `${best.groundName} during ${best.label} achieved the lowest combined risk score (${best.riskScore}), balancing ${standardShortName} ${best.averageAqi} (${best.category}) against sensor distance (${best.distanceKm.toFixed(1)} km) and data freshness.`,
    `Confidence is ${best.confidence} based on ${best.stationName} (${best.proximity} sensor, ${best.freshnessStatus} feed).`,
  ];

  const staleOrDistantLower = grounds.find(
    (g) =>
      g.ground.groundId !== best.groundId &&
      g.current.aqi !== null &&
      best.averageAqi !== null &&
      g.current.aqi < best.averageAqi &&
      (g.freshness.status === 'outdated' || g.proximity === 'distant'),
  );
  if (staleOrDistantLower) {
    const reason =
      staleOrDistantLower.freshness.status === 'outdated'
        ? `its reading is outdated (${staleOrDistantLower.freshness.label})`
        : `its sensor is distant (${staleOrDistantLower.distanceKm.toFixed(1)} km away)`;
    rationale.push(
      `Skipped ${staleOrDistantLower.ground.name} despite a lower raw AQI (${staleOrDistantLower.current.aqi}) because ${reason}.`,
    );
  }

  if (best.averageAqi > 100) {
    safetyWarnings.unshift(
      `Recommended window is in the ${best.category} band (${standardShortName} ${best.averageAqi}). Limit sustained sprint conditioning and keep hydration breaks frequent.`,
    );
  }

  return {
    unsuitable: false,
    recommendedGroundId: best.groundId,
    recommendedGroundName: best.groundName,
    recommendedSlotId: best.slotId,
    recommendedSlotLabel: best.label,
    effectiveAqi: best.averageAqi,
    category: best.category,
    confidence: best.confidence,
    headline: `Practice at ${best.groundName} during ${best.label}`,
    rationale,
    safetyWarnings,
  };
}

export function evaluateGroundsAndWindows(
  grounds: CricketGround[],
  stations: MonitoringStation[],
  readingsByStation: Record<string, StationReadingBundle>,
  nowIso: string,
): DashboardEvaluation {
  const stationMap = new Map(stations.map((s) => [s.stationId, s]));

  const evaluatedGrounds: GroundEvaluation[] = grounds.map((ground) => {
    const station = stationMap.get(ground.primaryStationId) ?? {
      stationId: ground.primaryStationId,
      name: 'Unlinked Station',
      provider: 'Unknown',
      coordinates: ground.coordinates,
    };

    const bundle = readingsByStation[station.stationId];
    const currentReading = bundle?.current ?? null;
    const hourly = bundle?.hourly ?? [];

    const distanceKm = calculateDistanceKm(ground.coordinates, station.coordinates);
    const proximity = classifyProximity(distanceKm);
    const proximityLabel = formatProximityLabel(proximity, distanceKm);
    const freshness = classifyFreshness(currentReading?.reportedAt ?? null, nowIso);
    const confidence = computeConfidence(proximity, freshness.status);
    const confidenceReason = buildConfidenceReason(confidence, proximity, freshness, distanceKm);

    const distancePenalty = DISTANCE_PENALTY[proximity];
    const freshnessPenalty = FRESHNESS_PENALTY[freshness.status];
    const aqiStandard: AqiStandard = currentReading?.aqiStandard ?? 'CPCB_ESTIMATE';
    const unsuitableLimit = getUnsuitableAqiThreshold(aqiStandard);
    const aqi = currentReading?.aqi ?? null;
    const category = aqi !== null ? classifyAqiByStandard(aqi, aqiStandard) : 'Unavailable';
    const riskScore = aqi !== null ? aqi + distancePenalty + freshnessPenalty : 9999;

    const warnings: string[] = [];
    if (freshness.warning) warnings.push(freshness.warning);
    if (proximity === 'distant') {
      warnings.push(
        `Monitoring station is ${distanceKm.toFixed(1)} km away. Local ground smog may differ.`,
      );
    }
    if (aqi !== null && aqi > unsuitableLimit) {
      warnings.push(`Air quality is ${category} (AQI ${aqi}). Unsuitable for outdoor cricket practice.`);
    } else if (aqi === null) {
      warnings.push('Current AQI is unavailable from this station.');
    }

    const observationType: ObservationType =
      currentReading?.observationType ??
      (currentReading?.isDemo
        ? 'demo'
        : station.isPhysicalStation
          ? 'physical_station'
          : 'model_estimate');
    const observationTypeLabel =
      currentReading?.observationTypeLabel ??
      (observationType === 'demo'
        ? 'Simulated Demo Scenario'
        : observationType === 'physical_station'
          ? 'Physical Monitoring Station'
          : 'Model-Based Estimate (Open-Meteo)');
    const aqiStandardLabel =
      currentReading?.aqiStandardLabel ??
      (aqiStandard === 'CPCB_NAQI'
        ? 'Indian CPCB NAQI (24h/8h rolling)'
        : aqiStandard === 'US_AQI_FALLBACK'
          ? 'US AQI (fallback)'
          : 'CPCB Estimate (hourly)');

    return {
      ground,
      station,
      distanceKm,
      proximity,
      proximityLabel,
      current: {
        aqi,
        pm25: currentReading?.pm25 ?? null,
        pm10: currentReading?.pm10 ?? null,
        no2: currentReading?.no2 ?? null,
        so2: currentReading?.so2 ?? null,
        o3: currentReading?.o3 ?? null,
        coMg: currentReading?.coMg ?? null,
        aqiStandard,
        aqiStandardLabel,
        dominantPollutant: currentReading?.dominantPollutant ?? null,
        observationType,
        observationTypeLabel,
        category,
        reportedAt: currentReading?.reportedAt ?? null,
        source: currentReading?.source ?? station.provider,
        isDemo: currentReading?.isDemo ?? false,
      },
      freshness,
      confidence,
      confidenceReason,
      riskScore,
      penalties: {
        distancePenalty,
        freshnessPenalty,
      },
      warnings,
      hourlyTrend: hourly,
    };
  });

  const timeSlots = evaluatedGrounds.flatMap((groundEval) =>
    buildSlotEvaluations(groundEval, groundEval.hourlyTrend),
  );

  const recommendation = buildRecommendation(evaluatedGrounds, timeSlots);

  return {
    evaluatedAt: nowIso,
    grounds: evaluatedGrounds,
    timeSlots,
    recommendation,
  };
}
