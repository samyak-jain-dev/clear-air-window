import type {
  AdvisoryResponse,
  AlertPreferences,
  AlertsResponse,
  DashboardResponse,
  DataMode,
  HeatmapResponse,
  HistoricalAnalyticsResponse,
  MlForecastResponse,
} from '../types/dashboard';

const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') ?? '';

function buildUrl(path: string): string {
  return API_BASE ? `${API_BASE}${path}` : path;
}

async function parseError(response: Response, fallback: string): Promise<string> {
  try {
    const parsed = (await response.json()) as { error?: string };
    if (parsed.error) return parsed.error;
  } catch {
    // Keep fallback status message when response body is non-JSON.
  }
  return `${fallback} (HTTP ${response.status}).`;
}

export async function fetchDashboard(mode: DataMode): Promise<DashboardResponse> {
  const response = await fetch(buildUrl(`/api/dashboard?mode=${encodeURIComponent(mode)}`));
  if (!response.ok) {
    throw new Error(await parseError(response, 'Dashboard request failed'));
  }
  return (await response.json()) as DashboardResponse;
}

export async function refreshLiveDashboard(): Promise<DashboardResponse> {
  const response = await fetch(buildUrl('/api/refresh'), { method: 'POST' });
  if (!response.ok) {
    throw new Error(await parseError(response, 'Refresh request failed'));
  }
  return (await response.json()) as DashboardResponse;
}

export async function fetchCaptainAdvisory(
  evaluation: DashboardResponse,
  options?: { forceRefresh?: boolean },
): Promise<AdvisoryResponse> {
  const response = await fetch(buildUrl('/api/advisory'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      evaluation,
      forceRefresh: Boolean(options?.forceRefresh),
    }),
  });
  if (!response.ok) {
    throw new Error(await parseError(response, 'Captain briefing request failed'));
  }
  return (await response.json()) as AdvisoryResponse;
}

export async function fetchMlForecast(
  groundId: string,
  horizonHours: 24 | 48,
  mode: DataMode,
): Promise<MlForecastResponse> {
  const params = new URLSearchParams({
    groundId,
    horizon: String(horizonHours),
    mode,
  });
  const response = await fetch(buildUrl(`/api/forecast?${params.toString()}`));
  if (!response.ok) {
    throw new Error(await parseError(response, 'ML forecast request failed'));
  }
  return (await response.json()) as MlForecastResponse;
}

export async function fetchHeatmap(mode: DataMode): Promise<HeatmapResponse> {
  const response = await fetch(buildUrl(`/api/heatmap?mode=${encodeURIComponent(mode)}`));
  if (!response.ok) {
    throw new Error(await parseError(response, 'Heatmap request failed'));
  }
  return (await response.json()) as HeatmapResponse;
}

export async function fetchHistoricalAnalytics(
  range: 'daily' | 'weekly',
  mode: DataMode,
): Promise<HistoricalAnalyticsResponse> {
  const params = new URLSearchParams({ range, mode });
  const response = await fetch(buildUrl(`/api/analytics?${params.toString()}`));
  if (!response.ok) {
    throw new Error(await parseError(response, 'Historical analytics request failed'));
  }
  return (await response.json()) as HistoricalAnalyticsResponse;
}

export async function fetchAlerts(): Promise<AlertsResponse> {
  const response = await fetch(buildUrl('/api/alerts'));
  if (!response.ok) {
    throw new Error(await parseError(response, 'Alerts request failed'));
  }
  return (await response.json()) as AlertsResponse;
}

export async function updateAlertPreferences(
  preferences: AlertPreferences,
): Promise<AlertsResponse> {
  const response = await fetch(buildUrl('/api/alerts/preferences'), {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(preferences),
  });
  if (!response.ok) {
    throw new Error(await parseError(response, 'Failed to save alert preferences'));
  }
  return (await response.json()) as AlertsResponse;
}

export async function acknowledgeAlerts(payload: {
  alertId?: string;
  acknowledgeAll?: boolean;
}): Promise<AlertsResponse> {
  const response = await fetch(buildUrl('/api/alerts/acknowledge'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error(await parseError(response, 'Failed to acknowledge alerts'));
  }
  return (await response.json()) as AlertsResponse;
}
