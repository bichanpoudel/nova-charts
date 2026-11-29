/**
 * Array primitives. Every function takes and returns Float64Array of the input length,
 * with NaN where a value is not defined yet (warm-up) or an input is NaN.
 * Running sums skip leading NaNs so series that start late (e.g. EMA of RSI) work.
 */
import type { BarColumns } from '@nova-charts/core';

export type Arr = Float64Array;
export const nan = (n: number): Arr => new Float64Array(n).fill(NaN);
const fin = Number.isFinite;

export type SourceName = 'open' | 'high' | 'low' | 'close' | 'hl2' | 'hlc3' | 'ohlc4' | 'hlcc4' | 'volume';
export const SOURCES: readonly SourceName[] = ['close', 'open', 'high', 'low', 'hl2', 'hlc3', 'ohlc4', 'hlcc4', 'volume'];

export function source(b: BarColumns, name: string): Arr {
  const n = b.length;
  switch (name) {
    case 'open':
      return b.open.slice(0, n);
    case 'high':
      return b.high.slice(0, n);
    case 'low':
      return b.low.slice(0, n);
    case 'volume':
      return b.volume.slice(0, n);
    case 'close':
      return b.close.slice(0, n);
  }
  const o = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const h = b.high[i]!;
    const l = b.low[i]!;
    const c = b.close[i]!;
    o[i] = name === 'hl2' ? (h + l) / 2 : name === 'hlc3' ? (h + l + c) / 3 : name === 'hlcc4' ? (h + l + 2 * c) / 4 : (b.open[i]! + h + l + c) / 4;
  }
  return o;
}

export function map(a: Arr, f: (v: number, i: number) => number): Arr {
  const o = new Float64Array(a.length);
  for (let i = 0; i < a.length; i++) o[i] = f(a[i]!, i);
  return o;
}
export function zip(a: Arr, b: Arr, f: (x: number, y: number, i: number) => number): Arr {
  const o = new Float64Array(a.length);
  for (let i = 0; i < a.length; i++) o[i] = f(a[i]!, b[i]!, i);
  return o;
}
export const sub = (a: Arr, b: Arr): Arr => zip(a, b, (x, y) => x - y);
export const add = (a: Arr, b: Arr): Arr => zip(a, b, (x, y) => x + y);
export const mul = (a: Arr, k: number): Arr => map(a, (x) => x * k);
export const div = (a: Arr, b: Arr): Arr => zip(a, b, (x, y) => (y === 0 ? NaN : x / y));

/** Index of the first finite value. */
function start(a: Arr): number {
  let i = 0;
  while (i < a.length && !fin(a[i]!)) i++;
  return i;
}

/** Apply a windowed reducer over the last `p` values (requires p finite values). */
export function rolling(a: Arr, p: number, f: (a: Arr, from: number, to: number) => number): Arr {
  const n = a.length;
  const o = nan(n);
  p = Math.max(1, Math.round(p));
  let run = 0;
  for (let i = 0; i < n; i++) {
    run = fin(a[i]!) ? run + 1 : 0;
    if (run >= p) o[i] = f(a, i - p + 1, i);
  }
  return o;
}

export function sma(a: Arr, p: number): Arr {
  const n = a.length;
  const o = nan(n);
  p = Math.max(1, Math.round(p));
  let sum = 0;
  let run = 0;
  for (let i = 0; i < n; i++) {
    const v = a[i]!;
    if (!fin(v)) {
      run = 0;
      sum = 0;
      continue;
    }
    sum += v;
    run++;
    if (run > p) sum -= a[i - p]!;
    if (run >= p) o[i] = sum / p;
  }
  return o;
}

export const sum = (a: Arr, p: number): Arr => mul(sma(a, p), Math.max(1, Math.round(p)));

/** Exponential average with smoothing alpha, seeded with the SMA of the first `p` values. */
export function emaAlpha(a: Arr, p: number, alpha: number): Arr {
  const n = a.length;
  const o = nan(n);
  p = Math.max(1, Math.round(p));
  const s = start(a);
  if (s + p > n) return o;
  let e = 0;
  for (let i = s; i < s + p; i++) e += a[i]!;
  e /= p;
  o[s + p - 1] = e;
  for (let i = s + p; i < n; i++) {
    const v = a[i]!;
    if (fin(v)) e += alpha * (v - e);
    o[i] = e;
  }
  return o;
}
export const ema = (a: Arr, p: number): Arr => emaAlpha(a, p, 2 / (Math.max(1, p) + 1));
/** Wilder's smoothing (RMA / SMMA). */
export const rma = (a: Arr, p: number): Arr => emaAlpha(a, p, 1 / Math.max(1, p));

export function wma(a: Arr, p: number): Arr {
  p = Math.max(1, Math.round(p));
  const den = (p * (p + 1)) / 2;
  return rolling(a, p, (x, f, t) => {
    let s = 0;
    for (let i = f; i <= t; i++) s += x[i]! * (i - f + 1);
    return s / den;
  });
}

export const dema = (a: Arr, p: number): Arr => {
  const e1 = ema(a, p);
  return sub(mul(e1, 2), ema(e1, p));
};
export const tema = (a: Arr, p: number): Arr => {
  const e1 = ema(a, p);
  const e2 = ema(e1, p);
  return zip(sub(mul(e1, 3), mul(e2, 3)), ema(e2, p), (x, y) => x + y);
};
export const hma = (a: Arr, p: number): Arr => wma(sub(mul(wma(a, p / 2), 2), wma(a, p)), Math.sqrt(p));
export const trima = (a: Arr, p: number): Arr => sma(sma(a, Math.ceil((p + 1) / 2)), Math.floor((p + 1) / 2));
export const zlema = (a: Arr, p: number): Arr => {
  const lag = Math.floor((p - 1) / 2);
  return ema(map(a, (v, i) => (i >= lag ? 2 * v - a[i - lag]! : NaN)), p);
};

export function alma(a: Arr, p: number, offset = 0.85, sigma = 6): Arr {
  p = Math.max(1, Math.round(p));
  const m = offset * (p - 1);
  const s = p / sigma;
  const w = new Float64Array(p);
  let ws = 0;
  for (let i = 0; i < p; i++) ws += w[i] = Math.exp(-((i - m) ** 2) / (2 * s * s));
  return rolling(a, p, (x, f) => {
    let v = 0;
    for (let i = 0; i < p; i++) v += x[f + i]! * w[i]!;
    return v / ws;
  });
}

export function kama(a: Arr, p: number, fast = 2, slow = 30): Arr {
  const n = a.length;
  const o = nan(n);
  const fs = 2 / (fast + 1);
  const ss = 2 / (slow + 1);
  const s = start(a);
  if (s + p >= n) return o;
  let k = a[s + p]!;
  o[s + p] = k;
  for (let i = s + p + 1; i < n; i++) {
    const ch = Math.abs(a[i]! - a[i - p]!);
    let vol = 0;
    for (let j = i - p + 1; j <= i; j++) vol += Math.abs(a[j]! - a[j - 1]!);
    const er = vol === 0 ? 0 : ch / vol;
    const sc = (er * (fs - ss) + ss) ** 2;
    k += sc * (a[i]! - k);
    o[i] = k;
  }
  return o;
}

export function vwma(a: Arr, vol: Arr, p: number): Arr {
  return div(sma(zip(a, vol, (x, v) => x * v), p), sma(vol, p));
}

/** Least-squares line over the window: value at the last bar (offset 0), slope, intercept. */
export function linreg(a: Arr, p: number, what: 'value' | 'slope' = 'value', offset = 0): Arr {
  p = Math.max(2, Math.round(p));
  const sx = ((p - 1) * p) / 2;
  const sxx = ((p - 1) * p * (2 * p - 1)) / 6;
  return rolling(a, p, (x, f) => {
    let sy = 0;
    let sxy = 0;
    for (let i = 0; i < p; i++) {
      sy += x[f + i]!;
      sxy += i * x[f + i]!;
    }
    const slope = (p * sxy - sx * sy) / (p * sxx - sx * sx);
    if (what === 'slope') return slope;
    const icpt = (sy - slope * sx) / p;
    return icpt + slope * (p - 1 - offset);
  });
}

export function mcginley(a: Arr, p: number): Arr {
  const n = a.length;
  const o = nan(n);
  const s = start(a);
  if (s >= n) return o;
  let m = a[s]!;
  o[s] = m;
  for (let i = s + 1; i < n; i++) {
    const v = a[i]!;
    if (fin(v) && m !== 0) m += (v - m) / (p * (v / m) ** 4);
    o[i] = m;
  }
  return o;
}

export function t3(a: Arr, p: number, vf = 0.7): Arr {
  const e1 = ema(a, p);
  const e2 = ema(e1, p);
  const e3 = ema(e2, p);
  const e4 = ema(e3, p);
  const e5 = ema(e4, p);
  const e6 = ema(e5, p);
  const c1 = -(vf ** 3);
  const c2 = 3 * vf * vf + 3 * vf ** 3;
  const c3 = -6 * vf * vf - 3 * vf - 3 * vf ** 3;
  const c4 = 1 + 3 * vf + vf ** 3 + 3 * vf * vf;
  return map(e6, (v, i) => c1 * v + c2 * e5[i]! + c3 * e4[i]! + c4 * e3[i]!);
}

export function stdev(a: Arr, p: number): Arr {
  return rolling(a, p, (x, f, t) => {
    let m = 0;
    for (let i = f; i <= t; i++) m += x[i]!;
    m /= t - f + 1;
    let v = 0;
    for (let i = f; i <= t; i++) v += (x[i]! - m) ** 2;
    return Math.sqrt(v / (t - f + 1));
  });
}

export function highest(a: Arr, p: number): Arr {
  return rolling(a, p, (x, f, t) => {
    let m = -Infinity;
    for (let i = f; i <= t; i++) if (x[i]! > m) m = x[i]!;
    return m;
  });
}
export function lowest(a: Arr, p: number): Arr {
  return rolling(a, p, (x, f, t) => {
    let m = Infinity;
    for (let i = f; i <= t; i++) if (x[i]! < m) m = x[i]!;
    return m;
  });
}
/** Bars since the highest / lowest value in the window (0 = this bar). */
export function barsSinceExtreme(a: Arr, p: number, high: boolean): Arr {
  return rolling(a, p + 1, (x, f, t) => {
    let k = t;
    for (let i = f; i <= t; i++) if (high ? x[i]! >= x[k]! : x[i]! <= x[k]!) k = i;
    return t - k;
  });
}

export const change = (a: Arr, p = 1): Arr => map(a, (v, i) => (i >= p ? v - a[i - p]! : NaN));
export const roc = (a: Arr, p: number): Arr => map(a, (v, i) => (i >= p && a[i - p] !== 0 ? (100 * (v - a[i - p]!)) / a[i - p]! : NaN));

export function trueRange(b: BarColumns): Arr {
  const n = b.length;
  const o = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const h = b.high[i]!;
    const l = b.low[i]!;
    if (i === 0) o[i] = h - l;
    else {
      const pc = b.close[i - 1]!;
      o[i] = Math.max(h - l, Math.abs(h - pc), Math.abs(l - pc));
    }
  }
  return o;
}
export const atr = (b: BarColumns, p: number): Arr => rma(trueRange(b), p);

export function cum(a: Arr): Arr {
  const o = new Float64Array(a.length);
  let s = 0;
  for (let i = 0; i < a.length; i++) {
    if (fin(a[i]!)) s += a[i]!;
    o[i] = s;
  }
  return o;
}

export function shift(a: Arr, k: number): Arr {
  return map(a, (_, i) => (i - k >= 0 && i - k < a.length ? a[i - k]! : NaN));
}

/** Pick a moving average by name (inputs of type 'select'). */
export const MA_TYPES = ['SMA', 'EMA', 'WMA', 'RMA', 'HMA', 'DEMA', 'TEMA', 'VWMA'] as const;
export function ma(kind: string, a: Arr, p: number, vol?: Arr): Arr {
  switch (kind) {
    case 'EMA':
      return ema(a, p);
    case 'WMA':
      return wma(a, p);
    case 'RMA':
      return rma(a, p);
    case 'HMA':
      return hma(a, p);
    case 'DEMA':
      return dema(a, p);
    case 'TEMA':
      return tema(a, p);
    case 'VWMA':
      return vol ? vwma(a, vol, p) : sma(a, p);
    default:
      return sma(a, p);
  }
}

export function rsi(a: Arr, p: number): Arr {
  const up = map(change(a), (d) => (fin(d) ? Math.max(d, 0) : NaN));
  const dn = map(change(a), (d) => (fin(d) ? Math.max(-d, 0) : NaN));
  return zip(rma(up, p), rma(dn, p), (u, d) => (d === 0 ? (u === 0 ? 50 : 100) : 100 - 100 / (1 + u / d)));
}

/** %K of a stochastic over arbitrary high/low/close arrays. */
export function stochK(close: Arr, high: Arr, low: Arr, p: number): Arr {
  const hh = highest(high, p);
  const ll = lowest(low, p);
  return map(close, (c, i) => (hh[i]! === ll[i]! ? 50 : (100 * (c - ll[i]!)) / (hh[i]! - ll[i]!)));
}

export function correlation(a: Arr, b: Arr, p: number): Arr {
  const n = a.length;
  const o = nan(n);
  p = Math.max(2, Math.round(p));
  for (let i = p - 1; i < n; i++) {
    let sa = 0;
    let sb = 0;
    for (let j = i - p + 1; j <= i; j++) {
      sa += a[j]!;
      sb += b[j]!;
    }
    const ma2 = sa / p;
    const mb = sb / p;
    let cov = 0;
    let va = 0;
    let vb = 0;
    for (let j = i - p + 1; j <= i; j++) {
      const da = a[j]! - ma2;
      const db = b[j]! - mb;
      cov += da * db;
      va += da * da;
      vb += db * db;
    }
    o[i] = va === 0 || vb === 0 ? NaN : cov / Math.sqrt(va * vb);
  }
  return o;
}

/** Start of each trading day (by UTC offset-free day of `time`). Used by session VWAP and pivots. */
export function dayKey(t: number, offsetMs = 0): number {
  return Math.floor((t + offsetMs) / 86_400_000);
}
