import { createHash } from 'node:crypto';
import { GoogleGenAI } from '@google/genai';
import type {
  BriefingOverallStatus,
  CaptainBriefing,
  ConfidenceLevel,
  DashboardEvaluation,
  ForecastTrendDirection,
  GroundEvaluation,
  HourlyAirQualityPoint,
} from '../types.js';

const GEMINI_FAILOVER_MODELS = [
  'gemini-4-hydrogen',
  'gemini-3.5-flash-lite',
  'gemini-4-argon',
  'gemini-4-neon',
] as const;

const SLOT_TIME_RANGES: Record<string, { start: string; end: string }> = {
  morning: { start: '06:30', end: '08:30' },
  mid_morning: { start: '09:00', end: '11:00' },
  afternoon: { start: '14:00', end: '16:00' },
  late_afternoon: { start: '16:30', end: '18:30' },
};

const ABSOLUTE_SAFETY_PATTERNS = [
  /\bcompletely safe\b/i,
  /\b100%\s*safe\b/i,
  /\bguaranteed safe\b/i,
  /\bzero risk\b/i,
  /\bno health risk\b/i,
  /\btotally safe\b/i,
];

const PUBLIC_HEALTH_FALLBACK_LINE =
  'Follow applicable local public-health guidance and recheck station readings before starting drills.';

export interface AdvisoryResult {
  advisory: string;
  briefing: CaptainBriefing;
  modelUsed: string;
  source: 'gemini' | 'deterministic';
  generatedAt: string;
  cached: boolean;
  fallbackReason?: string;
}

export type AiGeneratorFn = (model: string, prompt: string) => Promise<string>;

export interface BriefingLogger {
  info: (event: string, meta: Record<string, unknown>) => void;
  warn: (event: string, meta: Record<string, unknown>) => void;
}

export interface GenerateAdvisoryOptions {
  apiKey?: string;
  aiGenerator?: AiGeneratorFn;
  cache?: BriefingCache;
  forceRefresh?: boolean;
  timeoutMs?: number;
  now?: () => string;
  logger?: BriefingLogger;
}

interface CacheEntry {
  expiresAtMs: number;
  result: AdvisoryResult;
}

export class BriefingCache {
  private readonly entries = new Map<string, CacheEntry>();
  private readonly ttlMs: number;
  private readonly maxEntries: number;

  constructor(ttlMs = 10 * 60 * 1000, maxEntries = 50) {
    this.ttlMs = ttlMs;
    this.maxEntries = maxEntries;
  }

  get(key: string, nowMs: number): AdvisoryResult | null {
    const entry = this.entries.get(key);
    if (!entry) return null;
    if (nowMs >= entry.expiresAtMs) {
      this.entries.delete(key);
      return null;
    }
    return entry.result;
  }

  set(key: string, result: AdvisoryResult, nowMs: number): void {
    if (this.entries.size >= this.maxEntries) {
      const oldestKey = this.entries.keys().next().value;
      if (oldestKey !== undefined) {
        this.entries.delete(oldestKey);
      }
    }
    this.entries.set(key, {
      expiresAtMs: nowMs + this.ttlMs,
      result,
    });
  }
}

const defaultCache = new BriefingCache();

const defaultLogger: BriefingLogger = {
  info(event, meta) {
    console.info(JSON.stringify({ level: 'info', service: 'clear-air-window', event, ...meta }));
  },
  warn(event, meta) {
    console.warn(JSON.stringify({ level: 'warn', service: 'clear-air-window', event, ...meta }));
  },
};

function sanitizeText(raw: string, maxLen = 420): string {
  return raw
    .replace(/\u2014/g, ', ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function containsAbsoluteSafetyClaim(line: string): boolean {
  return ABSOLUTE_SAFETY_PATTERNS.some((pattern) => pattern.test(line));
}

function formatFreshnessSummary(grounds: GroundEvaluation[]): string {
  const statuses = grounds.map((g) => g.freshness.status);
  if (statuses.length === 0 || statuses.every((s) => s === 'missing')) return 'Missing';
  if (statuses.every((s) => s === 'outdated' || s === 'missing')) return 'Outdated';
  if (statuses.some((s) => s === 'fresh') && statuses.some((s) => s === 'outdated' || s === 'missing')) {
    return 'Mixed (Fresh and Outdated)';
  }
  if (statuses.every((s) => s === 'fresh')) return 'Fresh';
  return 'Aging';
}

function getLatestObservationIso(grounds: GroundEvaluation[]): string | null {
  let latestMs = -1;
  let latestIso: string | null = null;
  for (const g of grounds) {
    if (!g.current.reportedAt) continue;
    const ms = Date.parse(g.current.reportedAt);
    if (!Number.isNaN(ms) && ms > latestMs) {
      latestMs = ms;
      latestIso = g.current.reportedAt;
    }
  }
  return latestIso;
}

function analyzeForecastTrend(hourly: HourlyAirQualityPoint[]): {
  direction: ForecastTrendDirection;
  validCount: number;
  minAqi: number | null;
  maxAqi: number | null;
} {
  const valid = hourly.filter((point) => {
    const validTs = typeof point.timestamp === 'string' && !Number.isNaN(Date.parse(point.timestamp));
    const validAqi = typeof point.aqi === 'number' && Number.isFinite(point.aqi);
    return validTs && validAqi;
  });

  if (valid.length < 2) {
    return { direction: 'unavailable', validCount: valid.length, minAqi: null, maxAqi: null };
  }

  const aqis = valid.map((p) => p.aqi as number);
  const split = Math.max(1, Math.floor(aqis.length / 2));
  const earlierAvg = aqis.slice(0, split).reduce((a, b) => a + b, 0) / split;
  const laterSlice = aqis.slice(split);
  const laterAvg = laterSlice.reduce((a, b) => a + b, 0) / laterSlice.length;
  const delta = laterAvg - earlierAvg;

  let direction: ForecastTrendDirection = 'steady';
  if (delta <= -12) direction = 'improving';
  else if (delta >= 12) direction = 'worsening';

  return {
    direction,
    validCount: valid.length,
    minAqi: Math.min(...aqis),
    maxAqi: Math.max(...aqis),
  };
}

interface AuthoritativeContext {
  overallStatus: BriefingOverallStatus;
  trendDirection: ForecastTrendDirection;
  hasUsableForecast: boolean;
  windowAvailable: boolean;
  windowStart: string | null;
  windowEnd: string | null;
  windowLabel: string | null;
  windowConfidence: ConfidenceLevel;
  recommendedGroundName: string | null;
  recommendedGround: GroundEvaluation | null;
  freshnessLabel: string;
  overallConfidence: ConfidenceLevel;
  sources: string[];
  latestObservationAt: string | null;
  limitations: string[];
  alternativesNote: string;
}

function deriveAuthoritativeContext(evaluation: DashboardEvaluation): AuthoritativeContext {
  const { grounds, recommendation, weather } = evaluation;
  const reliableGrounds = grounds.filter(
    (g) => g.current.aqi !== null && g.freshness.status !== 'outdated' && g.freshness.status !== 'missing',
  );

  const recommendedGround =
    grounds.find((g) => g.ground.groundId === recommendation.recommendedGroundId) ?? null;

  const targetHourly =
    recommendedGround?.hourlyTrend ??
    reliableGrounds[0]?.hourlyTrend ??
    grounds[0]?.hourlyTrend ??
    [];
  const trend = analyzeForecastTrend(targetHourly);
  const hasUsableForecast = trend.validCount >= 2;

  let overallStatus: BriefingOverallStatus;
  if (reliableGrounds.length === 0) {
    overallStatus = 'Insufficient Data';
  } else if (recommendation.unsuitable) {
    overallStatus = 'Unsuitable';
  } else if (
    recommendation.effectiveAqi !== null &&
    recommendation.effectiveAqi <= 100 &&
    recommendation.confidence !== 'Low'
  ) {
    overallStatus = 'Favourable';
  } else {
    overallStatus = 'Caution';
  }

  const windowAvailable = !recommendation.unsuitable && recommendation.recommendedSlotId !== null;
  const slotBounds =
    windowAvailable && recommendation.recommendedSlotId
      ? SLOT_TIME_RANGES[recommendation.recommendedSlotId] ?? null
      : null;

  const sources = Array.from(
    new Set(grounds.map((g) => g.current.source).filter((s) => s.trim().length > 0)),
  );
  if (weather?.source) {
    sources.push(weather.source);
  }

  const limitations: string[] = [];
  const missingGrounds = grounds.filter(
    (g) => g.freshness.status === 'missing' || g.current.aqi === null,
  );
  if (missingGrounds.length > 0) {
    limitations.push(
      `Missing current AQI readings for ${missingGrounds.map((g) => g.ground.name).join(', ')}.`,
    );
  }
  const outdatedGrounds = grounds.filter((g) => g.freshness.status === 'outdated');
  if (outdatedGrounds.length > 0) {
    limitations.push(
      `Outdated station readings (>3 hours old) excluded for ${outdatedGrounds.map((g) => g.ground.name).join(', ')}.`,
    );
  }
  const distantGrounds = grounds.filter((g) => g.proximity === 'distant');
  if (distantGrounds.length > 0) {
    limitations.push(
      `Distant monitoring stations (>7 km) reduce local accuracy for ${distantGrounds.map((g) => `${g.ground.name} (${g.distanceKm.toFixed(1)} km)`).join(', ')}.`,
    );
  }
  if (!hasUsableForecast) {
    limitations.push(
      'Hourly forecast data is missing or incomplete; time-window comparisons rely on available observations only.',
    );
  }
  if (grounds.some((g) => g.current.isDemo)) {
    limitations.push('Demo scenario readings are active; do not use demo data for real practice decisions.');
  }
  if (!weather) {
    limitations.push('Live wind and temperature weather telemetry is unavailable in this snapshot.');
  }

  const otherGroundNotes = grounds
    .filter((g) => g.ground.groundId !== recommendation.recommendedGroundId)
    .map((g) => {
      if (g.freshness.status === 'outdated') {
        return `${g.ground.name} was discounted because its sensor reading is outdated (${g.freshness.label})`;
      }
      if (g.freshness.status === 'missing' || g.current.aqi === null) {
        return `${g.ground.name} has missing station data`;
      }
      if (g.proximity === 'distant') {
        return `${g.ground.name} relies on a distant station (${g.distanceKm.toFixed(1)} km away)`;
      }
      return `${g.ground.name} carries a higher combined risk score (${g.riskScore})`;
    });

  const alternativesNote =
    otherGroundNotes.length > 0
      ? `${otherGroundNotes.join('; ')}.`
      : 'No alternative campus grounds were available for comparison.';

  return {
    overallStatus,
    trendDirection: trend.direction,
    hasUsableForecast,
    windowAvailable,
    windowStart: slotBounds?.start ?? null,
    windowEnd: slotBounds?.end ?? null,
    windowLabel: windowAvailable ? recommendation.recommendedSlotLabel : null,
    windowConfidence: recommendation.confidence,
    recommendedGroundName: windowAvailable ? recommendation.recommendedGroundName : null,
    recommendedGround,
    freshnessLabel: formatFreshnessSummary(grounds),
    overallConfidence: recommendation.confidence,
    sources,
    latestObservationAt: getLatestObservationIso(grounds),
    limitations,
    alternativesNote,
  };
}

export function buildDeterministicBriefing(evaluation: DashboardEvaluation): CaptainBriefing {
  const ctx = deriveAuthoritativeContext(evaluation);
  const { recommendation } = evaluation;

  const trendPhrase =
    ctx.trendDirection === 'improving'
      ? 'Available hourly forecasts indicate pollution levels easing later in the day.'
      : ctx.trendDirection === 'worsening'
        ? 'Available hourly forecasts indicate pollution levels worsening later in the day.'
        : ctx.trendDirection === 'steady'
          ? 'Available hourly forecasts indicate relatively steady pollution across the day.'
          : 'Reliable hourly forecast data is unavailable to confirm whether conditions are improving or worsening.';

  const weatherNote =
    evaluation.weather &&
    evaluation.weather.temperatureC !== null &&
    evaluation.weather.windSpeedKmh !== null
      ? ` Observed weather is ${evaluation.weather.temperatureC}°C with ${evaluation.weather.windSpeedKmh} km/h wind.`
      : '';

  let summary: string;
  let windowReason: string;
  let groundReason: string;
  let captainSummary: string;
  const safetyAdvisory: string[] = [];

  if (ctx.overallStatus === 'Insufficient Data') {
    summary = `Current monitoring-station observations are missing or outdated across all tracked Delhi NCR grounds. ${trendPhrase}`;
    windowReason =
      'No outdoor practice window can be recommended because no ground has a fresh monitoring-station reading.';
    groundReason =
      'No ground is recommended until fresh readings arrive; outdated readings are never treated as safe.';
    safetyAdvisory.push(
      'Do not schedule high-intensity outdoor drills based on missing or outdated air-quality data.',
      'Wait for refreshed station observations or move cricket practice to an indoor facility.',
      PUBLIC_HEALTH_FALLBACK_LINE,
    );
    captainSummary =
      'Hold outdoor practice for now. All nearby stations are missing or outdated (>3 hours old), so verify live observations before bringing the squad outdoors.';
  } else if (ctx.overallStatus === 'Unsuitable') {
    const bestAqi = recommendation.effectiveAqi ?? 'elevated';
    summary = `Winter smog levels exceed AQI 200 across all reliable grounds and forecast windows (lowest-risk window is AQI ${bestAqi}, ${recommendation.category}). ${trendPhrase}${weatherNote}`;
    windowReason =
      'No suitable outdoor practice window is available today because every reliable time slot stays in the Poor, Very Poor, or Severe CPCB NAQI band (> 200).';
    groundReason =
      'No outdoor ground is recommended while CPCB NAQI stays above 200 (Poor to Severe).';
    safetyAdvisory.push(
      'Move practice indoors (indoor nets, technical drills, or video review) or postpone outdoor conditioning.',
      'Avoid sustained cardiovascular exertion outdoors while AQI remains above 200.',
      PUBLIC_HEALTH_FALLBACK_LINE,
    );
    captainSummary = `Do not hold outdoor cricket practice today. Even the lowest-risk reliable window reaches AQI ${bestAqi} (${recommendation.category}); shift the squad indoors and monitor updates.`;
  } else {
    const groundName = ctx.recommendedGroundName ?? 'the top-ranked ground';
    const slotText =
      ctx.windowStart && ctx.windowEnd
        ? `${ctx.windowStart} to ${ctx.windowEnd}`
        : ctx.windowLabel ?? 'the selected slot';
    const distanceInfo = ctx.recommendedGround
      ? `${ctx.recommendedGround.distanceKm.toFixed(1)} km from ${ctx.recommendedGround.station.name}`
      : 'supported by fresh station data';

    summary = `Current conditions require attention (${recommendation.category}, forecast window AQI ${recommendation.effectiveAqi} at ${groundName}). ${trendPhrase}${weatherNote}`;
    windowReason =
      recommendation.rationale[0] ??
      `Forecast levels are comparatively lower during ${slotText} with ${ctx.windowConfidence} confidence.`;
    groundReason = `${groundName} is the best-supported option (${distanceInfo}, ${ctx.recommendedGround?.freshness.label.toLowerCase() ?? 'fresh'}, ${ctx.windowConfidence} confidence).`;

    if (recommendation.effectiveAqi !== null && recommendation.effectiveAqi > 100) {
      safetyAdvisory.push(
        `Window forecast is in the ${recommendation.category} band (AQI ${recommendation.effectiveAqi}); shorten continuous sprint drills and rotate bowlers frequently.`,
      );
    }
    if (ctx.windowConfidence !== 'High') {
      safetyAdvisory.push(
        `Data confidence is ${ctx.windowConfidence} due to sensor distance or aging data; treat forecast figures as estimates rather than exact pitch-side readings.`,
      );
    }
    safetyAdvisory.push(
      'Check the latest monitoring-station observations 30 minutes before warm-up and watch players for coughing or shortness of breath.',
      PUBLIC_HEALTH_FALLBACK_LINE,
    );
    captainSummary = `Plan cautious practice at ${groundName} between ${slotText} (forecast AQI ${recommendation.effectiveAqi}, ${recommendation.category}, ${ctx.windowConfidence} confidence). Keep exertion controlled and recheck live station data before starting.`;
  }

  return {
    title: "AI Captain's Briefing",
    overall_status: ctx.overallStatus,
    summary: sanitizeText(summary),
    trend_direction: ctx.trendDirection,
    best_practice_window: {
      available: ctx.windowAvailable,
      start: ctx.windowStart,
      end: ctx.windowEnd,
      slot_label: ctx.windowLabel,
      reason: sanitizeText(windowReason),
      confidence: ctx.windowConfidence,
    },
    recommended_ground: {
      name: ctx.recommendedGroundName,
      reason: sanitizeText(groundReason),
      alternatives_note: sanitizeText(ctx.alternativesNote),
    },
    safety_advisory: safetyAdvisory.map((line) => sanitizeText(line, 240)),
    data_quality: {
      freshness: ctx.freshnessLabel,
      confidence: ctx.overallConfidence,
      sources: ctx.sources,
      latest_observation_at: ctx.latestObservationAt,
      limitations: ctx.limitations,
    },
    captain_summary: sanitizeText(captainSummary),
  };
}

function buildCacheKey(evaluation: DashboardEvaluation, hasApiKey: boolean): string {
  const payload = {
    hasApiKey,
    evaluatedAt: evaluation.evaluatedAt,
    recommendation: {
      unsuitable: evaluation.recommendation.unsuitable,
      groundId: evaluation.recommendation.recommendedGroundId,
      slotId: evaluation.recommendation.recommendedSlotId,
      aqi: evaluation.recommendation.effectiveAqi,
      confidence: evaluation.recommendation.confidence,
    },
    grounds: evaluation.grounds.map((g) => ({
      id: g.ground.groundId,
      aqi: g.current.aqi,
      pm25: g.current.pm25,
      pm10: g.current.pm10,
      reportedAt: g.current.reportedAt,
      freshness: g.freshness.status,
      distanceKm: g.distanceKm,
      isDemo: g.current.isDemo,
      hourlyLen: g.hourlyTrend.length,
    })),
    weather: evaluation.weather ?? null,
  };
  return createHash('sha256').update(JSON.stringify(payload)).digest('hex');
}

function buildCompactPrompt(evaluation: DashboardEvaluation, ctx: AuthoritativeContext): string {
  const compactPayload = {
    overall_status: ctx.overallStatus,
    trend_direction: ctx.trendDirection,
    has_usable_forecast: ctx.hasUsableForecast,
    recommendation: {
      unsuitable: evaluation.recommendation.unsuitable,
      recommended_ground: ctx.recommendedGroundName,
      window_start: ctx.windowStart,
      window_end: ctx.windowEnd,
      slot_label: ctx.windowLabel,
      effective_aqi: evaluation.recommendation.effectiveAqi,
      category: evaluation.recommendation.category,
      confidence: ctx.overallConfidence,
      rationale: evaluation.recommendation.rationale,
      safety_warnings: evaluation.recommendation.safetyWarnings,
    },
    grounds: evaluation.grounds.map((g) => ({
      ground: g.ground.name,
      station: g.station.name,
      distance_km: g.distanceKm,
      proximity: g.proximity,
      current_aqi: g.current.aqi,
      pm25: g.current.pm25,
      pm10: g.current.pm10,
      category: g.current.category,
      reported_at: g.current.reportedAt,
      freshness: g.freshness.status,
      freshness_label: g.freshness.label,
      confidence: g.confidence,
      risk_score: g.riskScore,
      is_demo: g.current.isDemo,
    })),
    weather: evaluation.weather ?? null,
    limitations: ctx.limitations,
  };

  return [
    'You are advising a college cricket captain in Delhi NCR during winter smog.',
    'Explain the authoritative calculation below in clear, cautious English. Return ONLY valid JSON with no markdown fences.',
    'STRICT RULES:',
    '1. Never invent AQI, PM2.5, PM10, weather, or timestamp values.',
    '2. Never confuse forecast values with live station observations.',
    '3. Never claim outdoor practice is completely safe or zero risk.',
    '4. Never override the recommended_ground, window_start/end, or unsuitable flag.',
    '5. Never use em dash characters.',
    '6. Include cautious public-health guidance in safety_advisory.',
    'JSON schema to return:',
    '{"summary":"string","best_practice_window":{"reason":"string"},"recommended_ground":{"reason":"string","alternatives_note":"string"},"safety_advisory":["string"],"captain_summary":"string"}',
    'Authoritative input:',
    JSON.stringify(compactPayload),
  ].join('\n');
}

function stripJsonFences(raw: string): string {
  const trimmed = raw.trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  return fenced ? fenced[1].trim() : trimmed;
}

function parseAndMergeAiResponse(
  rawText: string,
  fallback: CaptainBriefing,
  ctx: AuthoritativeContext,
): CaptainBriefing | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stripJsonFences(rawText));
  } catch {
    return null;
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return null;
  }

  const obj = parsed as Record<string, unknown>;
  const summary = typeof obj.summary === 'string' ? sanitizeText(obj.summary) : '';
  const captainSummary =
    typeof obj.captain_summary === 'string' ? sanitizeText(obj.captain_summary) : '';

  const rawWindow =
    obj.best_practice_window && typeof obj.best_practice_window === 'object'
      ? (obj.best_practice_window as Record<string, unknown>)
      : null;
  const windowReason =
    rawWindow && typeof rawWindow.reason === 'string' ? sanitizeText(rawWindow.reason) : '';

  const rawGround =
    obj.recommended_ground && typeof obj.recommended_ground === 'object'
      ? (obj.recommended_ground as Record<string, unknown>)
      : null;
  const groundReason =
    rawGround && typeof rawGround.reason === 'string' ? sanitizeText(rawGround.reason) : '';
  const alternativesNote =
    rawGround && typeof rawGround.alternatives_note === 'string'
      ? sanitizeText(rawGround.alternatives_note)
      : fallback.recommended_ground.alternatives_note;

  if (!summary || !captainSummary || !windowReason || !groundReason) {
    return null;
  }

  if (containsAbsoluteSafetyClaim(summary) || containsAbsoluteSafetyClaim(captainSummary)) {
    return null;
  }

  const rawAdvisory = Array.isArray(obj.safety_advisory) ? obj.safety_advisory : [];
  const filteredAdvisory = rawAdvisory
    .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    .map((item) => sanitizeText(item, 240))
    .filter((item) => !containsAbsoluteSafetyClaim(item));

  if (filteredAdvisory.length < 2) {
    for (const fallbackLine of fallback.safety_advisory) {
      if (!filteredAdvisory.includes(fallbackLine)) {
        filteredAdvisory.push(fallbackLine);
      }
      if (filteredAdvisory.length >= 2) break;
    }
  }
  if (!filteredAdvisory.some((item) => item.toLowerCase().includes('public-health') || item.toLowerCase().includes('public health'))) {
    filteredAdvisory.push(PUBLIC_HEALTH_FALLBACK_LINE);
  }

  // Lock factual fields to the deterministic engine so AI explains decisions without altering truth.
  return {
    title: "AI Captain's Briefing",
    overall_status: ctx.overallStatus,
    summary,
    trend_direction: ctx.trendDirection,
    best_practice_window: {
      available: ctx.windowAvailable,
      start: ctx.windowStart,
      end: ctx.windowEnd,
      slot_label: ctx.windowLabel,
      reason: windowReason,
      confidence: ctx.windowConfidence,
    },
    recommended_ground: {
      name: ctx.recommendedGroundName,
      reason: groundReason,
      alternatives_note: alternativesNote,
    },
    safety_advisory: filteredAdvisory.slice(0, 5),
    data_quality: fallback.data_quality,
    captain_summary: captainSummary,
  };
}

async function runWithTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`AI request timed out after ${timeoutMs}ms`));
    }, timeoutMs);
  });

  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

export async function generateCaptainAdvisory(
  evaluation: DashboardEvaluation,
  apiKeyOrOptions?: string | GenerateAdvisoryOptions,
): Promise<AdvisoryResult> {
  const options: GenerateAdvisoryOptions =
    typeof apiKeyOrOptions === 'string' ? { apiKey: apiKeyOrOptions } : apiKeyOrOptions ?? {};

  const apiKey = (options.apiKey !== undefined ? options.apiKey : process.env.GEMINI_API_KEY)?.trim();
  const cache = options.cache ?? defaultCache;
  const logger = options.logger ?? defaultLogger;
  const timeoutMs = options.timeoutMs ?? 8000;
  const nowIso = options.now ? options.now() : new Date().toISOString();
  const nowMs = Date.parse(nowIso) || Date.now();

  const cacheKey = buildCacheKey(evaluation, Boolean(apiKey));
  if (!options.forceRefresh) {
    const cached = cache.get(cacheKey, nowMs);
    if (cached) {
      logger.info('briefing_cache_hit', { source: cached.source, modelUsed: cached.modelUsed });
      return { ...cached, cached: true };
    }
  }

  const ctx = deriveAuthoritativeContext(evaluation);
  const deterministicBriefing = buildDeterministicBriefing(evaluation);

  if (!apiKey) {
    const fallbackResult: AdvisoryResult = {
      advisory: deterministicBriefing.captain_summary,
      briefing: deterministicBriefing,
      modelUsed: 'deterministic-rules-v1',
      source: 'deterministic',
      generatedAt: nowIso,
      cached: false,
      fallbackReason: 'GEMINI_API_KEY not configured on backend; using deterministic briefing.',
    };
    cache.set(cacheKey, fallbackResult, nowMs);
    logger.info('briefing_deterministic_no_key', { overallStatus: ctx.overallStatus });
    return fallbackResult;
  }

  const prompt = buildCompactPrompt(evaluation, ctx);
  const aiGenerator: AiGeneratorFn =
    options.aiGenerator ??
    (async (model: string, contents: string) => {
      const ai = new GoogleGenAI({ apiKey });
      const response = await ai.models.generateContent({
        model,
        contents,
        config: {
          responseMimeType: 'application/json',
        },
      });
      return response.text ?? '';
    });

  let lastFailureReason = 'AI model did not return a valid briefing.';
  for (const model of GEMINI_FAILOVER_MODELS) {
    const startMs = Date.now();
    try {
      const rawText = await runWithTimeout(aiGenerator(model, prompt), timeoutMs);
      const validated = parseAndMergeAiResponse(rawText, deterministicBriefing, ctx);
      if (validated) {
        const result: AdvisoryResult = {
          advisory: validated.captain_summary,
          briefing: validated,
          modelUsed: model,
          source: 'gemini',
          generatedAt: nowIso,
          cached: false,
        };
        cache.set(cacheKey, result, nowMs);
        logger.info('briefing_generated_gemini', {
          modelUsed: model,
          latencyMs: Date.now() - startMs,
          overallStatus: validated.overall_status,
        });
        return result;
      }
      lastFailureReason = `Model ${model} returned invalid or unsafe briefing JSON.`;
      logger.warn('briefing_invalid_ai_json', { model, latencyMs: Date.now() - startMs });
    } catch (err) {
      lastFailureReason = err instanceof Error ? err.message : 'AI provider error.';
      logger.warn('briefing_model_error', {
        model,
        latencyMs: Date.now() - startMs,
        reason: lastFailureReason,
      });
    }
  }

  const fallbackResult: AdvisoryResult = {
    advisory: deterministicBriefing.captain_summary,
    briefing: deterministicBriefing,
    modelUsed: 'deterministic-rules-v1',
    source: 'deterministic',
    generatedAt: nowIso,
    cached: false,
    fallbackReason: `AI briefing unavailable (${lastFailureReason}); showing deterministic briefing.`,
  };
  cache.set(cacheKey, fallbackResult, nowMs);
  logger.warn('briefing_fallback_used', { reason: lastFailureReason });
  return fallbackResult;
}
