import { parseInterval, TimeZoneResolver, type BarColumns } from '@nova-charts/core';
import { gaussian, mulberry32 } from './prng';
import type { SessionSpec } from './types';

export interface RandomWalkOptions {
  seed: number;
  count: number;
  /** Interval string, e.g. '1m', '1D'. */
  interval: string;
  /** The last bar's period contains this instant (UTC ms). */
  endTime: number;
  startPrice: number;
  /** Annualised volatility, e.g. 0.6 for crypto, 0.25 for equities. */
  annualVolatility: number;
  minMove: number;
  session?: SessionSpec;
  baseVolume?: number;
}

const dayKey = (local: number): string => new Date(local).toISOString().slice(0, 10);

const DAY = 86_400_000;
const YEAR = 365.25 * DAY;

/** UTC ms for the first of a month. Unlike Date.UTC, years 0-99 are not mapped to 1900-1999. */
function utcMonthStart(year: number, month: number): number {
  const d = new Date(0);
  d.setUTCFullYear(year, month, 1);
  d.setUTCHours(0, 0, 0, 0);
  return d.getTime();
}

/** Align a UTC time down to the start of its bar period. */
export function alignTime(t: number, interval: string): number {
  const p = parseInterval(interval);
  const d = new Date(t);
  switch (p.unit) {
    case 'T':
      return t; // tick bars have no grid
    case 'M': {
      const months = d.getUTCFullYear() * 12 + d.getUTCMonth();
      const aligned = months - (months % p.count);
      return utcMonthStart(Math.floor(aligned / 12), aligned % 12);
    }
    case 'W': {
      // Weeks start on Monday 00:00 UTC.
      const day = Math.floor(t / DAY);
      const monday = day - ((day + 3) % 7); // 1970-01-01 was a Thursday
      const weekIndex = Math.floor(monday / 7);
      return (monday - (weekIndex % p.count) * 7) * DAY;
    }
    default:
      return Math.floor(t / p.ms) * p.ms;
  }
}

function stepBack(t: number, interval: string): number {
  const p = parseInterval(interval);
  if (p.unit === 'M') {
    const d = new Date(t);
    return utcMonthStart(d.getUTCFullYear(), d.getUTCMonth() - p.count);
  }
  return t - p.ms;
}

/** Whether a bar starting at `t` belongs to the session. */
export function inSession(t: number, interval: string, session: SessionSpec | undefined, tz: TimeZoneResolver | null): boolean {
  if (!session || session.kind === '24x7' || !tz) return true;
  const p = parseInterval(interval);
  if (p.unit === 'W' || p.unit === 'M') return true;
  if (p.unit === 'D') {
    // Daily bars are stamped at 00:00 UTC of the trading date.
    const dow = new Date(t).getUTCDay();
    return session.days.includes(dow) && !(session.holidays?.includes(dayKey(t)) ?? false);
  }
  const local = tz.toLocal(t);
  const dow = new Date(local).getUTCDay();
  if (!session.days.includes(dow)) return false;
  if (session.holidays?.includes(dayKey(local))) return false;
  const minute = Math.floor((((local % DAY) + DAY) % DAY) / 60_000);
  return minute >= session.open && minute < session.close;
}

/**
 * Deterministic OHLCV random walk with volatility clustering, slow drift
 * regimes and volume correlated with range. Same options give the same bars.
 */
export function generateRandomWalk(o: RandomWalkOptions): BarColumns {
  const count = Math.max(0, Math.floor(o.count));
  const tz = o.session && o.session.kind === 'weekly' ? new TimeZoneResolver(o.session.timeZone) : null;
  // 1) Times, walking backward from the aligned end so non-session time is skipped.
  const times = new Float64Array(count);
  let n = 0;
  let t = alignTime(o.endTime, o.interval);
  let guard = 0;
  const maxSteps = count * 40 + 1000;
  const pi = parseInterval(o.interval);
  // Tick bars: irregular spacing, roughly 0.4 s per trade on average.
  const gapRand = mulberry32((o.seed ^ 0x9e3779b9) >>> 0);
  const tickGap = (): number => Math.max(1, Math.round(-Math.log(1 - gapRand()) * pi.count * 400));
  while (n < count && guard++ < maxSteps) {
    if (inSession(t, o.interval, o.session, tz)) {
      times[count - 1 - n] = t;
      n++;
    }
    t = pi.isTick ? t - tickGap() : stepBack(t, o.interval);
  }
  const offset = count - n;
  const len = n;
  const cols: BarColumns = {
    time: offset > 0 ? times.slice(offset) : times,
    open: new Float64Array(len),
    high: new Float64Array(len),
    low: new Float64Array(len),
    close: new Float64Array(len),
    volume: new Float64Array(len),
    length: len,
  };

  // 2) Prices.
  const rand = mulberry32(o.seed);
  const g = gaussian(rand);
  const ms = parseInterval(o.interval).ms;
  const sigmaBase = o.annualVolatility * Math.sqrt(ms / YEAR);
  const logSigmaBase = Math.log(sigmaBase);
  let logSigma = logSigmaBase;
  let drift = 0;
  let price = o.startPrice;
  const mm = o.minMove;
  const inv = 1 / mm;
  const round = (v: number): number => Math.max(mm, Math.round(v * inv) / inv);
  const baseVol = o.baseVolume ?? 1000;
  const SUB = 4;
  for (let i = 0; i < len; i++) {
    logSigma += 0.04 * (logSigmaBase - logSigma) + 0.12 * g();
    const sigma = Math.exp(logSigma);
    // Slowly varying trend with weak pull back toward the start price keeps long histories plausible.
    drift += 0.01 * (0 - drift) + 0.004 * sigma * g() - 0.0004 * Math.log(price / o.startPrice) * sigma;
    // Occasional gap at session opens (detected by a time jump).
    if (i > 0 && cols.time[i]! - cols.time[i - 1]! > ms * 1.5) price *= Math.exp(sigma * 2 * g());
    const open = round(price);
    let hi = open;
    let lo = open;
    let p = open;
    for (let k = 0; k < SUB; k++) {
      p *= Math.exp(drift / SUB + (sigma / Math.sqrt(SUB)) * g());
      if (p > hi) hi = p;
      if (p < lo) lo = p;
    }
    // Wicks beyond the path extremes.
    hi *= Math.exp(Math.abs(g()) * sigma * 0.25);
    lo *= Math.exp(-Math.abs(g()) * sigma * 0.25);
    const close = round(p);
    cols.open[i] = open;
    cols.close[i] = close;
    cols.high[i] = Math.max(round(hi), open, close);
    cols.low[i] = Math.min(round(lo), open, close);
    const rangeK = (hi - lo) / (open * sigma + 1e-12);
    cols.volume[i] = Math.round(baseVol * Math.exp(0.45 * g()) * (0.6 + 0.4 * rangeK));
    price = p;
  }
  return cols;
}
