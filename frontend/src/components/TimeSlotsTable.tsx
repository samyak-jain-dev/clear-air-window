import { useState } from 'react';
import { getAqiBadgeStyle, getConfidenceStyle } from '../lib/aqi';
import type { PracticeSlotEvaluation } from '../types/dashboard';

interface TimeSlotsTableProps {
  slots: PracticeSlotEvaluation[];
  recommendedGroundId: string | null;
  recommendedSlotId: string | null;
}

export function TimeSlotsTable({
  slots,
  recommendedGroundId,
  recommendedSlotId,
}: TimeSlotsTableProps) {
  const [suitableOnly, setSuitableOnly] = useState(false);

  const sortedSlots = [...slots].sort((a, b) => a.riskScore - b.riskScore);
  const visibleSlots = suitableOnly ? sortedSlots.filter((s) => s.suitable) : sortedSlots;

  return (
    <section
      aria-labelledby="slots-heading"
      className="rounded-xl border p-5"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-default)',
      }}
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 id="slots-heading" className="text-lg font-bold" style={{ color: 'var(--ink-primary)' }}>
            Practice Time Windows Across All Grounds
          </h2>
          <p className="text-sm" style={{ color: 'var(--ink-secondary)' }}>
            Ranked from lowest combined risk score (AQI + sensor distance + freshness penalty).
          </p>
        </div>

        <button
          type="button"
          aria-pressed={suitableOnly}
          onClick={() => setSuitableOnly((prev) => !prev)}
          className="min-h-[44px] self-start rounded-lg border px-4 text-sm font-semibold sm:self-auto"
          style={
            suitableOnly
              ? {
                  backgroundColor: 'var(--accent-bg)',
                  borderColor: 'var(--accent-bg)',
                  color: 'var(--accent-ink)',
                }
              : {
                  backgroundColor: 'var(--bg-subtle)',
                  borderColor: 'var(--border-default)',
                  color: 'var(--ink-primary)',
                }
          }
        >
          {suitableOnly ? 'Showing suitable windows only' : 'Filter: Suitable only'}
        </button>
      </div>

      {visibleSlots.length === 0 ? (
        <div
          className="mt-4 rounded-lg border p-6 text-center"
          style={{
            borderColor: 'var(--border-default)',
            backgroundColor: 'var(--bg-subtle)',
          }}
        >
          <p className="text-sm font-semibold" style={{ color: 'var(--ink-primary)' }}>
            No practice windows meet safety and freshness thresholds right now.
          </p>
          <p className="mt-1 text-sm" style={{ color: 'var(--ink-secondary)' }}>
            Every ground either exceeds AQI 200 or relies on outdated station readings.
          </p>
          <button
            type="button"
            onClick={() => setSuitableOnly(false)}
            className="mt-3 min-h-[44px] rounded-lg border px-4 text-sm font-semibold"
            style={{
              borderColor: 'var(--border-strong)',
              backgroundColor: 'var(--bg-surface)',
              color: 'var(--ink-primary)',
            }}
          >
            Show all windows with warnings
          </button>
        </div>
      ) : (
        <>
          <div className="mt-4 space-y-3 md:hidden">
            {visibleSlots.map((slot) => {
              const isBest =
                slot.groundId === recommendedGroundId && slot.slotId === recommendedSlotId;
              const aqiStyle = getAqiBadgeStyle(slot.category);
              const confStyle = getConfidenceStyle(slot.confidence);

              return (
                <div
                  key={`${slot.groundId}-${slot.slotId}`}
                  className="rounded-lg border p-3.5 text-sm"
                  style={{
                    borderColor: isBest ? 'var(--accent-bg)' : 'var(--border-default)',
                    backgroundColor: 'var(--bg-subtle)',
                  }}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-bold" style={{ color: 'var(--ink-primary)' }}>
                        {slot.label}
                      </p>
                      <p className="text-xs" style={{ color: 'var(--ink-secondary)' }}>
                        {slot.groundName} ({slot.distanceKm.toFixed(1)} km)
                      </p>
                    </div>
                    <span
                      className="font-mono-tabular rounded px-2 py-0.5 text-xs font-bold"
                      style={{ backgroundColor: aqiStyle.bg, color: aqiStyle.fg }}
                    >
                      AQI {slot.averageAqi ?? 'N/A'}
                    </span>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                    <span
                      className="rounded px-2 py-0.5 font-semibold"
                      style={{ backgroundColor: confStyle.bg, color: confStyle.fg }}
                    >
                      {slot.confidence} confidence
                    </span>
                    <span className="font-mono-tabular" style={{ color: 'var(--ink-secondary)' }}>
                      Risk: {slot.riskScore >= 9999 ? 'N/A' : slot.riskScore}
                    </span>
                  </div>
                  {slot.warning && (
                    <p className="mt-2 text-xs" style={{ color: 'var(--aqi-vpoor-fg)' }}>
                      {slot.warning}
                    </p>
                  )}
                </div>
              );
            })}
          </div>

          <div className="mt-4 hidden overflow-x-auto md:block">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr
                  className="border-b text-xs uppercase tracking-wide"
                  style={{
                    borderColor: 'var(--border-default)',
                    color: 'var(--ink-secondary)',
                  }}
                >
                  <th className="py-2.5 pr-4 font-semibold">Practice Window</th>
                  <th className="py-2.5 pr-4 font-semibold">Cricket Ground</th>
                  <th className="py-2.5 pr-4 font-semibold">Avg AQI</th>
                  <th className="py-2.5 pr-4 font-semibold">Sensor Distance</th>
                  <th className="py-2.5 pr-4 font-semibold">Confidence</th>
                  <th className="py-2.5 pr-4 font-semibold">Risk Score</th>
                  <th className="py-2.5 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody>
                {visibleSlots.map((slot) => {
                  const isBest =
                    slot.groundId === recommendedGroundId && slot.slotId === recommendedSlotId;
                  const aqiStyle = getAqiBadgeStyle(slot.category);
                  const confStyle = getConfidenceStyle(slot.confidence);

                  return (
                    <tr
                      key={`${slot.groundId}-${slot.slotId}`}
                      className="border-b"
                      style={{
                        borderColor: 'var(--border-default)',
                        backgroundColor: isBest ? 'var(--accent-soft)' : 'transparent',
                      }}
                    >
                      <td className="py-3 pr-4 font-semibold" style={{ color: 'var(--ink-primary)' }}>
                        {slot.label}
                        {isBest && (
                          <span
                            className="ml-2 rounded px-1.5 py-0.5 text-xs font-bold"
                            style={{
                              backgroundColor: 'var(--accent-bg)',
                              color: 'var(--accent-ink)',
                            }}
                          >
                            Recommended
                          </span>
                        )}
                      </td>
                      <td className="py-3 pr-4" style={{ color: 'var(--ink-primary)' }}>
                        {slot.groundName}
                      </td>
                      <td className="py-3 pr-4">
                        <span
                          className="font-mono-tabular inline-block rounded px-2 py-0.5 text-xs font-bold"
                          style={{ backgroundColor: aqiStyle.bg, color: aqiStyle.fg }}
                        >
                          {slot.averageAqi ?? 'N/A'} ({slot.category})
                        </span>
                      </td>
                      <td className="font-mono-tabular py-3 pr-4 text-xs" style={{ color: 'var(--ink-secondary)' }}>
                        {slot.distanceKm.toFixed(1)} km ({slot.proximity})
                      </td>
                      <td className="py-3 pr-4">
                        <span
                          className="inline-block rounded px-2 py-0.5 text-xs font-semibold"
                          style={{ backgroundColor: confStyle.bg, color: confStyle.fg }}
                        >
                          {slot.confidence}
                        </span>
                      </td>
                      <td className="font-mono-tabular py-3 pr-4 text-xs font-semibold" style={{ color: 'var(--ink-primary)' }}>
                        {slot.riskScore >= 9999 ? 'N/A' : slot.riskScore}
                      </td>
                      <td className="py-3 text-xs" style={{ color: 'var(--ink-secondary)' }}>
                        {slot.suitable ? 'Suitable for practice' : slot.warning ?? 'Not recommended'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
