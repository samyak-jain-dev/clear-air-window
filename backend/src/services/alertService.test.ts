import { describe, expect, it } from 'vitest';
import {
  buildDemoSevereScenario,
  buildDemoStaleScenario,
  DELHI_GROUNDS,
  DELHI_STATIONS,
} from '../data/delhiCampus.js';
import { evaluateGroundsAndWindows } from '../domain/scoring.js';
import { createInitialAlertState, evaluateAirQualityAlerts } from './alertService.js';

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
});
