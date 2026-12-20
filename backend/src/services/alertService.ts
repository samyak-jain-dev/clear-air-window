import { randomUUID } from 'node:crypto';
import type {
  AirQualityAlert,
  AlertPreferences,
  DashboardEvaluation,
  GroundEvaluation,
} from '../types.js';
import type { AlertNotifier } from './snsNotifier.js';

export interface AlertStoreState {
  preferences: AlertPreferences;
  alerts: AirQualityAlert[];
  lastEvaluationSnapshot: {
    evaluatedAt: string;
    unsuitable: boolean;
    recommendedGroundId: string | null;
    recommendedSlotId: string | null;
  } | null;
}

export const DEFAULT_ALERT_PREFERENCES: AlertPreferences = {
  aqiThreshold: 200,
  rapidSpikeDelta: 40,
  notifySlotChanges: true,
  emailEnabled: false,
  emailAddress: '',
  cooldownMinutes: 60,
};

export function createInitialAlertState(): AlertStoreState {
  return {
    preferences: { ...DEFAULT_ALERT_PREFERENCES },
    alerts: [],
    lastEvaluationSnapshot: null,
  };
}

function isDuplicateWithinCooldown(
  existingAlerts: AirQualityAlert[],
  dedupeKey: string,
  nowMs: number,
  cooldownMinutes: number,
): boolean {
  const cooldownMs = cooldownMinutes * 60_000;
  return existingAlerts.some((alert) => {
    if (alert.dedupeKey !== dedupeKey) return false;
    const triggeredMs = Date.parse(alert.triggeredAt);
    return !Number.isNaN(triggeredMs) && nowMs - triggeredMs < cooldownMs;
  });
}

function detectRapidWorsening(
  ground: GroundEvaluation,
  spikeDelta: number,
): { delta: number; fromAqi: number; toAqi: number } | null {
  const valid = ground.hourlyTrend
    .filter((p) => !p.isForecast && typeof p.aqi === 'number' && Number.isFinite(p.aqi))
    .slice(-4);
  if (valid.length < 2) return null;

  const latest = valid[valid.length - 1].aqi as number;
  const earlierIdx = Math.max(0, valid.length - 3);
  const earlier = valid[earlierIdx].aqi as number;
  const delta = latest - earlier;

  if (delta >= spikeDelta) {
    return { delta: Math.round(delta), fromAqi: Math.round(earlier), toAqi: Math.round(latest) };
  }
  return null;
}

export interface AlertEvaluationOutput {
  state: AlertStoreState;
  newlyTriggered: AirQualityAlert[];
}

export function evaluateAirQualityAlerts(
  evaluation: DashboardEvaluation,
  currentState: AlertStoreState,
  nowIso: string,
): AlertEvaluationOutput {
  const prefs = currentState.preferences;
  const nowMs = Date.parse(nowIso) || Date.now();
  const existing = [...currentState.alerts];
  const newlyTriggered: AirQualityAlert[] = [];
  // Default honestly to in_app; only upgraded to in_app+sns after real SNS PublishCommand succeeds.
  const deliveryChannel: 'in_app' | 'in_app+sns' = 'in_app';

  const maybePush = (candidate: Omit<AirQualityAlert, 'alertId' | 'triggeredAt' | 'acknowledged' | 'deliveryChannel'>) => {
    if (isDuplicateWithinCooldown(existing, candidate.dedupeKey, nowMs, prefs.cooldownMinutes)) {
      return;
    }
    const alert: AirQualityAlert = {
      ...candidate,
      alertId: randomUUID(),
      triggeredAt: nowIso,
      acknowledged: false,
      deliveryChannel,
    };
    existing.unshift(alert);
    newlyTriggered.push(alert);
  };

  // 1. Threshold crossing alerts for fresh/aging grounds.
  for (const g of evaluation.grounds) {
    if (
      g.current.aqi === null ||
      g.freshness.status === 'outdated' ||
      g.freshness.status === 'missing'
    ) {
      continue;
    }
    if (g.current.aqi >= prefs.aqiThreshold) {
      const severity = g.current.aqi > 300 ? 'critical' : 'warning';
      maybePush({
        dedupeKey: `threshold:${g.ground.groundId}:${prefs.aqiThreshold}:${severity}`,
        type: 'threshold_exceeded',
        severity,
        title: `AQI threshold crossed at ${g.ground.name}`,
        message: `${g.ground.name} reached AQI ${g.current.aqi} (${g.current.category}), exceeding your ${prefs.aqiThreshold} AQI safety threshold (${g.current.observationTypeLabel}).`,
        groundId: g.ground.groundId,
        groundName: g.ground.name,
        aqi: g.current.aqi,
      });
    }

    // 2. Rapid worsening spike alerts.
    const spike = detectRapidWorsening(g, prefs.rapidSpikeDelta);
    if (spike) {
      maybePush({
        dedupeKey: `rapid_spike:${g.ground.groundId}`,
        type: 'rapid_worsening',
        severity: spike.toAqi > 200 ? 'critical' : 'warning',
        title: `Rapidly worsening smog near ${g.ground.name}`,
        message: `AQI climbed by +${spike.delta} points (from ${spike.fromAqi} to ${spike.toAqi}) over the last 2 hours near ${g.ground.name}.`,
        groundId: g.ground.groundId,
        groundName: g.ground.name,
        aqi: spike.toAqi,
      });
    }
  }

  // 3. Practice slot safety flip (earlier unsafe slot became safer or vice versa).
  const prev = currentState.lastEvaluationSnapshot;
  if (prefs.notifySlotChanges && prev) {
    if (prev.unsuitable && !evaluation.recommendation.unsuitable) {
      maybePush({
        dedupeKey: `slot_flip:opened:${evaluation.recommendation.recommendedGroundId ?? 'campus'}`,
        type: 'slot_safety_changed',
        severity: 'info',
        title: 'Safer practice window opened',
        message: `Conditions improved from unsuitable to playable: ${evaluation.recommendation.headline} (AQI ${evaluation.recommendation.effectiveAqi ?? 'N/A'}).`,
        groundId: evaluation.recommendation.recommendedGroundId,
        groundName: evaluation.recommendation.recommendedGroundName,
        aqi: evaluation.recommendation.effectiveAqi,
      });
    } else if (!prev.unsuitable && evaluation.recommendation.unsuitable) {
      maybePush({
        dedupeKey: 'slot_flip:closed:campus',
        type: 'slot_safety_changed',
        severity: 'critical',
        title: 'Previously safer practice window is now unsuitable',
        message: `Outdoor practice is no longer recommended: ${evaluation.recommendation.headline}. Move drills indoors.`,
        groundId: evaluation.recommendation.recommendedGroundId,
        groundName: evaluation.recommendation.recommendedGroundName,
        aqi: evaluation.recommendation.effectiveAqi,
      });
    }
  }

  // Retain the latest 50 alerts in chronological order.
  const trimmedAlerts = existing.slice(0, 50);

  return {
    state: {
      preferences: prefs,
      alerts: trimmedAlerts,
      lastEvaluationSnapshot: {
        evaluatedAt: evaluation.evaluatedAt,
        unsuitable: evaluation.recommendation.unsuitable,
        recommendedGroundId: evaluation.recommendation.recommendedGroundId,
        recommendedSlotId: evaluation.recommendation.recommendedSlotId,
      },
    },
    newlyTriggered,
  };
}

export async function dispatchAlertsToSns(
  alerts: AirQualityAlert[],
  preferences: AlertPreferences,
  notifier: AlertNotifier | null,
): Promise<number> {
  if (!notifier || !preferences.emailEnabled || alerts.length === 0) {
    return 0;
  }

  let delivered = 0;
  for (const alert of alerts) {
    const ok = await notifier.publishAlert(alert);
    if (ok) {
      alert.deliveryChannel = 'in_app+sns';
      delivered += 1;
    }
  }
  return delivered;
}
