import { intervalToMs, type Chart } from '@nova-charts/core';
import type { RangeId } from '../state/store';

const DAY = 86_400_000;

/** Each range preset picks a suitable interval and a time span (convention familiar to traders). */
export const RANGES: ReadonlyArray<{ id: RangeId; label: string; interval: string; days: number | 'ytd' | 'all' }> = [
  { id: '1D', label: '1 day', interval: '1m', days: 1 },
  { id: '5D', label: '5 days', interval: '5m', days: 5 },
  { id: '1M', label: '1 month', interval: '30m', days: 30 },
  { id: '3M', label: '3 months', interval: '1h', days: 91 },
  { id: '6M', label: '6 months', interval: '2h', days: 182 },
  { id: 'YTD', label: 'Year to date', interval: '1D', days: 'ytd' },
  { id: '1Y', label: '1 year', interval: '1D', days: 365 },
  { id: '5Y', label: '5 years', interval: '1W', days: 5 * 365 },
  { id: 'All', label: 'All data', interval: '1M', days: 'all' },
];

export function rangeInfo(id: RangeId): (typeof RANGES)[number] {
  return RANGES.find((r) => r.id === id) ?? (RANGES[0] as (typeof RANGES)[number]);
}

/** Bars needed to cover a range at its interval (24/7 upper bound, capped). */
export function barsForRange(id: RangeId, now: number = Date.now()): number {
  const r = rangeInfo(id);
  const ms = intervalToMs(r.interval);
  const span = r.days === 'all' ? 30 * 365 * DAY : r.days === 'ytd' ? now - Date.UTC(new Date(now).getUTCFullYear(), 0, 1) : r.days * DAY;
  return Math.min(200_000, Math.max(50, Math.ceil(span / ms) + 10));
}

/** Show the range on a chart whose data is already loaded. */
export function applyRange(chart: Chart, id: RangeId): void {
  const main = chart.mainSeries();
  if (!main || main.store.length === 0) return;
  const r = rangeInfo(id);
  const ts = chart.timeScale();
  if (r.days === 'all') {
    ts.fitContent();
    return;
  }
  const st = main.store;
  const last = st.time[st.length - 1]!;
  const from = r.days === 'ytd' ? Date.UTC(new Date(last).getUTCFullYear(), 0, 1) : last - r.days * DAY;
  const fromIndex = st.lowerBound(from);
  ts.setVisibleLogicalRange({ from: fromIndex, to: st.length - 1 + ts.options.rightOffset });
}
