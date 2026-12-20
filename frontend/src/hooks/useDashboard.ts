import { useCallback, useEffect, useState } from 'react';
import { fetchDashboard, refreshLiveDashboard } from '../lib/api';
import type { DashboardResponse, DataMode } from '../types/dashboard';

export function useDashboard(initialMode: DataMode = 'live') {
  const [mode, setMode] = useState<DataMode>(initialMode);
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const loadMode = useCallback(async (targetMode: DataMode) => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetchDashboard(targetMode);
      setData(response);
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Could not reach the Clear Air Window backend API.';
      setError(message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMode(mode);
  }, [mode, loadMode]);

  const handleRefresh = useCallback(async () => {
    if (mode !== 'live') {
      await loadMode(mode);
      return;
    }
    setRefreshing(true);
    setError(null);
    try {
      const response = await refreshLiveDashboard();
      setData(response);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to refresh live air-quality readings.';
      setError(message);
    } finally {
      setRefreshing(false);
    }
  }, [mode, loadMode]);

  return {
    mode,
    setMode,
    data,
    loading,
    refreshing,
    error,
    reload: () => loadMode(mode),
    refresh: handleRefresh,
  };
}
