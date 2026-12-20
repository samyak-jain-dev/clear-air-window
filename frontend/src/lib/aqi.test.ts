import { describe, expect, it } from 'vitest';
import {
  formatHourLabel,
  formatPollutant,
  getAqiBadgeStyle,
  getAqiCategoryGuidance,
  getObservationBadgeStyle,
} from './aqi';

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
});
