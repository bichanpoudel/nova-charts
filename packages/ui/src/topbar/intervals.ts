import { parseInterval } from '@nova-charts/core';

export const INTERVAL_GROUPS: ReadonlyArray<{ label: string; items: string[] }> = [
  { label: 'Ticks', items: ['1T', '10T', '100T', '1000T'] },
  { label: 'Seconds', items: ['1s', '5s', '10s', '15s', '30s', '45s'] },
  { label: 'Minutes', items: ['1m', '2m', '3m', '5m', '10m', '15m', '30m', '45m'] },
  { label: 'Hours', items: ['1h', '2h', '3h', '4h', '6h', '12h'] },
  { label: 'Days', items: ['1D'] },
  { label: 'Weeks', items: ['1W'] },
  { label: 'Months', items: ['1M', '3M', '6M', '12M'] },
];

export const UNIT_NAME: Record<string, [string, string]> = {
  T: ['tick', 'ticks'],
  s: ['second', 'seconds'],
  m: ['minute', 'minutes'],
  h: ['hour', 'hours'],
  D: ['day', 'days'],
  W: ['week', 'weeks'],
  M: ['month', 'months'],
};

export function intervalLongName(iv: string): string {
  try {
    const p = parseInterval(iv);
    const [one, many] = UNIT_NAME[p.unit] ?? ['', ''];
    return `${p.count} ${p.count === 1 ? one : many}`;
  } catch {
    return iv;
  }
}

/** Turn what the user typed ("15", "4h", "1d", "100t") into an interval string. */
export function parseTypedInterval(text: string): string | null {
  const t = text.trim();
  const m = /^(\d+)\s*([tTsSmhHdDwWM]?)$/.exec(t);
  if (!m) return null;
  const n = parseInt(m[1]!, 10);
  if (!n) return null;
  const u = m[2] ?? '';
  const unit = u === '' ? 'm' : u === 't' || u === 'T' ? 'T' : u === 'S' || u === 's' ? 's' : u === 'H' || u === 'h' ? 'h' : u === 'd' || u === 'D' ? 'D' : u === 'w' || u === 'W' ? 'W' : u === 'M' ? 'M' : 'm';
  return `${n}${unit}`;
}

export function sortIntervals(list: string[]): string[] {
  return [...list].sort((a, b) => parseInterval(a).ms - parseInterval(b).ms);
}

/** Short top-bar label: "D", "W", "M" for single days/weeks/months, otherwise the interval as is ("4h", "15m"). */
export function intervalShortLabel(iv: string): string {
  return iv === '1D' ? 'D' : iv === '1W' ? 'W' : iv === '1M' ? 'M' : iv;
}
