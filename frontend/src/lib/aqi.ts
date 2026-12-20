import type {
  AqiCategory,
  ConfidenceLevel,
  FreshnessStatus,
  ObservationType,
} from '../types/dashboard';

export interface BadgeColors {
  fg: string;
  bg: string;
}

export function getAqiBadgeStyle(category: AqiCategory | 'Unavailable'): BadgeColors {
  switch (category) {
    case 'Good':
      return { fg: 'var(--aqi-good-fg)', bg: 'var(--aqi-good-bg)' };
    case 'Satisfactory':
      return { fg: 'var(--aqi-sat-fg)', bg: 'var(--aqi-sat-bg)' };
    case 'Moderate':
      return { fg: 'var(--aqi-mod-fg)', bg: 'var(--aqi-mod-bg)' };
    case 'Poor':
      return { fg: 'var(--aqi-poor-fg)', bg: 'var(--aqi-poor-bg)' };
    case 'Very Poor':
      return { fg: 'var(--aqi-vpoor-fg)', bg: 'var(--aqi-vpoor-bg)' };
    case 'Severe':
      return { fg: 'var(--aqi-severe-fg)', bg: 'var(--aqi-severe-bg)' };
    default:
      return { fg: 'var(--aqi-unavail-fg)', bg: 'var(--aqi-unavail-bg)' };
  }
}

export function getAqiCategoryGuidance(category: AqiCategory | 'Unavailable'): string {
  switch (category) {
    case 'Good':
      return '0-50 CPCB NAQI: Minimal impact. Standard outdoor cricket practice.';
    case 'Satisfactory':
      return '51-100 CPCB NAQI: Minor breathing discomfort for sensitive players.';
    case 'Moderate':
      return '101-200 CPCB NAQI: Limit prolonged sprints; monitor asthma-prone players.';
    case 'Poor':
      return '201-300 CPCB NAQI: Breathing discomfort on prolonged exposure; prefer indoor drills.';
    case 'Very Poor':
      return '301-400 CPCB NAQI: Respiratory illness risk; outdoor practice not advised.';
    case 'Severe':
      return '401-500 CPCB NAQI: Affects even healthy athletes; cancel outdoor activity.';
    default:
      return 'No reliable AQI reading available; do not assume safe outdoor air.';
  }
}

export function getObservationBadgeStyle(type: ObservationType): BadgeColors {
  if (type === 'physical_station') {
    return { fg: 'var(--aqi-good-fg)', bg: 'var(--aqi-good-bg)' };
  }
  if (type === 'demo') {
    return { fg: 'var(--aqi-mod-fg)', bg: 'var(--aqi-mod-bg)' };
  }
  return { fg: 'var(--ink-primary)', bg: 'var(--bg-subtle)' };
}

export function getConfidenceStyle(confidence: ConfidenceLevel): BadgeColors {
  if (confidence === 'High') {
    return { fg: 'var(--aqi-good-fg)', bg: 'var(--aqi-good-bg)' };
  }
  if (confidence === 'Medium') {
    return { fg: 'var(--aqi-mod-fg)', bg: 'var(--aqi-mod-bg)' };
  }
  return { fg: 'var(--aqi-vpoor-fg)', bg: 'var(--aqi-vpoor-bg)' };
}

export function getFreshnessStyle(status: FreshnessStatus): BadgeColors {
  if (status === 'fresh') {
    return { fg: 'var(--aqi-good-fg)', bg: 'var(--aqi-good-bg)' };
  }
  if (status === 'aging') {
    return { fg: 'var(--aqi-mod-fg)', bg: 'var(--aqi-mod-bg)' };
  }
  return { fg: 'var(--aqi-vpoor-fg)', bg: 'var(--aqi-vpoor-bg)' };
}

export function formatTimestamp(iso: string | null): string {
  if (!iso) return 'Not reported';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Unknown time';

  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    timeZone: 'Asia/Kolkata',
  }).format(date);
}

export function formatHourLabel(iso: string): string {
  const match = /T(\d{2}):/.exec(iso);
  if (!match) return iso;
  const hour = Number(match[1]);
  if (hour === 0) return '12 AM';
  if (hour === 12) return '12 PM';
  return hour > 12 ? `${hour - 12} PM` : `${hour} AM`;
}

export function formatPollutant(value: number | null, unit = 'µg/m³'): string {
  if (value === null || !Number.isFinite(value)) return 'N/A';
  return `${value} ${unit}`;
}
