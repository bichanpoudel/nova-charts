import * as m from '../math';
import type { Arr } from '../math';
import type { IndicatorBars, IndicatorDefinition } from '../types';
import { alpha, C, def, len, line, n, num, s, sel, simpleMa, sourceOf, src } from './common';

const fin = Number.isFinite;

function median(a: Arr, p: number): Arr {
  const buf: number[] = [];
  return m.rolling(a, p, (x, f, t) => {
    buf.length = 0;
    for (let i = f; i <= t; i++) buf.push(x[i]!);
    buf.sort((u, v) => u - v);
    const k = buf.length >> 1;
    return buf.length % 2 ? buf[k]! : (buf[k - 1]! + buf[k]!) / 2;
  });
}

function vidya(a: Arr, p: number, cmoLen = 9): Arr {
  const ch = m.change(a);
  const up = m.sum(m.map(ch, (d) => (d > 0 ? d : 0)), cmoLen);
  const dn = m.sum(m.map(ch, (d) => (d < 0 ? -d : 0)), cmoLen);
  const o = m.nan(a.length);
  const k = 2 / (p + 1);
  let v = NaN;
  for (let i = 0; i < a.length; i++) {
    const tot = up[i]! + dn[i]!;
    if (!fin(tot)) continue;
    const cmo = tot === 0 ? 0 : Math.abs((up[i]! - dn[i]!) / tot);
    v = fin(v) ? v + k * cmo * (a[i]! - v) : a[i]!;
    o[i] = v;
  }
  return o;
}

function sineWma(a: Arr, p: number): Arr {
  p = Math.max(1, Math.round(p));
  const w = Array.from({ length: p }, (_, i) => Math.sin((Math.PI * (i + 1)) / (p + 1)));
  const ws = w.reduce((x, y) => x + y, 0);
  return m.rolling(a, p, (x, f) => {
    let v = 0;
    for (let i = 0; i < p; i++) v += x[f + i]! * w[i]!;
    return v / ws;
  });
}

/** Group key for pivots / previous-period levels: day for intraday, week for daily, month above. */
function periodKey(b: IndicatorBars, i: number): number {
  const t = b.time[i]!;
  if (b.intervalMs < 86_400_000) return Math.floor(t / 86_400_000);
  if (b.intervalMs < 7 * 86_400_000) return Math.floor((t / 86_400_000 + 3) / 7); // weeks starting Monday
  const d = new Date(t);
  return d.getUTCFullYear() * 12 + d.getUTCMonth();
}

/** Previous period high/low/close, held for every bar of the current period. */
function prevPeriod(b: IndicatorBars): { h: Arr; l: Arr; c: Arr; o: Arr } {
  const N = b.length;
  const h = m.nan(N);
  const l = m.nan(N);
  const c = m.nan(N);
  const o = m.nan(N);
  let key = NaN;
  let ph = NaN;
  let pl = NaN;
  let pc = NaN;
  let ch = -Infinity;
  let cl = Infinity;
  let cc = NaN;
  let co = NaN;
  for (let i = 0; i < N; i++) {
    const k = periodKey(b, i);
    if (k !== key) {
      if (fin(key)) {
        ph = ch;
        pl = cl;
        pc = cc;
      }
      key = k;
      ch = -Infinity;
      cl = Infinity;
      co = b.open[i]!;
    }
    ch = Math.max(ch, b.high[i]!);
    cl = Math.min(cl, b.low[i]!);
    cc = b.close[i]!;
    h[i] = ph;
    l[i] = pl;
    c[i] = pc;
    o[i] = co;
  }
  return { h, l, c, o };
}

function pivots(kind: 'standard' | 'fibonacci' | 'camarilla' | 'woodie'): (b: IndicatorBars) => Arr[] {
  return (b) => {
    const { h, l, c, o } = prevPeriod(b);
    const N = b.length;
    const out = Array.from({ length: 7 }, () => m.nan(N));
    for (let i = 0; i < N; i++) {
      const H = h[i]!;
      const L = l[i]!;
      const Cl = c[i]!;
      if (!fin(H)) continue;
      const r = H - L;
      let P = (H + L + Cl) / 3;
      let lv: number[];
      if (kind === 'woodie') P = (H + L + 2 * o[i]!) / 4;
      if (kind === 'fibonacci') lv = [P + 0.382 * r, P + 0.618 * r, P + r, P - 0.382 * r, P - 0.618 * r, P - r];
      else if (kind === 'camarilla') lv = [Cl + (r * 1.1) / 12, Cl + (r * 1.1) / 6, Cl + (r * 1.1) / 4, Cl - (r * 1.1) / 12, Cl - (r * 1.1) / 6, Cl - (r * 1.1) / 4];
      else lv = [2 * P - L, P + r, H + 2 * (P - L), 2 * P - H, P - r, L - 2 * (H - P)];
      out[0]![i] = P;
      for (let k = 0; k < 6; k++) out[k + 1]![i] = lv[k]!;
    }
    return out;
  };
}

const pivotPlots = [line('p', 'P', C.orange), line('r1', 'R1', C.red, 1), line('r2', 'R2', C.red, 1), line('r3', 'R3', C.red, 1), line('s1', 'S1', C.green, 1), line('s2', 'S2', C.green, 1), line('s3', 'S3', C.green, 1)];

function sar(b: IndicatorBars, start: number, inc: number, max: number): [Arr, Arr] {
  const N = b.length;
  const up = m.nan(N);
  const dn = m.nan(N);
  if (N < 2) return [up, dn];
  let long = b.close[1]! >= b.close[0]!;
  let af = start;
  let ep = long ? b.high[0]! : b.low[0]!;
  let v = long ? b.low[0]! : b.high[0]!;
  for (let i = 1; i < N; i++) {
    v += af * (ep - v);
    if (long) {
      v = Math.min(v, b.low[i - 1]!, b.low[Math.max(0, i - 2)]!);
      if (b.low[i]! < v) {
        long = false;
        v = ep;
        ep = b.low[i]!;
        af = start;
      } else if (b.high[i]! > ep) {
        ep = b.high[i]!;
        af = Math.min(max, af + inc);
      }
    } else {
      v = Math.max(v, b.high[i - 1]!, b.high[Math.max(0, i - 2)]!);
      if (b.high[i]! > v) {
        long = true;
        v = ep;
        ep = b.high[i]!;
        af = start;
      } else if (b.low[i]! < ep) {
        ep = b.low[i]!;
        af = Math.min(max, af + inc);
      }
    }
    (long ? up : dn)[i] = v;
  }
  return [up, dn];
}

function supertrend(b: IndicatorBars, p: number, mult: number): [Arr, Arr] {
  const N = b.length;
  const a = m.atr(b, p);
  const up = m.nan(N);
  const dn = m.nan(N);
  let fu = NaN;
  let fl = NaN;
  let trend = 1;
  for (let i = 0; i < N; i++) {
    if (!fin(a[i]!)) continue;
    const mid = (b.high[i]! + b.low[i]!) / 2;
    const bu = mid + mult * a[i]!;
    const bl = mid - mult * a[i]!;
    const pc = i > 0 ? b.close[i - 1]! : b.close[i]!;
    fu = !fin(fu) || bu < fu || pc > fu ? bu : fu;
    fl = !fin(fl) || bl > fl || pc < fl ? bl : fl;
    if (trend === 1 && b.close[i]! < fl) trend = -1;
    else if (trend === -1 && b.close[i]! > fu) trend = 1;
    (trend === 1 ? up : dn)[i] = trend === 1 ? fl : fu;
  }
  return [up, dn];
}

function volStop(b: IndicatorBars, p: number, mult: number): [Arr, Arr] {
  const N = b.length;
  const a = m.atr(b, p);
  const up = m.nan(N);
  const dn = m.nan(N);
  let long = true;
  let stop = NaN;
  let ext = NaN;
  for (let i = 0; i < N; i++) {
    const c = b.close[i]!;
    if (!fin(a[i]!)) continue;
    if (!fin(stop)) {
      stop = c - mult * a[i]!;
      ext = c;
    }
    ext = long ? Math.max(ext, c) : Math.min(ext, c);
    const cand = long ? ext - mult * a[i]! : ext + mult * a[i]!;
    stop = long ? Math.max(stop, cand) : Math.min(stop, cand);
    if (long && c < stop) {
      long = false;
      ext = c;
      stop = c + mult * a[i]!;
    } else if (!long && c > stop) {
      long = true;
      ext = c;
      stop = c - mult * a[i]!;
    }
    (long ? up : dn)[i] = stop;
  }
  return [up, dn];
}

function zigzag(b: IndicatorBars, devPct: number): Arr {
  const N = b.length;
  const o = m.nan(N);
  if (N === 0) return o;
  const piv: Array<[number, number]> = [[0, b.close[0]!]];
  const d = devPct / 100;
  let dir = 0;
  let ei = 0;
  let ev = b.close[0]!;
  for (let i = 1; i < N; i++) {
    const h = b.high[i]!;
    const l = b.low[i]!;
    if (dir === 0) {
      if (h >= ev * (1 + d)) [dir, ei, ev] = [1, i, h];
      else if (l <= ev * (1 - d)) [dir, ei, ev] = [-1, i, l];
    } else if (dir === 1) {
      if (h > ev) [ei, ev] = [i, h];
      else if (l <= ev * (1 - d)) {
        piv.push([ei, ev]);
        [dir, ei, ev] = [-1, i, l];
      }
    } else if (l < ev) [ei, ev] = [i, l];
    else if (h >= ev * (1 + d)) {
      piv.push([ei, ev]);
      [dir, ei, ev] = [1, i, h];
    }
  }
  piv.push([ei, ev]);
  for (let k = 1; k < piv.length; k++) {
    const [i0, v0] = piv[k - 1]!;
    const [i1, v1] = piv[k]!;
    for (let i = i0; i <= i1; i++) o[i] = i1 === i0 ? v1 : v0 + ((v1 - v0) * (i - i0)) / (i1 - i0);
  }
  return o;
}

function sessionVwap(b: IndicatorBars, srcName: string, k: number): Arr[] {
  const N = b.length;
  const price = m.source(b, srcName);
  const v = m.nan(N);
  const up = m.nan(N);
  const lo = m.nan(N);
  let key = NaN;
  let pv = 0;
  let vv = 0;
  let p2v = 0;
  for (let i = 0; i < N; i++) {
    const day = m.dayKey(b.time[i]!);
    if (day !== key) {
      key = day;
      pv = vv = p2v = 0;
    }
    const vol = fin(b.volume[i]!) ? b.volume[i]! : 0;
    pv += price[i]! * vol;
    p2v += price[i]! * price[i]! * vol;
    vv += vol;
    if (vv <= 0) continue;
    const w = pv / vv;
    const sd = Math.sqrt(Math.max(0, p2v / vv - w * w));
    v[i] = w;
    up[i] = w + k * sd;
    lo[i] = w - k * sd;
  }
  return [v, up, lo];
}

function swings(b: IndicatorBars, lr: number): [Arr, Arr] {
  const N = b.length;
  const hs = m.nan(N);
  const ls = m.nan(N);
  let lh = NaN;
  let ll = NaN;
  for (let i = 0; i < N; i++) {
    const c = i - lr;
    if (c >= lr) {
      let isH = true;
      let isL = true;
      for (let j = c - lr; j <= c + lr; j++) {
        if (j === c) continue;
        // strictly beyond the left side, at least equal to the right side (ties pick the first bar)
        if (j < c ? b.high[j]! >= b.high[c]! : b.high[j]! > b.high[c]!) isH = false;
        if (j < c ? b.low[j]! <= b.low[c]! : b.low[j]! < b.low[c]!) isL = false;
      }
      if (isH) lh = b.high[c]!;
      if (isL) ll = b.low[c]!;
    }
    hs[i] = lh;
    ls[i] = ll;
  }
  return [hs, ls];
}

const bands = (id: string, name: string, short: string, inputs: IndicatorDefinition['inputs'], f: (b: IndicatorBars, p: Record<string, number | string | boolean>) => Arr[], color = C.blue): IndicatorDefinition =>
  def({ id, name, short, category: 'bands', overlay: true, inputs, plots: [line('basis', 'Basis', C.orange, 1), line('upper', 'Upper', color, 1), line('lower', 'Lower', color, 1)], fills: [{ a: 'upper', b: 'lower', color: alpha(color, 0.06) }], compute: f });

export const OVERLAYS: IndicatorDefinition[] = [
  // ---- moving averages ----------------------------------------------------------------
  simpleMa('sma', 'Simple moving average', 'SMA', m.sma, 20, C.blue),
  simpleMa('ema', 'Exponential moving average', 'EMA', m.ema, 20, C.orange),
  simpleMa('wma', 'Weighted moving average', 'WMA', m.wma, 20, C.purple),
  simpleMa('hma', 'Hull moving average', 'HMA', m.hma, 20, C.teal),
  simpleMa('dema', 'Double exponential moving average', 'DEMA', m.dema, 20, C.pink),
  simpleMa('tema', 'Triple exponential moving average', 'TEMA', m.tema, 20, C.lime),
  simpleMa('trima', 'Triangular moving average', 'TRIMA', m.trima, 20, C.brown),
  simpleMa('zlema', 'Zero-lag exponential moving average', 'ZLEMA', m.zlema, 20, C.navy),
  simpleMa('smma', 'Smoothed moving average (RMA)', 'SMMA', m.rma, 20, C.yellow),
  simpleMa('lsma', 'Least squares moving average', 'LSMA', (a, p) => m.linreg(a, p), 25, C.red),
  simpleMa('mcginley', 'McGinley dynamic', 'McGinley', m.mcginley, 14, C.teal),
  simpleMa('median-ma', 'Moving median', 'Median', median, 20, C.gray),
  simpleMa('geometric-ma', 'Geometric moving average', 'GMA', (a, p) => m.map(m.sma(m.map(a, Math.log), p), Math.exp), 20, C.purple),
  simpleMa('sine-wma', 'Sine-weighted moving average', 'SWMA', sineWma, 20, C.pink),
  simpleMa('vidya', 'Variable index dynamic average (VIDYA)', 'VIDYA', (a, p) => vidya(a, p), 20, C.lime),
  simpleMa('tsf', 'Time series forecast', 'TSF', (a, p) => m.linreg(a, p, 'value', -1), 14, C.orange),
  def({
    id: 'alma', name: 'Arnaud Legoux moving average', short: 'ALMA', category: 'moving-averages', overlay: true,
    inputs: [len(9), src(), num('offset', 'Offset', 0.85, 0.05), num('sigma', 'Sigma', 6, 0.5)],
    plots: [line('ma', 'ALMA', C.teal)],
    compute: (b, p) => [m.alma(sourceOf(b, p), n(p, 'length'), n(p, 'offset'), n(p, 'sigma'))],
  }),
  def({
    id: 'kama', name: 'Kaufman adaptive moving average', short: 'KAMA', category: 'moving-averages', overlay: true,
    inputs: [len(10), src(), len(2, 'fast', 'Fast'), len(30, 'slow', 'Slow')],
    plots: [line('ma', 'KAMA', C.purple)],
    compute: (b, p) => [m.kama(sourceOf(b, p), n(p, 'length'), n(p, 'fast'), n(p, 'slow'))],
  }),
  def({
    id: 'vwma', name: 'Volume-weighted moving average', short: 'VWMA', category: 'moving-averages', overlay: true,
    inputs: [len(20), src()], plots: [line('ma', 'VWMA', C.navy)],
    compute: (b, p) => [m.vwma(sourceOf(b, p), b.volume.slice(0, b.length), n(p, 'length'))],
  }),
  def({
    id: 't3', name: 'Tillson T3', short: 'T3', category: 'moving-averages', overlay: true,
    inputs: [len(5), src(), num('vf', 'Volume factor', 0.7, 0.05)], plots: [line('ma', 'T3', C.red)],
    compute: (b, p) => [m.t3(sourceOf(b, p), n(p, 'length'), n(p, 'vf'))],
  }),
  def({
    id: 'ma-cross', name: 'Moving average cross', short: 'MA Cross', category: 'moving-averages', overlay: true,
    inputs: [len(9, 'fast', 'Fast length'), len(21, 'slow', 'Slow length'), sel('type', 'Type', m.MA_TYPES), src()],
    plots: [line('fast', 'Fast', C.green), line('slow', 'Slow', C.red)],
    compute: (b, p) => {
      const a = sourceOf(b, p);
      return [m.ma(s(p, 'type'), a, n(p, 'fast'), b.volume), m.ma(s(p, 'type'), a, n(p, 'slow'), b.volume)];
    },
  }),
  def({
    id: 'triple-ma', name: 'Triple moving average', short: '3 MA', category: 'moving-averages', overlay: true,
    inputs: [len(20, 'l1', 'Length 1'), len(50, 'l2', 'Length 2'), len(200, 'l3', 'Length 3'), sel('type', 'Type', m.MA_TYPES), src()],
    plots: [line('a', 'MA 1', C.blue), line('b', 'MA 2', C.orange), line('c', 'MA 3', C.red)],
    compute: (b, p) => ['l1', 'l2', 'l3'].map((k) => m.ma(s(p, 'type'), sourceOf(b, p), n(p, k), b.volume)),
  }),
  def({
    id: 'ma-ribbon', name: 'Moving average ribbon', short: 'Ribbon', category: 'moving-averages', overlay: true,
    inputs: [len(20, 'start', 'First length'), len(10, 'step', 'Step'), sel('type', 'Type', m.MA_TYPES, 'EMA'), src()],
    plots: [line('a', 'MA 1', '#26C6DA', 1), line('b', 'MA 2', '#29B6F6', 1), line('c', 'MA 3', '#42A5F5', 1), line('d', 'MA 4', '#5C6BC0', 1), line('e', 'MA 5', '#7E57C2', 1), line('f', 'MA 6', '#AB47BC', 1)],
    compute: (b, p) => [0, 1, 2, 3, 4, 5].map((k) => m.ma(s(p, 'type'), sourceOf(b, p), n(p, 'start') + k * n(p, 'step'), b.volume)),
  }),
  def({
    id: 'guppy', name: 'Guppy multiple moving average', short: 'GMMA', category: 'moving-averages', overlay: true,
    inputs: [src()],
    plots: [3, 5, 8, 10, 12, 15, 30, 35, 40, 45, 50, 60].map((l, i) => line(`e${l}`, `EMA ${l}`, i < 6 ? C.teal : C.red, 1)),
    compute: (b, p) => [3, 5, 8, 10, 12, 15, 30, 35, 40, 45, 50, 60].map((l) => m.ema(sourceOf(b, p), l)),
  }),
  // ---- prices ---------------------------------------------------------------------------
  ...(
    [
      ['typical-price', 'Typical price', 'TP', 'hlc3'],
      ['median-price', 'Median price', 'MP', 'hl2'],
      ['average-price', 'Average price', 'AP', 'ohlc4'],
      ['weighted-close', 'Weighted close', 'WC', 'hlcc4'],
    ] as const
  ).map(([id, name, short, k]) => def({ id, name, short, category: 'other', overlay: true, inputs: [], plots: [line('v', short, C.gray, 1)], compute: (b) => [m.source(b, k)] })),
  // ---- bands and channels -------------------------------------------------------------
  bands('bollinger', 'Bollinger bands', 'BB', [len(20), src(), num('mult', 'StdDev', 2, 0.1), sel('type', 'Basis type', m.MA_TYPES)], (b, p) => {
    const a = sourceOf(b, p);
    const basis = m.ma(s(p, 'type'), a, n(p, 'length'), b.volume);
    const d = m.mul(m.stdev(a, n(p, 'length')), n(p, 'mult'));
    return [basis, m.add(basis, d), m.sub(basis, d)];
  }),
  bands('keltner', 'Keltner channels', 'KC', [len(20), num('mult', 'Multiplier', 2), len(10, 'atrLength', 'ATR length')], (b, p) => {
    const basis = m.ema(b.close, n(p, 'length'));
    const d = m.mul(m.atr(b, n(p, 'atrLength')), n(p, 'mult'));
    return [basis, m.add(basis, d), m.sub(basis, d)];
  }, C.teal),
  bands('donchian', 'Donchian channels', 'DC', [len(20)], (b, p) => {
    const hh = m.highest(b.high, n(p, 'length'));
    const ll = m.lowest(b.low, n(p, 'length'));
    return [m.zip(hh, ll, (x, y) => (x + y) / 2), hh, ll];
  }, C.purple),
  bands('envelopes', 'Envelopes', 'Env', [len(20), src(), num('pct', 'Percent', 2.5)], (b, p) => {
    const basis = m.sma(sourceOf(b, p), n(p, 'length'));
    const k = n(p, 'pct') / 100;
    return [basis, m.mul(basis, 1 + k), m.mul(basis, 1 - k)];
  }),
  bands('atr-bands', 'ATR bands', 'ATR Bands', [len(14), num('mult', 'Multiplier', 2), src()], (b, p) => {
    const a = sourceOf(b, p);
    const d = m.mul(m.atr(b, n(p, 'length')), n(p, 'mult'));
    return [a, m.add(a, d), m.sub(a, d)];
  }, C.orange),
  bands('starc', 'STARC bands', 'STARC', [len(6), len(15, 'atrLength', 'ATR length'), num('mult', 'Multiplier', 2)], (b, p) => {
    const basis = m.sma(b.close, n(p, 'length'));
    const d = m.mul(m.atr(b, n(p, 'atrLength')), n(p, 'mult'));
    return [basis, m.add(basis, d), m.sub(basis, d)];
  }, C.pink),
  bands('stderr-bands', 'Standard error bands', 'SE Bands', [len(21), src(), num('mult', 'Multiplier', 2)], (b, p) => {
    const a = sourceOf(b, p);
    const L = n(p, 'length');
    const mid = m.linreg(a, L);
    const slope = m.linreg(a, L, 'slope');
    const se = m.map(a, (_, i) => {
      if (!fin(mid[i]!) || i < L - 1) return NaN;
      let ss = 0;
      for (let j = 0; j < L; j++) ss += (a[i - j]! - (mid[i]! - slope[i]! * j)) ** 2;
      return Math.sqrt(ss / Math.max(1, L - 2));
    });
    const d = m.mul(se, n(p, 'mult'));
    return [mid, m.add(mid, d), m.sub(mid, d)];
  }, C.navy),
  bands('linreg-channel', 'Linear regression channel', 'LR Channel', [len(50), src(), num('mult', 'Deviations', 2)], (b, p) => {
    const a = sourceOf(b, p);
    const mid = m.linreg(a, n(p, 'length'));
    const d = m.mul(m.stdev(a, n(p, 'length')), n(p, 'mult'));
    return [mid, m.add(mid, d), m.sub(mid, d)];
  }, C.teal),
  bands('ma-channel', 'Moving average channel', 'MAC', [len(20)], (b, p) => {
    const hi = m.sma(b.high, n(p, 'length'));
    const lo = m.sma(b.low, n(p, 'length'));
    return [m.zip(hi, lo, (x, y) => (x + y) / 2), hi, lo];
  }, C.green),
  bands('price-channel', 'Price channel', 'PC', [len(20)], (b, p) => {
    const hh = m.shift(m.highest(b.high, n(p, 'length')), 1);
    const ll = m.shift(m.lowest(b.low, n(p, 'length')), 1);
    return [m.zip(hh, ll, (x, y) => (x + y) / 2), hh, ll];
  }, C.red),
  bands('acceleration-bands', 'Acceleration bands', 'ABANDS', [len(20), num('factor', 'Factor', 4, 0.5)], (b, p) => {
    const f = n(p, 'factor');
    const N = b.length;
    const hi = new Float64Array(N);
    const lo = new Float64Array(N);
    for (let i = 0; i < N; i++) {
      const w = (b.high[i]! - b.low[i]!) / (b.high[i]! + b.low[i]!);
      hi[i] = b.high[i]! * (1 + f * w);
      lo[i] = b.low[i]! * (1 - f * w);
    }
    return [m.sma(b.close, n(p, 'length')), m.sma(hi, n(p, 'length')), m.sma(lo, n(p, 'length'))];
  }, C.purple),
  bands('vwap-bands', 'VWAP with bands', 'VWAP Bands', [src('hlc3'), num('mult', 'StdDev', 1, 0.5)], (b, p) => sessionVwap(b, s(p), n(p, 'mult')), C.teal),
  // ---- trend overlays -------------------------------------------------------------------
  def({
    id: 'vwap', name: 'VWAP (session)', short: 'VWAP', category: 'volume', overlay: true, inputs: [src('hlc3')],
    plots: [line('vwap', 'VWAP', C.blue, 2)], compute: (b, p) => [sessionVwap(b, s(p), 1)[0]!],
  }),
  def({
    id: 'rolling-vwap', name: 'Rolling VWAP', short: 'RVWAP', category: 'volume', overlay: true, inputs: [len(20), src('hlc3')],
    plots: [line('v', 'RVWAP', C.purple, 2)],
    compute: (b, p) => [m.div(m.sum(m.zip(sourceOf(b, p), b.volume, (x, v) => x * v), n(p, 'length')), m.sum(b.volume.slice(0, b.length), n(p, 'length')))],
  }),
  def({
    id: 'ichimoku', name: 'Ichimoku cloud', short: 'Ichimoku', category: 'trend', overlay: true,
    description: 'Leading spans are shifted forward by the displacement; values beyond the last bar are not drawn.',
    inputs: [len(9, 'conv', 'Conversion'), len(26, 'base', 'Base'), len(52, 'spanB', 'Span B'), len(26, 'disp', 'Displacement')],
    plots: [line('conv', 'Conversion', C.blue, 1), line('base', 'Base', C.red, 1), line('lag', 'Lagging span', C.green, 1), line('a', 'Leading span A', '#A5D6A7', 1), line('b', 'Leading span B', '#EF9A9A', 1)],
    fills: [{ a: 'a', b: 'b', color: 'rgba(76,175,80,0.16)', colorDown: 'rgba(242,54,69,0.16)' }],
    compute: (b, p) => {
      const dc = (l: number): Arr => m.zip(m.highest(b.high, l), m.lowest(b.low, l), (x, y) => (x + y) / 2);
      const conv = dc(n(p, 'conv'));
      const base = dc(n(p, 'base'));
      const d = n(p, 'disp');
      return [conv, base, m.shift(b.close.slice(0, b.length), -(d - 1)), m.shift(m.zip(conv, base, (x, y) => (x + y) / 2), d - 1), m.shift(dc(n(p, 'spanB')), d - 1)];
    },
  }),
  def({
    id: 'psar', name: 'Parabolic SAR', short: 'SAR', category: 'trend', overlay: true,
    inputs: [num('start', 'Start', 0.02, 0.01), num('inc', 'Increment', 0.02, 0.01), num('max', 'Maximum', 0.2, 0.05)],
    plots: [line('up', 'SAR long', C.green, 1), line('dn', 'SAR short', C.red, 1)],
    compute: (b, p) => sar(b, n(p, 'start'), n(p, 'inc'), n(p, 'max')),
  }),
  def({
    id: 'supertrend', name: 'SuperTrend', short: 'SuperTrend', category: 'trend', overlay: true,
    inputs: [len(10, 'length', 'ATR length'), num('mult', 'Factor', 3, 0.5)],
    plots: [line('up', 'Up trend', C.green, 2), line('dn', 'Down trend', C.red, 2)],
    compute: (b, p) => supertrend(b, n(p, 'length'), n(p, 'mult')),
  }),
  def({
    id: 'volatility-stop', name: 'Volatility stop', short: 'VStop', category: 'trend', overlay: true,
    inputs: [len(20, 'length', 'ATR length'), num('mult', 'Multiplier', 2, 0.5)],
    plots: [line('up', 'Long stop', C.green, 1), line('dn', 'Short stop', C.red, 1)],
    compute: (b, p) => volStop(b, n(p, 'length'), n(p, 'mult')),
  }),
  def({
    id: 'chandelier', name: 'Chandelier exit', short: 'CE', category: 'trend', overlay: true,
    inputs: [len(22), num('mult', 'ATR multiplier', 3, 0.5)],
    plots: [line('long', 'Long stop', C.green, 1), line('short', 'Short stop', C.red, 1)],
    compute: (b, p) => {
      const a = m.mul(m.atr(b, n(p, 'length')), n(p, 'mult'));
      return [m.sub(m.highest(b.high, n(p, 'length')), a), m.add(m.lowest(b.low, n(p, 'length')), a)];
    },
  }),
  def({
    id: 'chande-kroll', name: 'Chande Kroll stop', short: 'CKS', category: 'trend', overlay: true,
    inputs: [len(10, 'p', 'ATR length'), num('x', 'Multiplier', 1, 0.5), len(9, 'q', 'Stop length')],
    plots: [line('long', 'Stop long', C.green, 1), line('short', 'Stop short', C.red, 1)],
    compute: (b, p) => {
      const a = m.mul(m.atr(b, n(p, 'p')), n(p, 'x'));
      const fh = m.sub(m.highest(b.high, n(p, 'p')), a);
      const fl = m.add(m.lowest(b.low, n(p, 'p')), a);
      return [m.lowest(fl, n(p, 'q')), m.highest(fh, n(p, 'q'))];
    },
  }),
  def({
    id: 'alligator', name: 'Williams alligator', short: 'Alligator', category: 'trend', overlay: true,
    inputs: [len(13, 'jaw', 'Jaw length'), len(8, 'teeth', 'Teeth length'), len(5, 'lips', 'Lips length')],
    plots: [line('jaw', 'Jaw', C.blue), line('teeth', 'Teeth', C.red), line('lips', 'Lips', C.green)],
    compute: (b, p) => {
      const hl = m.source(b, 'hl2');
      return [m.shift(m.rma(hl, n(p, 'jaw')), 8), m.shift(m.rma(hl, n(p, 'teeth')), 5), m.shift(m.rma(hl, n(p, 'lips')), 3)];
    },
  }),
  def({
    id: 'zigzag', name: 'Zig zag', short: 'ZigZag', category: 'trend', overlay: true,
    inputs: [num('dev', 'Deviation %', 5, 0.5)], plots: [line('z', 'ZigZag', C.orange, 2)],
    compute: (b, p) => [zigzag(b, n(p, 'dev'))],
  }),
  def({
    id: 'swing-levels', name: 'Swing highs and lows', short: 'Swings', category: 'trend', overlay: true,
    inputs: [len(5, 'lr', 'Left/right bars')], plots: [line('h', 'Swing high', C.red, 1), line('l', 'Swing low', C.green, 1)],
    compute: (b, p) => swings(b, n(p, 'lr')),
  }),
  def({
    id: 'prev-period-hl', name: 'Previous period high/low', short: 'Prev H/L', category: 'trend', overlay: true,
    description: 'Previous day on intraday charts, previous week on daily, previous month above.', inputs: [],
    plots: [line('h', 'High', C.red, 1), line('l', 'Low', C.green, 1), line('c', 'Close', C.gray, 1)],
    compute: (b) => {
      const r = prevPeriod(b);
      return [r.h, r.l, r.c];
    },
  }),
  def({ id: 'pivots-standard', name: 'Pivot points standard', short: 'Pivots', category: 'trend', overlay: true, inputs: [], plots: pivotPlots, compute: pivots('standard') }),
  def({ id: 'pivots-fibonacci', name: 'Pivot points Fibonacci', short: 'Fib pivots', category: 'trend', overlay: true, inputs: [], plots: pivotPlots, compute: pivots('fibonacci') }),
  def({ id: 'pivots-camarilla', name: 'Pivot points Camarilla', short: 'Camarilla', category: 'trend', overlay: true, inputs: [], plots: pivotPlots, compute: pivots('camarilla') }),
  def({ id: 'pivots-woodie', name: 'Pivot points Woodie', short: 'Woodie', category: 'trend', overlay: true, inputs: [], plots: pivotPlots, compute: pivots('woodie') }),
];
