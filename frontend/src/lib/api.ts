import type { AdvisoryResponse, DashboardResponse, DataMode } from '../types/dashboard';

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
): Promise<AdvisoryResponse> {
  const response = await fetch(buildUrl('/api/advisory'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ evaluation }),
  });
  if (!response.ok) {
    throw new Error(`Captain briefing request failed with status ${response.status}.`);
  }
  return (await response.json()) as AdvisoryResponse;
}
