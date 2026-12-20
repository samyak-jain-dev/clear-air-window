import { describe, expect, it, vi } from 'vitest';
import {
  buildDemoSevereScenario,
  buildDemoStaleScenario,
  DELHI_GROUNDS,
  DELHI_STATIONS,
} from '../data/delhiCampus.js';
import { evaluateGroundsAndWindows } from '../domain/scoring.js';
import {
  createInitialAlertState,
  dispatchAlertsToSns,
  evaluateAirQualityAlerts,
} from './alertService.js';
import type { AlertNotifier } from './snsNotifier.js';

const NOW = '2026-12-20T09:00:00+05:30';

describe('Smart Notification & Alert Engine', () => {
  it('triggers threshold_exceeded alerts and suppresses duplicate alerts within cooldown', () => {
    const severeEval = evaluateGroundsAndWindows(
      DELHI_GROUNDS,
      DELHI_STATIONS,
      buildDemoSevereScenario(NOW),
      NOW,
    );

    const initial = createInitialAlertState();
    const first = evaluateAirQualityAlerts(severeEval, initial, NOW);

    const thresholdAlerts = first.newlyTriggered.filter((a) => a.type === 'threshold_exceeded');
    expect(thresholdAlerts.length).toBeGreaterThanOrEqual(2);

    // Re-evaluating 15 minutes later inside 60-minute cooldown must produce zero duplicates.
    const fifteenMinLater = '2026-12-20T09:15:00+05:30';
    const second = evaluateAirQualityAlerts(severeEval, first.state, fifteenMinLater);
    expect(second.newlyTriggered).toHaveLength(0);

    // After cooldown expires (65 min later), threshold alert may trigger again.
    const afterCooldown = '2026-12-20T10:05:00+05:30';
    const third = evaluateAirQualityAlerts(severeEval, second.state, afterCooldown);
    expect(third.newlyTriggered.length).toBeGreaterThanOrEqual(2);
  });

  it('notifies when an unsafe practice slot becomes safer and when a safer slot turns unsafe', () => {
    const severeEval = evaluateGroundsAndWindows(
      DELHI_GROUNDS,
      DELHI_STATIONS,
      buildDemoSevereScenario(NOW),
      NOW,
    );
    const playableEval = evaluateGroundsAndWindows(
      DELHI_GROUNDS,
      DELHI_STATIONS,
      buildDemoStaleScenario(NOW),
      NOW,
    );

    const step1 = evaluateAirQualityAlerts(severeEval, createInitialAlertState(), NOW);
    const step2 = evaluateAirQualityAlerts(playableEval, step1.state, '2026-12-20T10:00:00+05:30');

    expect(step2.newlyTriggered.some((a) => a.type === 'slot_safety_changed' && a.severity === 'info')).toBe(true);

    const step3 = evaluateAirQualityAlerts(severeEval, step2.state, '2026-12-20T11:30:00+05:30');
    expect(step3.newlyTriggered.some((a) => a.type === 'slot_safety_changed' && a.severity === 'critical')).toBe(true);
  });

  it('triggers rapid_worsening alert when AQI jumps sharply over 2 hours', () => {
    const bundles = buildDemoStaleScenario(NOW);
    bundles['station-rk-puram'].hourly = [
      { timestamp: '2026-12-20T07:00:00+05:30', aqi: 120, pm25: 60, pm10: 100, isForecast: false },
      { timestamp: '2026-12-20T08:00:00+05:30', aqi: 155, pm25: 76, pm10: 130, isForecast: false },
      { timestamp: '2026-12-20T09:00:00+05:30', aqi: 185, pm25: 88, pm10: 165, isForecast: false },
    ];
    const evalWithSpike = evaluateGroundsAndWindows(DELHI_GROUNDS, DELHI_STATIONS, bundles, NOW);

    const result = evaluateAirQualityAlerts(evalWithSpike, createInitialAlertState(), NOW);
    expect(result.newlyTriggered.some((a) => a.type === 'rapid_worsening')).toBe(true);
  });

  it('publishes newly triggered alerts via AWS SNS notifier only when emailEnabled is true and marks in_app+sns on success', async () => {
    const severeEval = evaluateGroundsAndWindows(
      DELHI_GROUNDS,
      DELHI_STATIONS,
      buildDemoSevereScenario(NOW),
      NOW,
    );
    const initial = createInitialAlertState();
    initial.preferences.emailEnabled = true;
    initial.preferences.emailAddress = 'captain@college.edu';

    const evaluated = evaluateAirQualityAlerts(severeEval, initial, NOW);
    const publishAlert = vi.fn().mockResolvedValue(true);
    const subscribeEmail = vi.fn().mockResolvedValue({
      subscribed: true,
      pendingConfirmation: true,
      message: 'Confirmation email sent.',
    });
    const notifier: AlertNotifier = { publishAlert, subscribeEmail };

    const deliveredCount = await dispatchAlertsToSns(
      evaluated.newlyTriggered,
      evaluated.state.preferences,
      notifier,
    );

    expect(publishAlert).toHaveBeenCalledTimes(evaluated.newlyTriggered.length);
    expect(deliveredCount).toBe(evaluated.newlyTriggered.length);
    expect(evaluated.newlyTriggered.every((a) => a.deliveryChannel === 'in_app+sns')).toBe(true);

    // If SNS publish fails, deliveryChannel stays honest as in_app.
    const failingNotifier: AlertNotifier = {
      publishAlert: vi.fn().mockResolvedValue(false),
      subscribeEmail,
    };
    const evaluated2 = evaluateAirQualityAlerts(severeEval, initial, NOW);
    const failedDelivered = await dispatchAlertsToSns(
      evaluated2.newlyTriggered,
      evaluated2.state.preferences,
      failingNotifier,
    );
    expect(failedDelivered).toBe(0);
    expect(evaluated2.newlyTriggered.every((a) => a.deliveryChannel === 'in_app')).toBe(true);
  });
});
