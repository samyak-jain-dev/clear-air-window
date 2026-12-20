import { z } from 'zod';

export const MAX_REQUEST_BODY_BYTES = 65_536;

const DEFAULT_DEV_ORIGINS = ['http://localhost:5173', 'http://127.0.0.1:5173'];

export function buildCorsHeaders(
  requestOrigin: string | undefined,
  allowedOriginConfig = process.env.ALLOWED_ORIGIN,
): Record<string, string> {
  const configured = (allowedOriginConfig ?? '')
    .split(',')
    .map((o) => o.trim())
    .filter((o) => o.length > 0 && o !== '*');

  const allowedList =
    configured.length > 0
      ? configured
      : process.env.NODE_ENV === 'production'
        ? []
        : DEFAULT_DEV_ORIGINS;

  const matchedOrigin =
    requestOrigin && allowedList.includes(requestOrigin)
      ? requestOrigin
      : allowedList[0] ?? '';

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    Vary: 'Origin',
    'Access-Control-Allow-Methods': 'GET,POST,PUT,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  };

  if (matchedOrigin) {
    headers['Access-Control-Allow-Origin'] = matchedOrigin;
  }

  return headers;
}

export class SlidingWindowRateLimiter {
  private readonly hits = new Map<string, number[]>();
  private readonly maxRequests: number;
  private readonly windowMs: number;

  constructor(maxRequests = 60, windowMs = 60_000) {
    this.maxRequests = maxRequests;
    this.windowMs = windowMs;
  }

  check(clientId: string, nowMs = Date.now()): {
    allowed: boolean;
    remaining: number;
    retryAfterSeconds: number;
  } {
    const cutoff = nowMs - this.windowMs;
    const recent = (this.hits.get(clientId) ?? []).filter((ts) => ts > cutoff);

    if (recent.length >= this.maxRequests) {
      const oldest = recent[0];
      const retryAfterSeconds = Math.max(1, Math.ceil((oldest + this.windowMs - nowMs) / 1000));
      this.hits.set(clientId, recent);
      return { allowed: false, remaining: 0, retryAfterSeconds };
    }

    recent.push(nowMs);
    this.hits.set(clientId, recent);

    if (this.hits.size > 500) {
      const firstKey = this.hits.keys().next().value;
      if (firstKey !== undefined) this.hits.delete(firstKey);
    }

    return {
      allowed: true,
      remaining: Math.max(0, this.maxRequests - recent.length),
      retryAfterSeconds: 0,
    };
  }
}

export const dataModeSchema = z.enum(['live', 'demo_stale', 'demo_severe']).default('live');

export const forecastQuerySchema = z.object({
  mode: dataModeSchema,
  groundId: z.string().min(1).max(64).optional(),
  horizon: z
    .union([z.literal('24'), z.literal('48')])
    .optional()
    .transform((v) => (v === '24' ? 24 : 48) as 24 | 48),
});

export const analyticsQuerySchema = z.object({
  mode: dataModeSchema,
  range: z.enum(['daily', 'weekly']).default('daily'),
});

export const advisoryRequestSchema = z.object({
  forceRefresh: z.boolean().optional().default(false),
  evaluation: z.object({
    evaluatedAt: z.string().min(4).max(64),
    grounds: z.array(z.record(z.string(), z.unknown())).min(1).max(20),
    timeSlots: z.array(z.record(z.string(), z.unknown())).max(100),
    recommendation: z
      .object({
        unsuitable: z.boolean(),
        headline: z.string(),
      })
      .passthrough(),
    weather: z.record(z.string(), z.unknown()).nullable().optional(),
  }),
});

export const alertPreferencesSchema = z.object({
  aqiThreshold: z.number().int().min(50).max(450),
  rapidSpikeDelta: z.number().int().min(15).max(150),
  notifySlotChanges: z.boolean(),
  emailEnabled: z.boolean(),
  emailAddress: z
    .string()
    .max(120)
    .refine((val) => val === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val), {
      message: 'Enter a valid email address or leave empty.',
    }),
  cooldownMinutes: z.number().int().min(5).max(360).default(60),
});

export const acknowledgeAlertSchema = z.object({
  alertId: z.string().min(1).max(80).optional(),
  acknowledgeAll: z.boolean().optional(),
});
