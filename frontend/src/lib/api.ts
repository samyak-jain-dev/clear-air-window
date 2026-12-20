import type {
  AdvisoryResponse,
  DashboardResponse,
  DataMode,
  MlForecastResponse,
} from '../types/dashboard';

const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') ?? '';

function buildUrl(path: string): string {
  return API_BASE ? `${API_BASE}${path}` : path;
}

export async function fetchDashboard(mode: DataMode): Promise<DashboardResponse> {
  const response = await fetch(buildUrl(`/api/dashboard?mode=${encodeURIComponent(mode)}`));
  if (!response.ok) {
    throw new Error(`Dashboard request failed with status ${response.status}.`);
  }
  return (await response.json()) as DashboardResponse;
}

export async function refreshLiveDashboard(): Promise<DashboardResponse> {
  const response = await fetch(buildUrl('/api/refresh'), {
    method: 'POST',
  });
  if (!response.ok) {
    throw new Error(`Refresh request failed with status ${response.status}.`);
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
    let serverError = `Captain briefing request failed with status ${response.status}.`;
    try {
      const parsed = (await response.json()) as { error?: string };
      if (parsed.error) serverError = parsed.error;
    } catch {
      // Keep default HTTP status message if error body is not JSON.
    }
    throw new Error(serverError);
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
    throw new Error(`ML forecast request failed with status ${response.status}.`);
  }
  return (await response.json()) as MlForecastResponse;
}
