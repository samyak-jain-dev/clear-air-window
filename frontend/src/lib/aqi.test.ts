import { describe, expect, it } from 'vitest';
import {
  formatHourLabel,
  formatPollutant,
  formatSpatialPointsSummary,
  getAqiBadgeStyle,
  getAqiCategoryGuidance,
  getObservationBadgeStyle,
} from './aqi';
import type { HeatmapPoint } from '../types/dashboard';

describe('frontend AQI and data-transparency helpers', () => {
  it('returns distinct CSS token pairs for all 6 CPCB NAQI categories', () => {
    const categories = ['Good', 'Satisfactory', 'Moderate', 'Poor', 'Very Poor', 'Severe'] as const;
    const backgrounds = new Set(categories.map((c) => getAqiBadgeStyle(c).bg));
    expect(backgrounds.size).toBe(6);
    expect(getAqiCategoryGuidance('Satisfactory')).toContain('51-100');
    expect(getAqiCategoryGuidance('Severe')).toContain('401-500');
  });

  it('distinguishes physical stations, model estimates, and demo observations', () => {
    const station = getObservationBadgeStyle('physical_station');
    const model = getObservationBadgeStyle('model_estimate');
    const demo = getObservationBadgeStyle('demo');

    expect(station.bg).not.toBe(model.bg);
    expect(demo.bg).not.toBe(station.bg);
  });

  it('formats pollutants and IST hour labels cleanly', () => {
    expect(formatPollutant(145)).toBe('145 µg/m³');
    expect(formatPollutant(null)).toBe('N/A');
    expect(formatHourLabel('2026-12-20T06:00:00+05:30')).toBe('6 AM');
    expect(formatHourLabel('2026-12-20T14:00:00+05:30')).toBe('2 PM');
  });

  it('never labels model-estimated or demo heatmap points as measured points', () => {
    const modelPoint = {
      observationType: 'model_estimate',
    } as HeatmapPoint;
    const stationPoint = {
      observationType: 'physical_station',
    } as HeatmapPoint;

    const modelSummary = formatSpatialPointsSummary([modelPoint, modelPoint], false);
    expect(modelSummary.toLowerCase()).not.toContain('measured');
    expect(modelSummary).toContain('model-estimated');

    const demoSummary = formatSpatialPointsSummary([modelPoint], true);
    expect(demoSummary.toLowerCase()).not.toContain('measured');
    expect(demoSummary.toLowerCase()).toContain('simulated');

    const mixedSummary = formatSpatialPointsSummary([stationPoint, modelPoint], false);
    expect(mixedSummary).toContain('1 physical station');
    expect(mixedSummary).toContain('1 model-estimated');
  });

  it('supports US EPA categories cleanly when WAQI fallback is active', () => {
    expect(getAqiCategoryGuidance('Unhealthy')).toContain('US EPA');
    expect(getAqiCategoryGuidance('Hazardous')).toContain('US EPA');
    expect(getAqiBadgeStyle('Unhealthy').fg).toBe('var(--aqi-vpoor-fg)');
  });
});
