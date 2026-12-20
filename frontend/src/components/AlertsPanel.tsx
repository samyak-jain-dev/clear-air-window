import { useCallback, useEffect, useState } from 'react';
import { acknowledgeAlerts, fetchAlerts, updateAlertPreferences } from '../lib/api';
import { formatTimestamp } from '../lib/aqi';
import type { AlertPreferences, AlertsResponse } from '../types/dashboard';

interface AlertsPanelProps {
  refreshSignal: string;
}

export function AlertsPanel({ refreshSignal }: AlertsPanelProps) {
  const [data, setData] = useState<AlertsResponse | null>(null);
  const [draftPrefs, setDraftPrefs] = useState<AlertPreferences | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);

  const loadAlerts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetchAlerts();
      setData(response);
      setDraftPrefs(response.preferences);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load alert history.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAlerts();
  }, [loadAlerts, refreshSignal]);

  const handleSavePrefs = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!draftPrefs) return;
    setSaving(true);
    setError(null);
    setSaveMessage(null);
    try {
      const updated = await updateAlertPreferences(draftPrefs);
      setData(updated);
      setDraftPrefs(updated.preferences);
      setSaveMessage(
        updated.snsSubscriptionStatus ?? 'Alert thresholds and preferences saved.',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save alert preferences.');
    } finally {
      setSaving(false);
    }
  };

  const handleAcknowledge = async (payload: { alertId?: string; acknowledgeAll?: boolean }) => {
    try {
      const updated = await acknowledgeAlerts(payload);
      setData(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update alert status.');
    }
  };

  const unreadCount = data?.unreadCount ?? 0;

  return (
    <section
      id="alerts-panel"
      aria-labelledby="alerts-heading"
      className="dash-card p-5 sm:p-6"
    >
      <div
        className="flex flex-col gap-3 border-b pb-4 sm:flex-row sm:items-center sm:justify-between"
        style={{ borderColor: 'var(--border-default)' }}
      >
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 id="alerts-heading" className="text-xl font-bold" style={{ color: 'var(--ink-primary)' }}>
              Smart Notifications & Alerts
            </h2>
            <span
              className="font-mono-tabular rounded px-2.5 py-0.5 text-xs font-bold"
              style={
                unreadCount > 0
                  ? { backgroundColor: 'var(--aqi-vpoor-bg)', color: 'var(--aqi-vpoor-fg)' }
                  : { backgroundColor: 'var(--aqi-good-bg)', color: 'var(--aqi-good-fg)' }
              }
            >
              {unreadCount} unread
            </span>
          </div>
          <p className="mt-1 text-sm" style={{ color: 'var(--ink-secondary)' }}>
            Tracks AQI threshold crossings, practice-slot safety flips, and rapid smog spikes with cooldown deduplication.
          </p>
        </div>

        {unreadCount > 0 && (
          <button
            type="button"
            onClick={() => void handleAcknowledge({ acknowledgeAll: true })}
            className="btn-secondary min-h-[44px] self-start rounded-lg px-4 text-xs font-semibold sm:self-auto"
          >
            Mark all acknowledged
          </button>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="mt-4 rounded-xl border p-3.5 text-sm"
          style={{
            backgroundColor: 'var(--aqi-vpoor-bg)',
            borderColor: 'var(--aqi-vpoor-fg)',
            color: 'var(--aqi-vpoor-fg)',
          }}
        >
          {error}
        </div>
      )}

      <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="space-y-3 lg:col-span-7">
          <h3 className="text-xs font-bold uppercase tracking-wide" style={{ color: 'var(--ink-secondary)' }}>
            Recent Alert History
          </h3>

          {loading && !data ? (
            <div className="briefing-skeleton h-36 rounded-xl" />
          ) : !data || data.alerts.length === 0 ? (
            <div
              className="rounded-xl border p-5 text-sm"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                borderColor: 'var(--border-default)',
                color: 'var(--ink-secondary)',
              }}
            >
              No alerts have been triggered yet for the active thresholds. Alerts fire automatically when live AQI crosses your limit, spikes rapidly, or changes practice suitability.
            </div>
          ) : (
            <ul className="space-y-2.5">
              {data.alerts.slice(0, 8).map((alert) => {
                const sevStyle =
                  alert.severity === 'critical'
                    ? { bg: 'var(--aqi-vpoor-bg)', fg: 'var(--aqi-vpoor-fg)' }
                    : alert.severity === 'warning'
                      ? { bg: 'var(--aqi-poor-bg)', fg: 'var(--aqi-poor-fg)' }
                      : { bg: 'var(--aqi-good-bg)', fg: 'var(--aqi-good-fg)' };

                return (
                  <li
                    key={alert.alertId}
                    className="rounded-xl border p-3.5"
                    style={{
                      backgroundColor: alert.acknowledged ? 'var(--bg-canvas)' : 'var(--bg-subtle)',
                      borderColor: alert.acknowledged ? 'var(--border-default)' : sevStyle.fg,
                      opacity: alert.acknowledged ? 0.78 : 1,
                    }}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className="rounded px-2 py-0.5 text-[11px] font-bold uppercase"
                          style={{ backgroundColor: sevStyle.bg, color: sevStyle.fg }}
                        >
                          {alert.severity}
                        </span>
                        <span className="text-sm font-bold" style={{ color: 'var(--ink-primary)' }}>
                          {alert.title}
                        </span>
                      </div>
                      <span className="font-mono-tabular text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                        {formatTimestamp(alert.triggeredAt)} IST
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed" style={{ color: 'var(--ink-secondary)' }}>
                      {alert.message}
                    </p>
                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <span style={{ color: 'var(--ink-secondary)' }}>
                        Channel: {alert.deliveryChannel === 'in_app+sns' ? 'In-app + AWS SNS' : 'In-app'}
                      </span>
                      {!alert.acknowledged && (
                        <button
                          type="button"
                          onClick={() => void handleAcknowledge({ alertId: alert.alertId })}
                          className="btn-secondary min-h-[36px] rounded-md px-3 text-xs font-semibold"
                        >
                          Acknowledge
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <form
          onSubmit={(e) => void handleSavePrefs(e)}
          className="rounded-xl border p-4 lg:col-span-5"
          style={{
            backgroundColor: 'var(--bg-subtle)',
            borderColor: 'var(--border-default)',
          }}
        >
          <h3 className="text-sm font-bold" style={{ color: 'var(--ink-primary)' }}>
            Alert Thresholds & Preferences
          </h3>
          <p className="mt-0.5 text-xs" style={{ color: 'var(--ink-secondary)' }}>
            Customize when Clear Air Window warns you and how long duplicate alerts stay suppressed.
          </p>

          {draftPrefs && (
            <div className="mt-4 space-y-3.5 text-xs">
              <div>
                <label htmlFor="pref-aqi-threshold" className="block font-semibold" style={{ color: 'var(--ink-primary)' }}>
                  AQI Alert Threshold (50 to 450 CPCB NAQI)
                </label>
                <input
                  id="pref-aqi-threshold"
                  type="number"
                  min={50}
                  max={450}
                  value={draftPrefs.aqiThreshold}
                  onChange={(e) =>
                    setDraftPrefs({ ...draftPrefs, aqiThreshold: Number(e.target.value) })
                  }
                  className="font-mono-tabular mt-1 min-h-[44px] w-full rounded-lg border px-3 text-sm"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-strong)',
                    color: 'var(--ink-primary)',
                  }}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="pref-spike" className="block font-semibold" style={{ color: 'var(--ink-primary)' }}>
                    2h Spike Delta (+AQI)
                  </label>
                  <input
                    id="pref-spike"
                    type="number"
                    min={15}
                    max={150}
                    value={draftPrefs.rapidSpikeDelta}
                    onChange={(e) =>
                      setDraftPrefs({ ...draftPrefs, rapidSpikeDelta: Number(e.target.value) })
                    }
                    className="font-mono-tabular mt-1 min-h-[44px] w-full rounded-lg border px-3 text-sm"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-strong)',
                      color: 'var(--ink-primary)',
                    }}
                  />
                </div>
                <div>
                  <label htmlFor="pref-cooldown" className="block font-semibold" style={{ color: 'var(--ink-primary)' }}>
                    Cooldown (minutes)
                  </label>
                  <input
                    id="pref-cooldown"
                    type="number"
                    min={5}
                    max={360}
                    value={draftPrefs.cooldownMinutes}
                    onChange={(e) =>
                      setDraftPrefs({ ...draftPrefs, cooldownMinutes: Number(e.target.value) })
                    }
                    className="font-mono-tabular mt-1 min-h-[44px] w-full rounded-lg border px-3 text-sm"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-strong)',
                      color: 'var(--ink-primary)',
                    }}
                  />
                </div>
              </div>

              <label className="flex min-h-[44px] items-center gap-2.5 font-medium" style={{ color: 'var(--ink-primary)' }}>
                <input
                  type="checkbox"
                  checked={draftPrefs.notifySlotChanges}
                  onChange={(e) =>
                    setDraftPrefs({ ...draftPrefs, notifySlotChanges: e.target.checked })
                  }
                  className="h-4 w-4"
                />
                Notify when an unsafe practice slot becomes safer (or vice versa)
              </label>

              <div>
                <label htmlFor="pref-email" className="block font-semibold" style={{ color: 'var(--ink-primary)' }}>
                  AWS SNS Email Subscription (optional, used when deployed to AWS)
                </label>
                <input
                  id="pref-email"
                  type="email"
                  placeholder="captain@college.edu"
                  value={draftPrefs.emailAddress}
                  onChange={(e) =>
                    setDraftPrefs({
                      ...draftPrefs,
                      emailAddress: e.target.value,
                      emailEnabled: e.target.value.trim().length > 0,
                    })
                  }
                  className="mt-1 min-h-[44px] w-full rounded-lg border px-3 text-sm"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-strong)',
                    color: 'var(--ink-primary)',
                  }}
                />
                <p className="mt-1 text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                  SNS topic status: {data?.snsConfigured ? 'Connected (AWS SNS)' : 'In-app only locally (SNS configured in infra/template.yaml)'}
                </p>
              </div>

              {saveMessage && (
                <p role="status" className="text-xs font-semibold" style={{ color: 'var(--accent-text)' }}>
                  {saveMessage}
                </p>
              )}

              <button
                type="submit"
                disabled={saving}
                className="btn-primary min-h-[44px] w-full rounded-lg px-4 text-sm font-semibold disabled:opacity-60"
              >
                {saving ? 'Saving preferences...' : 'Save alert preferences'}
              </button>
            </div>
          )}
        </form>
      </div>
    </section>
  );
}
