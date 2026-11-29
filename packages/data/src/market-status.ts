import { TimeZoneResolver } from '@nova-charts/core';
import type { SymbolInfo } from './types';

export type MarketStatus = 'open' | 'pre' | 'post' | 'closed' | 'holiday' | '24x7';

export interface MarketStatusInfo {
  status: MarketStatus;
  label: string;
  /** UTC ms of the next status change, or null (24/7). */
  nextChange: number | null;
  nextStatus: MarketStatus | null;
  timezone: string;
  /** Human-readable weekly schedule, e.g. "Mon–Fri 09:30–16:00 · Pre 04:00–09:30 · Post 16:00–20:00". */
  schedule: string;
}

export const MARKET_STATUS_LABEL: Record<MarketStatus, string> = {
  open: 'Market open',
  pre: 'Pre-market',
  post: 'Post-market',
  closed: 'Market closed',
  holiday: 'Holiday',
  '24x7': '24/7',
};

const DAY = 86_400_000;
const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const hhmm = (min: number): string => `${String(Math.floor(min / 60) % 24).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

function dayRange(days: readonly number[]): string {
  const sorted = [...days].sort((a, b) => a - b);
  const contiguous = sorted.every((d, i) => i === 0 || d === sorted[i - 1]! + 1);
  if (contiguous && sorted.length > 2) return `${DAY_NAMES[sorted[0]!]}–${DAY_NAMES[sorted[sorted.length - 1]!]}`;
  return sorted.map((d) => DAY_NAMES[d]).join(', ');
}

export function sessionSchedule(info: SymbolInfo): string {
  const s = info.session;
  if (s.kind === '24x7') return 'Trades 24 hours, 7 days a week';
  const parts = [`${dayRange(s.days)} ${hhmm(s.open)}–${hhmm(s.close)}`];
  const ext = info.extendedSession;
  if (ext?.pre) parts.push(`Pre ${hhmm(ext.pre[0])}–${hhmm(ext.pre[1])}`);
  if (ext?.post) parts.push(`Post ${hhmm(ext.post[0])}–${hhmm(ext.post[1])}`);
  return parts.join(' · ');
}

interface Phase {
  start: number; // minute of day
  end: number;
  status: MarketStatus;
}

function phases(info: SymbolInfo): Phase[] {
  const s = info.session;
  if (s.kind === '24x7') return [];
  const out: Phase[] = [];
  const ext = info.extendedSession;
  if (ext?.pre) out.push({ start: ext.pre[0], end: ext.pre[1], status: 'pre' });
  out.push({ start: s.open, end: s.close, status: 'open' });
  if (ext?.post) out.push({ start: ext.post[0], end: ext.post[1], status: 'post' });
  return out;
}

/** Status of a symbol's market at `now`, from its session spec (DST-correct). */
export function marketStatus(info: SymbolInfo, now: number = Date.now()): MarketStatusInfo {
  const s = info.session;
  const schedule = sessionSchedule(info);
  if (s.kind === '24x7') {
    return { status: '24x7', label: MARKET_STATUS_LABEL['24x7'], nextChange: null, nextStatus: null, timezone: info.timezone, schedule };
  }
  const tz = new TimeZoneResolver(s.timeZone);
  const local = tz.toLocal(now);
  const ph = phases(info);
  const isHoliday = (dayStart: number): boolean => s.holidays?.includes(new Date(dayStart).toISOString().slice(0, 10)) ?? false;
  const isTradingDay = (dayStart: number): boolean => s.days.includes(new Date(dayStart).getUTCDay()) && !isHoliday(dayStart);

  // Status now.
  const today = Math.floor(local / DAY) * DAY;
  const minute = Math.floor((local - today) / 60_000);
  let status: MarketStatus = 'closed';
  if (isTradingDay(today)) {
    for (const p of ph) if (minute >= p.start && minute < p.end) status = p.status;
  } else if (s.days.includes(new Date(today).getUTCDay()) && isHoliday(today)) {
    status = 'holiday';
  }

  // Next boundary: walk the phase edges of the next 14 days.
  let nextChange: number | null = null;
  let nextStatus: MarketStatus | null = null;
  for (let d = 0; d < 14 && nextChange === null; d++) {
    const day = today + d * DAY;
    if (!isTradingDay(day)) continue;
    const edges: Array<[number, MarketStatus]> = [];
    for (let k = 0; k < ph.length; k++) {
      const p = ph[k]!;
      edges.push([p.start, p.status]);
      const next = ph[k + 1];
      if (!next || next.start !== p.end) edges.push([p.end, 'closed']);
    }
    for (const [m, st] of edges) {
      const at = day + m * 60_000;
      if (at > local && st !== status) {
        nextChange = tz.fromLocal(at);
        nextStatus = st;
        break;
      }
    }
  }
  return { status, label: MARKET_STATUS_LABEL[status], nextChange, nextStatus, timezone: s.timeZone, schedule };
}

/** Predicate for extended-hours bars (pre/post), for chart shading. */
export function extendedHoursPredicate(info: SymbolInfo): ((time: number) => boolean) | null {
  const s = info.session;
  if (s.kind !== 'weekly' || !info.extendedSession) return null;
  const tz = new TimeZoneResolver(s.timeZone);
  return (t: number): boolean => {
    const local = tz.toLocal(t);
    const minute = Math.floor((((local % DAY) + DAY) % DAY) / 60_000);
    return minute < s.open || minute >= s.close;
  };
}
