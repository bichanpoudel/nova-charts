import * as m from '../math';
import type { Arr } from '../math';
import type { IndicatorBars, IndicatorCategory, IndicatorDefinition, InputSpec, LevelSpec, PlotSpec } from '../types';
import { C, cols, hist, len, levels, line, n, num, s, sel, sourceOf, src } from './common';

const fin = Number.isFinite;
const YEAR_MS = 365.25 * 86_400_000;

function pane(
  id: string,
  name: string,
  short: string,
  category: IndicatorCategory,
  inputs: InputSpec[],
  plots: PlotSpec[],
  compute: (b: IndicatorBars, p: Record<string, number | string | boolean>) => Arr[],
  lv?: LevelSpec[],
): IndicatorDefinition {
  return { id, name, short, category, overlay: false, incremental: true, inputs, plots, compute, ...(lv ? { levels: lv } : {}) };
}

const H = (b: IndicatorBars): Arr => m.source(b, 'high');
const L = (b: IndicatorBars): Arr => m.source(b, 'low');
const Cl = (b: IndicatorBars): Arr => m.source(b, 'close');
const O = (b: IndicatorBars): Arr => m.source(b, 'open');
const V = m.volume0;
const idx = (k: number): Arr => m.each(k, (i) => i);
const periodsPerYear = (b: IndicatorBars): number => YEAR_MS / Math.max(1, b.intervalMs);

/** Recursive smoothing x[i] = x[i-1] + k * (v - x[i-1]) seeded at the first finite value. */
function smooth(a: Arr, k: number): Arr {
  return m.scan(a.length, 1, { x: NaN }, ([o], i, st) => {
    const v = a[i]!;
    if (!fin(v)) return;
    st.x = fin(st.x) ? st.x + k * (v - st.x) : v;
    o![i] = st.x;
  })[0]!;
}

function macd(a: Arr, f: number, sl: number, sg: number): Arr[] {
  const line2 = m.sub(m.ema(a, f), m.ema(a, sl));
  const sig = m.ema(line2, sg);
  return [m.sub(line2, sig), line2, sig];
}

function dmi(b: IndicatorBars, p: number, ap: number): Arr[] {
  const up = (i: number): number => (i > 0 ? b.high[i]! - b.high[i - 1]! : 0);
  const dn = (i: number): number => (i > 0 ? b.low[i - 1]! - b.low[i]! : 0);
  const pdm = m.each(b.length, (i) => (up(i) > dn(i) && up(i) > 0 ? up(i) : 0));
  const ndm = m.each(b.length, (i) => (dn(i) > up(i) && dn(i) > 0 ? dn(i) : 0));
  const tr = m.rma(m.trueRange(b), p);
  const pdi = m.zip(m.rma(pdm, p), tr, (x, t) => (100 * x) / t);
  const ndi = m.zip(m.rma(ndm, p), tr, (x, t) => (100 * x) / t);
  const dx = m.zip(pdi, ndi, (x, y) => (x + y === 0 ? 0 : (100 * Math.abs(x - y)) / (x + y)));
  return [pdi, ndi, m.rma(dx, ap)];
}

function mfv(b: IndicatorBars): Arr {
  return m.map(V(b), (v, i) => {
    const h = b.high[i]!;
    const l = b.low[i]!;
    return h === l ? 0 : (((b.close[i]! - l) - (h - b.close[i]!)) / (h - l)) * v;
  });
}

function percentRank(a: Arr, p: number): Arr {
  return m.map(a, (v, i) => {
    if (i < p || !fin(v)) return NaN;
    let c = 0;
    for (let j = i - p; j < i; j++) if (a[j]! < v) c++;
    return (100 * c) / p;
  });
}

function moments(a: Arr, p: number, k: 3 | 4): Arr {
  return m.rolling(a, p, (x, f, t) => {
    const cnt = t - f + 1;
    let mu = 0;
    for (let i = f; i <= t; i++) mu += x[i]!;
    mu /= cnt;
    let m2 = 0;
    let mk = 0;
    for (let i = f; i <= t; i++) {
      const d = x[i]! - mu;
      m2 += d * d;
      mk += d ** k;
    }
    m2 /= cnt;
    mk /= cnt;
    return m2 === 0 ? 0 : mk / m2 ** (k / 2) - (k === 4 ? 3 : 0);
  });
}

const logRet = (b: IndicatorBars): Arr => m.map(Cl(b), (c, i) => (i > 0 ? Math.log(c / b.close[i - 1]!) : NaN));

function streak(c: Arr): Arr {
  return m.scan(c.length, 1, { run: 0 }, ([o], i, st) => {
    const d = i > 0 ? c[i]! - c[i - 1]! : 0;
    const prev = st.run;
    o![i] = st.run = d > 0 ? (prev > 0 ? prev + 1 : 1) : d < 0 ? (prev < 0 ? prev - 1 : -1) : 0;
  })[0]!;
}

function laguerre(a: Arr, g: number): Arr {
  return m.scan(a.length, 1, { l0: 0, l1: 0, l2: 0, l3: 0, first: true }, ([o], i, st) => {
    const v = a[i]!;
    if (!fin(v)) return;
    if (st.first) {
      st.l0 = st.l1 = st.l2 = st.l3 = v;
      st.first = false;
    }
    let { l0, l1, l2, l3 } = st;
    const p0 = l0;
    const p1 = l1;
    const p2 = l2;
    l0 = (1 - g) * v + g * l0;
    l1 = -g * l0 + p0 + g * l1;
    l2 = -g * l1 + p1 + g * l2;
    l3 = -g * l2 + p2 + g * l3;
    let cu = 0;
    let cd = 0;
    for (const [x, y] of [
      [l0, l1],
      [l1, l2],
      [l2, l3],
    ] as const) {
      if (x >= y) cu += x - y;
      else cd += y - x;
    }
    st.l0 = l0;
    st.l1 = l1;
    st.l2 = l2;
    st.l3 = l3;
    o![i] = cu + cd === 0 ? 50 : (100 * cu) / (cu + cd);
  })[0]!;
}

function stc(a: Arr, f: number, sl: number, cyc: number): Arr {
  const mac = m.sub(m.ema(a, f), m.ema(a, sl));
  const k1 = m.stochK(mac, mac, mac, cyc);
  const d1 = smooth(k1, 0.5);
  const k2 = m.stochK(d1, d1, d1, cyc);
  return smooth(k2, 0.5);
}

function fisher(b: IndicatorBars, p: number): Arr[] {
  const hl = m.source(b, 'hl2');
  const hh = m.highest(hl, p);
  const ll = m.lowest(hl, p);
  const f = m.scan(b.length, 1, { v: 0, fp: 0 }, ([o], i, st) => {
    if (!fin(hh[i]!)) return;
    const r = hh[i]! - ll[i]!;
    const v = 0.66 * (r === 0 ? 0 : (hl[i]! - ll[i]!) / r - 0.5) + 0.67 * st.v;
    st.v = Math.max(-0.999, Math.min(0.999, v));
    st.fp = 0.5 * Math.log((1 + st.v) / (1 - st.v)) + 0.5 * st.fp;
    o![i] = st.fp;
  })[0]!;
  return [f, m.shift(f, 1)];
}

function rvigor(b: IndicatorBars, p: number): Arr[] {
  const co = m.sub(Cl(b), O(b));
  const hl = m.sub(H(b), L(b));
  const sw = (a: Arr): Arr => m.map(a, (v, i) => (i >= 3 ? (v + 2 * a[i - 1]! + 2 * a[i - 2]! + a[i - 3]!) / 6 : NaN));
  const r = m.div(m.sum(sw(co), p), m.sum(sw(hl), p));
  return [r, sw(r)];
}

function nviPvi(b: IndicatorBars, negative: boolean): Arr {
  return m.scan(b.length, 1, { x: 1000 }, ([o], i, st) => {
    if (i > 0) {
      const vc = b.volume[i]! - b.volume[i - 1]!;
      if (negative ? vc < 0 : vc > 0) st.x *= b.close[i]! / b.close[i - 1]!;
    }
    o![i] = st.x;
  })[0]!;
}

function obv(b: IndicatorBars): Arr {
  const v = V(b);
  return m.cum(m.map(v, (x, i) => (i === 0 ? 0 : b.close[i]! > b.close[i - 1]! ? x : b.close[i]! < b.close[i - 1]! ? -x : 0)));
}

function ultimate(b: IndicatorBars, a1: number, a2: number, a3: number): Arr {
  const bp = m.map(Cl(b), (c, i) => c - Math.min(b.low[i]!, i > 0 ? b.close[i - 1]! : b.low[i]!));
  const tr = m.trueRange(b);
  const avg = (p: number): Arr => m.div(m.sum(bp, p), m.sum(tr, p));
  const x = avg(a1);
  const y = avg(a2);
  const z = avg(a3);
  return m.map(x, (v, i) => (100 * (4 * v + 2 * y[i]! + z[i]!)) / 7);
}

const signalLine = (a: Arr, p: number): Arr[] => [a, m.ema(a, p)];
const SIG = (title = 'Signal'): PlotSpec => line('signal', title, C.orange, 1);
const MAIN = (title: string, color = C.blue): PlotSpec => line('v', title, color);

export const PANES: IndicatorDefinition[] = [
  // ---- oscillators --------------------------------------------------------------------
  pane('rsi', 'Relative strength index', 'RSI', 'oscillators', [len(14), src(), len(14, 'maLength', 'MA length')], [MAIN('RSI', C.purple), line('ma', 'RSI MA', C.yellow, 1)], (b, p) => {
    const r = m.rsi(sourceOf(b, p), n(p, 'length'));
    return [r, m.sma(r, n(p, 'maLength'))];
  }, levels(70, 50, 30)),
  pane('stoch', 'Stochastic', 'Stoch', 'oscillators', [len(14, 'k', '%K length'), len(3, 'smooth', '%K smoothing'), len(3, 'd', '%D smoothing')], [line('k', '%K', C.blue), line('d', '%D', C.orange)], (b, p) => {
    const k = m.sma(m.stochK(Cl(b), H(b), L(b), n(p, 'k')), n(p, 'smooth'));
    return [k, m.sma(k, n(p, 'd'))];
  }, levels(80, 20)),
  pane('stoch-rsi', 'Stochastic RSI', 'Stoch RSI', 'oscillators', [len(14, 'rsi', 'RSI length'), len(14, 'k', 'Stochastic length'), len(3, 'smooth', '%K smoothing'), len(3, 'd', '%D smoothing'), src()], [line('k', '%K', C.blue), line('d', '%D', C.orange)], (b, p) => {
    const r = m.rsi(sourceOf(b, p), n(p, 'rsi'));
    const k = m.sma(m.stochK(r, r, r, n(p, 'k')), n(p, 'smooth'));
    return [k, m.sma(k, n(p, 'd'))];
  }, levels(80, 20)),
  pane('macd', 'MACD', 'MACD', 'oscillators', [len(12, 'fast', 'Fast'), len(26, 'slow', 'Slow'), len(9, 'signal', 'Signal'), src()], [hist('hist', 'Histogram', '#26A69A', '#EF5350'), line('macd', 'MACD', C.blue), line('signal', 'Signal', C.orange)], (b, p) => macd(sourceOf(b, p), n(p, 'fast'), n(p, 'slow'), n(p, 'signal')), levels(0)),
  pane('cci', 'Commodity channel index', 'CCI', 'oscillators', [len(20), src('hlc3')], [MAIN('CCI', C.teal)], (b, p) => {
    const a = sourceOf(b, p);
    const L2 = n(p, 'length');
    const ma = m.sma(a, L2);
    const md = m.rolling(a, L2, (x, f, t) => {
      let mu = 0;
      for (let i = f; i <= t; i++) mu += x[i]!;
      mu /= t - f + 1;
      let d = 0;
      for (let i = f; i <= t; i++) d += Math.abs(x[i]! - mu);
      return d / (t - f + 1);
    });
    return [m.map(a, (v, i) => (md[i] === 0 ? 0 : (v - ma[i]!) / (0.015 * md[i]!)))];
  }, levels(100, 0, -100)),
  pane('williams-r', 'Williams %R', '%R', 'oscillators', [len(14)], [MAIN('%R', C.purple)], (b, p) => [m.map(m.stochK(Cl(b), H(b), L(b), n(p, 'length')), (k) => k - 100)], levels(-20, -50, -80)),
  pane('awesome', 'Awesome oscillator', 'AO', 'oscillators', [len(5, 'fast', 'Fast'), len(34, 'slow', 'Slow')], [cols('ao', 'AO')], (b, p) => {
    const hl = m.source(b, 'hl2');
    return [m.sub(m.sma(hl, n(p, 'fast')), m.sma(hl, n(p, 'slow')))];
  }, levels(0)),
  pane('accelerator', 'Accelerator oscillator', 'AC', 'oscillators', [len(5, 'fast', 'Fast'), len(34, 'slow', 'Slow')], [cols('ac', 'AC')], (b, p) => {
    const hl = m.source(b, 'hl2');
    const ao = m.sub(m.sma(hl, n(p, 'fast')), m.sma(hl, n(p, 'slow')));
    return [m.sub(ao, m.sma(ao, 5))];
  }, levels(0)),
  pane('ultimate', 'Ultimate oscillator', 'UO', 'oscillators', [len(7, 'a', 'Fast'), len(14, 'b', 'Middle'), len(28, 'c', 'Slow')], [MAIN('UO', C.red)], (b, p) => [ultimate(b, n(p, 'a'), n(p, 'b'), n(p, 'c'))], levels(70, 30)),
  pane('cmo', 'Chande momentum oscillator', 'CMO', 'oscillators', [len(9), src()], [MAIN('CMO', C.blue)], (b, p) => {
    const ch = m.change(sourceOf(b, p));
    const up = m.sum(m.map(ch, (d) => (d > 0 ? d : 0)), n(p, 'length'));
    const dn = m.sum(m.map(ch, (d) => (d < 0 ? -d : 0)), n(p, 'length'));
    return [m.zip(up, dn, (u, d) => (u + d === 0 ? 0 : (100 * (u - d)) / (u + d)))];
  }, levels(50, 0, -50)),
  pane('dpo', 'Detrended price oscillator', 'DPO', 'oscillators', [len(21)], [MAIN('DPO', C.green)], (b, p) => {
    const L2 = n(p, 'length');
    // Non-centred DPO: close minus the SMA displaced (length / 2 + 1) bars back.
    const back = Math.floor(L2 / 2) + 1;
    return [m.sub(Cl(b), m.shift(m.sma(Cl(b), L2), back))];
  }, levels(0)),
  pane('ppo', 'Percentage price oscillator', 'PPO', 'oscillators', [len(12, 'fast', 'Fast'), len(26, 'slow', 'Slow'), len(9, 'signal', 'Signal'), src()], [hist('hist', 'Histogram'), line('ppo', 'PPO', C.blue), SIG()], (b, p) => {
    const a = sourceOf(b, p);
    const sl = m.ema(a, n(p, 'slow'));
    const ppo = m.zip(m.sub(m.ema(a, n(p, 'fast')), sl), sl, (d, x) => (100 * d) / x);
    const sig = m.ema(ppo, n(p, 'signal'));
    return [m.sub(ppo, sig), ppo, sig];
  }, levels(0)),
  pane('apo', 'Absolute price oscillator', 'APO', 'oscillators', [len(10, 'fast', 'Fast'), len(20, 'slow', 'Slow'), src()], [MAIN('APO', C.teal)], (b, p) => [m.sub(m.ema(sourceOf(b, p), n(p, 'fast')), m.ema(sourceOf(b, p), n(p, 'slow')))], levels(0)),
  pane('trix', 'TRIX', 'TRIX', 'oscillators', [len(18), len(9, 'signal', 'Signal')], [MAIN('TRIX', C.red), SIG()], (b, p) => {
    const e = m.ema(m.ema(m.ema(Cl(b), n(p, 'length')), n(p, 'length')), n(p, 'length'));
    // 10000 × one-bar change of ln(triple EMA): the usual TRIX scale.
    return signalLine(m.map(e, (v, i) => (i > 0 ? 10000 * (Math.log(v) - Math.log(e[i - 1]!)) : NaN)), n(p, 'signal'));
  }, levels(0)),
  pane('tsi', 'True strength index', 'TSI', 'oscillators', [len(25, 'long', 'Long'), len(13, 'short', 'Short'), len(13, 'signal', 'Signal')], [MAIN('TSI', C.blue), SIG()], (b, p) => {
    const ch = m.change(Cl(b));
    const ds = (a: Arr): Arr => m.ema(m.ema(a, n(p, 'long')), n(p, 'short'));
    return signalLine(m.zip(ds(ch), ds(m.map(ch, Math.abs)), (x, y) => (100 * x) / y), n(p, 'signal'));
  }, levels(0)),
  pane('smi', 'Stochastic momentum index', 'SMI', 'oscillators', [len(10, 'k', '%K length'), len(3, 'd', '%D length'), len(10, 'signal', 'Signal')], [MAIN('SMI', C.blue), SIG()], (b, p) => {
    const hh = m.highest(H(b), n(p, 'k'));
    const ll = m.lowest(L(b), n(p, 'k'));
    const rel = m.map(Cl(b), (c, i) => c - (hh[i]! + ll[i]!) / 2);
    const rng = m.sub(hh, ll);
    const ds = (a: Arr): Arr => m.ema(m.ema(a, n(p, 'd')), n(p, 'd'));
    return signalLine(m.zip(ds(rel), ds(rng), (x, y) => (y === 0 ? 0 : (200 * x) / y)), n(p, 'signal'));
  }, levels(40, 0, -40)),
  pane('rvgi', 'Relative vigor index', 'RVGI', 'oscillators', [len(10)], [MAIN('RVGI', C.green), SIG()], (b, p) => rvigor(b, n(p, 'length')), levels(0)),
  pane('fisher', 'Fisher transform', 'Fisher', 'oscillators', [len(9)], [MAIN('Fisher', C.blue), line('trigger', 'Trigger', C.orange, 1)], (b, p) => fisher(b, n(p, 'length')), levels(1.5, 0, -1.5)),
  pane('connors-rsi', 'Connors RSI', 'CRSI', 'oscillators', [len(3, 'rsi', 'RSI length'), len(2, 'streak', 'Up/down length'), len(100, 'rank', 'ROC rank length')], [MAIN('CRSI', C.purple)], (b, p) => {
    const c = Cl(b);
    const a = m.rsi(c, n(p, 'rsi'));
    const st = m.rsi(streak(c), n(p, 'streak'));
    const pr = percentRank(m.roc(c, 1), n(p, 'rank'));
    return [m.map(a, (v, i) => (v + st[i]! + pr[i]!) / 3)];
  }, levels(70, 30)),
  pane('coppock', 'Coppock curve', 'Coppock', 'oscillators', [len(10, 'wma', 'WMA length'), len(14, 'long', 'Long ROC'), len(11, 'short', 'Short ROC')], [MAIN('Coppock', C.teal)], (b, p) => [m.wma(m.add(m.roc(Cl(b), n(p, 'long')), m.roc(Cl(b), n(p, 'short'))), n(p, 'wma'))], levels(0)),
  pane('kst', 'Know sure thing', 'KST', 'oscillators', [len(9, 'signal', 'Signal')], [MAIN('KST', C.green), SIG()], (b, p) => {
    const c = Cl(b);
    const r = (rl: number, sl: number): Arr => m.sma(m.roc(c, rl), sl);
    const a = r(10, 10);
    const b2 = r(15, 10);
    const c2 = r(20, 10);
    const d = r(30, 15);
    const k = m.map(a, (v, i) => v + 2 * b2[i]! + 3 * c2[i]! + 4 * d[i]!);
    return [k, m.sma(k, n(p, 'signal'))];
  }, levels(0)),
  pane('stc', 'Schaff trend cycle', 'STC', 'oscillators', [len(23, 'fast', 'Fast'), len(50, 'slow', 'Slow'), len(10, 'cycle', 'Cycle')], [MAIN('STC', C.red)], (b, p) => [stc(Cl(b), n(p, 'fast'), n(p, 'slow'), n(p, 'cycle'))], levels(75, 25)),
  pane('laguerre-rsi', 'Laguerre RSI', 'LRSI', 'oscillators', [num('gamma', 'Gamma', 0.5, 0.05), src()], [MAIN('LRSI', C.purple)], (b, p) => [laguerre(sourceOf(b, p), n(p, 'gamma'))], levels(80, 20)),
  pane('bop', 'Balance of power', 'BOP', 'oscillators', [len(1, 'length', 'Smoothing')], [MAIN('BOP', C.red)], (b, p) => [m.sma(m.map(Cl(b), (c, i) => (b.high[i] === b.low[i] ? 0 : (c - b.open[i]!) / (b.high[i]! - b.low[i]!))), n(p, 'length'))], levels(0)),
  pane('percent-b', 'Bollinger bands %B', '%B', 'oscillators', [len(20), src(), num('mult', 'StdDev', 2)], [MAIN('%B', C.teal)], (b, p) => {
    const a = sourceOf(b, p);
    const ma = m.sma(a, n(p, 'length'));
    const d = m.mul(m.stdev(a, n(p, 'length')), n(p, 'mult'));
    return [m.map(a, (v, i) => (d[i] === 0 ? 0.5 : (v - (ma[i]! - d[i]!)) / (2 * d[i]!)))];
  }, levels(1, 0.5, 0)),
  pane('elder-ray', 'Elder ray index', 'Elder Ray', 'oscillators', [len(13)], [hist('bull', 'Bull power'), hist('bear', 'Bear power')], (b, p) => {
    const e = m.ema(Cl(b), n(p, 'length'));
    return [m.sub(H(b), e), m.sub(L(b), e)];
  }, levels(0)),
  pane('bull-bear-power', 'Bull bear power', 'BBP', 'oscillators', [len(13)], [hist('bbp', 'BBP')], (b, p) => {
    const e = m.ema(Cl(b), n(p, 'length'));
    return [m.map(e, (x, i) => b.high[i]! - x + (b.low[i]! - x))];
  }, levels(0)),
  pane('qstick', 'QStick', 'QStick', 'oscillators', [len(14)], [MAIN('QStick', C.orange)], (b, p) => [m.sma(m.sub(Cl(b), O(b)), n(p, 'length'))], levels(0)),
  pane('demarker', 'DeMarker', 'DeM', 'oscillators', [len(14)], [MAIN('DeM', C.blue)], (b, p) => {
    const mx = m.map(H(b), (h, i) => (i > 0 && h > b.high[i - 1]! ? h - b.high[i - 1]! : 0));
    const mn = m.map(L(b), (l, i) => (i > 0 && l < b.low[i - 1]! ? b.low[i - 1]! - l : 0));
    const a = m.sma(mx, n(p, 'length'));
    const c = m.sma(mn, n(p, 'length'));
    return [m.zip(a, c, (x, y) => (x + y === 0 ? 0.5 : x / (x + y)))];
  }, levels(0.7, 0.3)),
  pane('rmi', 'Relative momentum index', 'RMI', 'oscillators', [len(14), len(5, 'momentum', 'Momentum')], [MAIN('RMI', C.purple)], (b, p) => {
    const ch = m.change(Cl(b), n(p, 'momentum'));
    const up = m.rma(m.map(ch, (d) => (fin(d) ? Math.max(d, 0) : NaN)), n(p, 'length'));
    const dn = m.rma(m.map(ch, (d) => (fin(d) ? Math.max(-d, 0) : NaN)), n(p, 'length'));
    return [m.zip(up, dn, (u, d) => (u + d === 0 ? 50 : (100 * u) / (u + d)))];
  }, levels(70, 30)),
  pane('cfo', 'Chande forecast oscillator', 'CFO', 'oscillators', [len(14), src()], [MAIN('CFO', C.teal)], (b, p) => {
    const a = sourceOf(b, p);
    return [m.zip(a, m.linreg(a, n(p, 'length')), (x, f) => (100 * (x - f)) / x)];
  }, levels(0)),
  pane('disparity', 'Disparity index', 'DI', 'oscillators', [len(14), sel('type', 'MA type', m.MA_TYPES), src()], [MAIN('Disparity', C.orange)], (b, p) => {
    const a = sourceOf(b, p);
    return [m.zip(a, m.ma(s(p, 'type'), a, n(p, 'length'), b.volume), (x, y) => (100 * (x - y)) / y)];
  }, levels(0)),
  pane('psy', 'Psychological line', 'PSY', 'oscillators', [len(12)], [MAIN('PSY', C.green)], (b, p) => [m.sma(m.map(m.change(Cl(b)), (d) => (fin(d) ? (d > 0 ? 100 : 0) : NaN)), n(p, 'length'))], levels(75, 25)),
  pane('kdj', 'KDJ', 'KDJ', 'oscillators', [len(9)], [line('k', 'K', C.blue), line('d', 'D', C.orange), line('j', 'J', C.purple)], (b, p) => {
    const rsv = m.stochK(Cl(b), H(b), L(b), n(p, 'length'));
    const k = smooth(rsv, 1 / 3);
    const d = smooth(k, 1 / 3);
    return [k, d, m.zip(k, d, (x, y) => 3 * x - 2 * y)];
  }, levels(80, 20)),
  pane('aroon-osc', 'Aroon oscillator', 'Aroon Osc', 'oscillators', [len(14)], [MAIN('Aroon Osc', C.blue)], (b, p) => {
    const L2 = n(p, 'length');
    const up = m.map(m.barsSinceExtreme(H(b), L2, true), (k) => (100 * (L2 - k)) / L2);
    const dn = m.map(m.barsSinceExtreme(L(b), L2, false), (k) => (100 * (L2 - k)) / L2);
    return [m.sub(up, dn)];
  }, levels(0)),
  pane('imi', 'Intraday momentum index', 'IMI', 'oscillators', [len(14)], [MAIN('IMI', C.red)], (b, p) => {
    const g = m.sum(m.map(Cl(b), (c, i) => Math.max(0, c - b.open[i]!)), n(p, 'length'));
    const l2 = m.sum(m.map(Cl(b), (c, i) => Math.max(0, b.open[i]! - c)), n(p, 'length'));
    return [m.zip(g, l2, (x, y) => (x + y === 0 ? 50 : (100 * x) / (x + y)))];
  }, levels(70, 30)),
  // ---- momentum and trend strength -----------------------------------------------------
  pane('momentum', 'Momentum', 'Mom', 'momentum', [len(10), src()], [MAIN('Momentum', C.blue)], (b, p) => [m.change(sourceOf(b, p), n(p, 'length'))], levels(0)),
  pane('roc', 'Rate of change', 'ROC', 'momentum', [len(9), src()], [MAIN('ROC', C.teal)], (b, p) => [m.roc(sourceOf(b, p), n(p, 'length'))], levels(0)),
  pane('adx', 'Average directional index', 'ADX', 'momentum', [len(14, 'length', 'DI length'), len(14, 'smooth', 'ADX smoothing')], [MAIN('ADX', C.red)], (b, p) => [dmi(b, n(p, 'length'), n(p, 'smooth'))[2]!], levels(25)),
  pane('dmi', 'Directional movement index', 'DMI', 'momentum', [len(14, 'length', 'DI length'), len(14, 'smooth', 'ADX smoothing')], [line('pdi', '+DI', C.blue), line('ndi', '-DI', C.orange), line('adx', 'ADX', C.red)], (b, p) => dmi(b, n(p, 'length'), n(p, 'smooth'))),
  pane('aroon', 'Aroon', 'Aroon', 'momentum', [len(14)], [line('up', 'Aroon up', C.orange), line('down', 'Aroon down', C.blue)], (b, p) => {
    const L2 = n(p, 'length');
    return [m.map(m.barsSinceExtreme(H(b), L2, true), (k) => (100 * (L2 - k)) / L2), m.map(m.barsSinceExtreme(L(b), L2, false), (k) => (100 * (L2 - k)) / L2)];
  }),
  pane('vortex', 'Vortex indicator', 'VI', 'momentum', [len(14)], [line('plus', 'VI+', C.blue), line('minus', 'VI-', C.red)], (b, p) => {
    const vp = m.map(H(b), (h, i) => (i > 0 ? Math.abs(h - b.low[i - 1]!) : NaN));
    const vm = m.map(L(b), (l, i) => (i > 0 ? Math.abs(l - b.high[i - 1]!) : NaN));
    const tr = m.sum(m.trueRange(b), n(p, 'length'));
    return [m.div(m.sum(vp, n(p, 'length')), tr), m.div(m.sum(vm, n(p, 'length')), tr)];
  }, levels(1)),
  pane('chop', 'Choppiness index', 'CHOP', 'momentum', [len(14)], [MAIN('CHOP', C.blue)], (b, p) => {
    const L2 = n(p, 'length');
    const s1 = m.sum(m.trueRange(b), L2);
    const r = m.sub(m.highest(H(b), L2), m.lowest(L(b), L2));
    return [m.zip(s1, r, (x, y) => (y === 0 ? NaN : (100 * Math.log10(x / y)) / Math.log10(L2)))];
  }, levels(61.8, 38.2)),
  pane('mass-index', 'Mass index', 'MI', 'momentum', [len(10)], [MAIN('Mass', C.purple)], (b, p) => {
    const e1 = m.ema(m.sub(H(b), L(b)), 9);
    return [m.sum(m.div(e1, m.ema(e1, 9)), n(p, 'length'))];
  }, levels(27, 26.5)),
  pane('linreg-slope', 'Linear regression slope', 'LR Slope', 'momentum', [len(14), src()], [MAIN('Slope', C.green)], (b, p) => [m.linreg(sourceOf(b, p), n(p, 'length'), 'slope')], levels(0)),
  pane('tii', 'Trend intensity index', 'TII', 'momentum', [len(60), src()], [MAIN('TII', C.orange)], (b, p) => {
    const a = sourceOf(b, p);
    const half = Math.max(1, Math.floor(n(p, 'length') / 2));
    const dev = m.sub(a, m.sma(a, n(p, 'length')));
    const pos = m.sum(m.map(dev, (d) => (fin(d) ? Math.max(d, 0) : NaN)), half);
    const ab = m.sum(m.map(dev, (d) => (fin(d) ? Math.abs(d) : NaN)), half);
    return [m.zip(pos, ab, (x, y) => (y === 0 ? 50 : (100 * x) / y))];
  }, levels(80, 20)),
  pane('rwi', 'Random walk index', 'RWI', 'momentum', [len(14)], [line('hi', 'RWI high', C.green), line('lo', 'RWI low', C.red)], (b, p) => {
    const L2 = n(p, 'length');
    const a = m.atr(b, L2);
    const d = Math.sqrt(L2);
    return [m.map(H(b), (h, i) => (i >= L2 ? (h - b.low[i - L2]!) / (a[i]! * d) : NaN)), m.map(L(b), (l, i) => (i >= L2 ? (b.high[i - L2]! - l) / (a[i]! * d) : NaN))];
  }, levels(1)),
  pane('vhf', 'Vertical horizontal filter', 'VHF', 'momentum', [len(28)], [MAIN('VHF', C.teal)], (b, p) => {
    const c = Cl(b);
    const L2 = n(p, 'length');
    return [m.div(m.sub(m.highest(c, L2), m.lowest(c, L2)), m.sum(m.map(m.change(c), Math.abs), L2))];
  }),
  pane('efficiency-ratio', 'Efficiency ratio', 'ER', 'momentum', [len(10), src()], [MAIN('ER', C.blue)], (b, p) => {
    const a = sourceOf(b, p);
    const L2 = n(p, 'length');
    return [m.div(m.map(m.change(a, L2), Math.abs), m.sum(m.map(m.change(a), Math.abs), L2))];
  }, levels(0.5)),
  pane('gator', 'Gator oscillator', 'Gator', 'momentum', [], [hist('upper', 'Upper'), hist('lower', 'Lower')], (b) => {
    const hl = m.source(b, 'hl2');
    const jaw = m.shift(m.rma(hl, 13), 8);
    const teeth = m.shift(m.rma(hl, 8), 5);
    const lips = m.shift(m.rma(hl, 5), 3);
    return [m.map(m.sub(jaw, teeth), Math.abs), m.map(m.sub(teeth, lips), (x) => -Math.abs(x))];
  }, levels(0)),
  // ---- volatility ---------------------------------------------------------------------------
  pane('atr', 'Average true range', 'ATR', 'volatility', [len(14), sel('type', 'Smoothing', ['RMA', 'SMA', 'EMA', 'WMA'])], [MAIN('ATR', C.red)], (b, p) => [m.ma(s(p, 'type'), m.trueRange(b), n(p, 'length'))]),
  pane('natr', 'Normalized ATR', 'NATR', 'volatility', [len(14)], [MAIN('NATR %', C.red)], (b, p) => [m.zip(m.atr(b, n(p, 'length')), Cl(b), (a, c) => (100 * a) / c)]),
  pane('true-range', 'True range', 'TR', 'volatility', [], [MAIN('TR', C.orange)], (b) => [m.trueRange(b)]),
  pane('stdev', 'Standard deviation', 'StdDev', 'volatility', [len(20), src()], [MAIN('StdDev', C.blue)], (b, p) => [m.stdev(sourceOf(b, p), n(p, 'length'))]),
  pane('historical-volatility', 'Historical volatility', 'HV', 'volatility', [len(20)], [MAIN('HV %', C.purple)], (b, p) => [m.mul(m.stdev(logRet(b), n(p, 'length')), 100 * Math.sqrt(periodsPerYear(b)))]),
  pane('bb-width', 'Bollinger bandwidth', 'BBW', 'volatility', [len(20), src(), num('mult', 'StdDev', 2)], [MAIN('BBW', C.teal)], (b, p) => {
    const a = sourceOf(b, p);
    return [m.zip(m.stdev(a, n(p, 'length')), m.sma(a, n(p, 'length')), (d, x) => (2 * n(p, 'mult') * d) / x)];
  }),
  pane('keltner-width', 'Keltner channel width', 'KCW', 'volatility', [len(20), num('mult', 'Multiplier', 2)], [MAIN('KCW', C.teal)], (b, p) => [m.zip(m.atr(b, 10), m.ema(Cl(b), n(p, 'length')), (a, x) => (2 * n(p, 'mult') * a) / x)]),
  pane('chaikin-volatility', 'Chaikin volatility', 'ChVol', 'volatility', [len(10), len(10, 'roc', 'ROC length')], [MAIN('ChVol', C.orange)], (b, p) => [m.roc(m.ema(m.sub(H(b), L(b)), n(p, 'length')), n(p, 'roc'))], levels(0)),
  pane('ulcer', 'Ulcer index', 'UI', 'volatility', [len(14)], [MAIN('Ulcer', C.red)], (b, p) => {
    const c = Cl(b);
    const hh = m.highest(c, n(p, 'length'));
    return [m.map(m.sma(m.map(c, (v, i) => ((100 * (v - hh[i]!)) / hh[i]!) ** 2), n(p, 'length')), Math.sqrt)];
  }),
  pane('rvi', 'Relative volatility index', 'RVI', 'volatility', [len(10, 'std', 'StdDev length'), len(14)], [MAIN('RVI', C.purple)], (b, p) => {
    const c = Cl(b);
    const sd = m.stdev(c, n(p, 'std'));
    const ch = m.change(c);
    const u = m.ema(m.map(sd, (x, i) => (fin(x) && fin(ch[i]!) ? (ch[i]! > 0 ? x : 0) : NaN)), n(p, 'length'));
    const d = m.ema(m.map(sd, (x, i) => (fin(x) && fin(ch[i]!) ? (ch[i]! <= 0 ? x : 0) : NaN)), n(p, 'length'));
    return [m.zip(u, d, (x, y) => (x + y === 0 ? 50 : (100 * x) / (x + y)))];
  }, levels(80, 20)),
  pane('adr', 'Average range', 'ADR', 'volatility', [len(14)], [MAIN('ADR', C.blue)], (b, p) => [m.sma(m.sub(H(b), L(b)), n(p, 'length'))]),
  pane('garman-klass', 'Garman-Klass volatility', 'GK Vol', 'volatility', [len(20)], [MAIN('GK %', C.green)], (b, p) => {
    const k = 2 * Math.log(2) - 1;
    const x = m.map(Cl(b), (c, i) => 0.5 * Math.log(b.high[i]! / b.low[i]!) ** 2 - k * Math.log(c / b.open[i]!) ** 2);
    return [m.map(m.sma(x, n(p, 'length')), (v) => 100 * Math.sqrt(Math.max(0, v) * periodsPerYear(b)))];
  }),
  pane('parkinson', 'Parkinson volatility', 'Park Vol', 'volatility', [len(20)], [MAIN('Park %', C.orange)], (b, p) => {
    const x = m.map(H(b), (h, i) => Math.log(h / b.low[i]!) ** 2 / (4 * Math.log(2)));
    return [m.map(m.sma(x, n(p, 'length')), (v) => 100 * Math.sqrt(v * periodsPerYear(b)))];
  }),
  // ---- volume -------------------------------------------------------------------------------
  pane('volume', 'Volume with MA', 'Vol', 'volume', [len(20, 'ma', 'MA length')], [cols('vol', 'Volume', 'rgba(8,153,129,0.6)', 'rgba(242,54,69,0.6)'), line('ma', 'Volume MA', C.blue, 1)], (b, p) => [V(b), m.sma(V(b), n(p, 'ma'))]),
  pane('obv', 'On balance volume', 'OBV', 'volume', [len(20, 'ma', 'MA length')], [MAIN('OBV', C.blue), line('ma', 'OBV MA', C.orange, 1)], (b, p) => {
    const o = obv(b);
    return [o, m.sma(o, n(p, 'ma'))];
  }),
  pane('cmf', 'Chaikin money flow', 'CMF', 'volume', [len(20)], [MAIN('CMF', C.green)], (b, p) => [m.div(m.sum(mfv(b), n(p, 'length')), m.sum(V(b), n(p, 'length')))], levels(0)),
  pane('mfi', 'Money flow index', 'MFI', 'volume', [len(14)], [MAIN('MFI', C.purple)], (b, p) => {
    const tp = m.source(b, 'hlc3');
    const v = V(b);
    const pos = m.sum(m.map(tp, (x, i) => (i > 0 && x > tp[i - 1]! ? x * v[i]! : 0)), n(p, 'length'));
    const neg = m.sum(m.map(tp, (x, i) => (i > 0 && x < tp[i - 1]! ? x * v[i]! : 0)), n(p, 'length'));
    return [m.zip(pos, neg, (a, c) => (a + c === 0 ? 50 : (100 * a) / (a + c)))];
  }, levels(80, 20)),
  pane('ad', 'Accumulation/distribution', 'A/D', 'volume', [], [MAIN('A/D', C.teal)], (b) => [m.cum(mfv(b))]),
  pane('chaikin-osc', 'Chaikin oscillator', 'ChOsc', 'volume', [len(3, 'fast', 'Fast'), len(10, 'slow', 'Slow')], [MAIN('Chaikin', C.red)], (b, p) => {
    const ad = m.cum(mfv(b));
    return [m.sub(m.ema(ad, n(p, 'fast')), m.ema(ad, n(p, 'slow')))];
  }, levels(0)),
  pane('eom', 'Ease of movement', 'EOM', 'volume', [len(14), num('div', 'Divisor', 10000, 1000)], [MAIN('EOM', C.green)], (b, p) => {
    const hl = m.source(b, 'hl2');
    const v = V(b);
    return [m.sma(m.map(hl, (x, i) => (i > 0 && v[i]! > 0 ? (n(p, 'div') * (x - hl[i - 1]!) * (b.high[i]! - b.low[i]!)) / v[i]! : 0)), n(p, 'length'))];
  }, levels(0)),
  pane('force-index', 'Force index', 'EFI', 'volume', [len(13)], [MAIN('EFI', C.red)], (b, p) => [m.ema(m.zip(m.change(Cl(b)), V(b), (d, v) => d * v), n(p, 'length'))], levels(0)),
  pane('nvi', 'Negative volume index', 'NVI', 'volume', [len(255, 'ma', 'EMA length')], [MAIN('NVI', C.blue), line('ma', 'EMA', C.orange, 1)], (b, p) => {
    const x = nviPvi(b, true);
    return [x, m.ema(x, n(p, 'ma'))];
  }),
  pane('pvi', 'Positive volume index', 'PVI', 'volume', [len(255, 'ma', 'EMA length')], [MAIN('PVI', C.blue), line('ma', 'EMA', C.orange, 1)], (b, p) => {
    const x = nviPvi(b, false);
    return [x, m.ema(x, n(p, 'ma'))];
  }),
  pane('pvt', 'Price volume trend', 'PVT', 'volume', [], [MAIN('PVT', C.teal)], (b) => [m.cum(m.zip(m.roc(Cl(b), 1), V(b), (r, v) => (fin(r) ? (r / 100) * v : 0)))]),
  pane('volume-osc', 'Volume oscillator', 'VO', 'volume', [len(5, 'fast', 'Fast'), len(10, 'slow', 'Slow')], [MAIN('VO %', C.purple)], (b, p) => {
    const sl = m.ema(V(b), n(p, 'slow'));
    return [m.zip(m.sub(m.ema(V(b), n(p, 'fast')), sl), sl, (d, x) => (x === 0 ? 0 : (100 * d) / x))];
  }, levels(0)),
  pane('pvo', 'Percentage volume oscillator', 'PVO', 'volume', [len(12, 'fast', 'Fast'), len(26, 'slow', 'Slow'), len(9, 'signal', 'Signal')], [hist('hist', 'Histogram'), line('pvo', 'PVO', C.blue), SIG()], (b, p) => {
    const sl = m.ema(V(b), n(p, 'slow'));
    const pvo = m.zip(m.sub(m.ema(V(b), n(p, 'fast')), sl), sl, (d, x) => (x === 0 ? 0 : (100 * d) / x));
    const sig = m.ema(pvo, n(p, 'signal'));
    return [m.sub(pvo, sig), pvo, sig];
  }, levels(0)),
  pane('klinger', 'Klinger oscillator', 'KVO', 'volume', [len(34, 'fast', 'Fast'), len(55, 'slow', 'Slow'), len(13, 'signal', 'Signal')], [MAIN('KVO', C.blue), SIG()], (b, p) => {
    const tp = m.source(b, 'hlc3');
    const vf = m.map(V(b), (v, i) => (i === 0 ? 0 : tp[i]! >= tp[i - 1]! ? v : -v));
    const k = m.sub(m.ema(vf, n(p, 'fast')), m.ema(vf, n(p, 'slow')));
    return [k, m.ema(k, n(p, 'signal'))];
  }, levels(0)),
  pane('vroc', 'Volume rate of change', 'VROC', 'volume', [len(14)], [MAIN('VROC', C.orange)], (b, p) => [m.roc(V(b), n(p, 'length'))], levels(0)),
  pane('net-volume', 'Net volume', 'Net Vol', 'volume', [], [hist('nv', 'Net volume')], (b) => [m.map(V(b), (v, i) => (i === 0 ? 0 : Math.sign(b.close[i]! - b.close[i - 1]!) * v))], levels(0)),
  pane('cum-volume-delta', 'Cumulative up/down volume', 'CVD', 'volume', [], [MAIN('CVD', C.teal)], (b) => [m.cum(m.map(V(b), (v, i) => (b.close[i]! >= b.open[i]! ? v : -v)))]),
  pane('relative-volume', 'Relative volume', 'RVOL', 'volume', [len(20)], [cols('rvol', 'RVOL', C.blue, C.gray)], (b, p) => [m.div(V(b), m.sma(V(b), n(p, 'length')))], levels(1)),
  pane('twiggs-mf', 'Twiggs money flow', 'TMF', 'volume', [len(21)], [MAIN('TMF', C.green)], (b, p) => {
    const v = V(b);
    const ad = m.map(v, (x, i) => {
      const pc = i > 0 ? b.close[i - 1]! : b.close[i]!;
      const th = Math.max(b.high[i]!, pc);
      const tl = Math.min(b.low[i]!, pc);
      return th === tl ? 0 : (((b.close[i]! - tl) - (th - b.close[i]!)) / (th - tl)) * x;
    });
    return [m.div(m.rma(ad, n(p, 'length')), m.rma(v, n(p, 'length')))];
  }, levels(0)),
  pane('williams-ad', 'Williams accumulation/distribution', 'WAD', 'volume', [], [MAIN('WAD', C.purple)], (b) => [m.cum(m.map(Cl(b), (c, i) => {
    if (i === 0) return 0;
    const pc = b.close[i - 1]!;
    return c > pc ? c - Math.min(b.low[i]!, pc) : c < pc ? c - Math.max(b.high[i]!, pc) : 0;
  }))]),
  pane('bw-mfi', 'Market facilitation index', 'BW MFI', 'volume', [], [cols('mfi', 'MFI', C.blue, C.gray)], (b) => [m.zip(m.sub(H(b), L(b)), V(b), (r, v) => (v === 0 ? NaN : r / v))]),
  pane('vw-macd', 'Volume-weighted MACD', 'VWMACD', 'volume', [len(12, 'fast', 'Fast'), len(26, 'slow', 'Slow'), len(9, 'signal', 'Signal')], [hist('hist', 'Histogram'), line('macd', 'VWMACD', C.blue), SIG()], (b, p) => {
    const c = Cl(b);
    const v = V(b);
    const l2 = m.sub(m.vwma(c, v, n(p, 'fast')), m.vwma(c, v, n(p, 'slow')));
    const sig = m.ema(l2, n(p, 'signal'));
    return [m.sub(l2, sig), l2, sig];
  }, levels(0)),
  // ---- statistics ---------------------------------------------------------------------------
  pane('zscore', 'Z-score', 'Z', 'statistics', [len(20), src()], [MAIN('Z-score', C.blue)], (b, p) => {
    const a = sourceOf(b, p);
    return [m.div(m.sub(a, m.sma(a, n(p, 'length'))), m.stdev(a, n(p, 'length')))];
  }, levels(2, 0, -2)),
  pane('r-squared', 'Coefficient of determination (R²)', 'R²', 'statistics', [len(20), src()], [MAIN('R²', C.teal)], (b, p) => [m.map(m.correlation(sourceOf(b, p), idx(b.length), n(p, 'length')), (r) => r * r)], levels(0.5)),
  pane('correlation-pv', 'Price/volume correlation', 'Corr PV', 'statistics', [len(20)], [MAIN('Corr', C.orange)], (b, p) => [m.correlation(Cl(b), V(b), n(p, 'length'))], levels(0)),
  pane('autocorrelation', 'Return autocorrelation', 'ACF', 'statistics', [len(20), len(1, 'lag', 'Lag')], [MAIN('ACF', C.purple)], (b, p) => {
    const r = m.map(logRet(b), (x) => (fin(x) ? x : 0));
    return [m.correlation(r, m.map(m.shift(r, n(p, 'lag')), (x) => (fin(x) ? x : 0)), n(p, 'length'))];
  }, levels(0)),
  pane('skewness', 'Skewness', 'Skew', 'statistics', [len(30)], [MAIN('Skew', C.blue)], (b, p) => [moments(logRet(b), n(p, 'length'), 3)], levels(0)),
  pane('kurtosis', 'Excess kurtosis', 'Kurt', 'statistics', [len(30)], [MAIN('Kurtosis', C.red)], (b, p) => [moments(logRet(b), n(p, 'length'), 4)], levels(0)),
  pane('percent-rank', 'Percent rank', 'PR', 'statistics', [len(100), src()], [MAIN('Rank', C.green)], (b, p) => [percentRank(sourceOf(b, p), n(p, 'length'))], levels(80, 20)),
  pane('variance', 'Variance', 'Var', 'statistics', [len(20), src()], [MAIN('Variance', C.orange)], (b, p) => [m.map(m.stdev(sourceOf(b, p), n(p, 'length')), (x) => x * x)]),
  pane('mean-deviation', 'Mean absolute deviation', 'MAD', 'statistics', [len(20), src()], [MAIN('MAD', C.teal)], (b, p) => [m.rolling(sourceOf(b, p), n(p, 'length'), (x, f, t) => {
    let mu = 0;
    for (let i = f; i <= t; i++) mu += x[i]!;
    mu /= t - f + 1;
    let d = 0;
    for (let i = f; i <= t; i++) d += Math.abs(x[i]! - mu);
    return d / (t - f + 1);
  })]),
  pane('log-return', 'Log return', 'LogRet', 'statistics', [], [hist('r', 'Log return %')], (b) => [m.mul(logRet(b), 100)], levels(0)),
  pane('cumulative-return', 'Cumulative return', 'CumRet', 'statistics', [], [MAIN('Return %', C.blue)], (b) => {
    const c0 = b.length ? b.close[0]! : NaN;
    return [m.map(Cl(b), (c) => (100 * (c - c0)) / c0)];
  }, levels(0)),
  pane('drawdown', 'Drawdown', 'DD', 'statistics', [], [MAIN('Drawdown %', C.red)], (b) => {
    const c = Cl(b);
    return m.scan(c.length, 1, { peak: -Infinity }, ([o], i, st) => {
      st.peak = Math.max(st.peak, c[i]!);
      o![i] = (100 * (c[i]! - st.peak)) / st.peak;
    });
  }, levels(0)),
  pane('rolling-sharpe', 'Rolling Sharpe ratio', 'Sharpe', 'statistics', [len(60)], [MAIN('Sharpe', C.green)], (b, p) => {
    const r = logRet(b);
    return [m.zip(m.sma(r, n(p, 'length')), m.stdev(r, n(p, 'length')), (mu, sd) => (sd === 0 ? NaN : (mu / sd) * Math.sqrt(periodsPerYear(b))))];
  }, levels(0)),
  pane('linreg-stderr', 'Standard error', 'StdErr', 'statistics', [len(20), src()], [MAIN('StdErr', C.purple)], (b, p) => {
    const a = sourceOf(b, p);
    const L2 = n(p, 'length');
    const mid = m.linreg(a, L2);
    const sl = m.linreg(a, L2, 'slope');
    return [m.map(a, (_, i) => {
      if (!fin(mid[i]!)) return NaN;
      let ss = 0;
      for (let j = 0; j < L2; j++) ss += (a[i - j]! - (mid[i]! - sl[i]! * j)) ** 2;
      return Math.sqrt(ss / Math.max(1, L2 - 2));
    })];
  }),
  pane('hurst', 'Hurst exponent (rescaled range)', 'Hurst', 'statistics', [len(100)], [MAIN('Hurst', C.orange)], (b, p) => {
    const r = logRet(b);
    const L2 = Math.max(16, n(p, 'length'));
    const rs = (f: number, t: number): number => {
      let mu = 0;
      for (let i = f; i <= t; i++) mu += r[i]!;
      mu /= t - f + 1;
      let c = 0;
      let mx = -Infinity;
      let mn = Infinity;
      let v = 0;
      for (let i = f; i <= t; i++) {
        c += r[i]! - mu;
        mx = Math.max(mx, c);
        mn = Math.min(mn, c);
        v += (r[i]! - mu) ** 2;
      }
      const sd = Math.sqrt(v / (t - f + 1));
      return sd === 0 ? NaN : (mx - mn) / sd;
    };
    return [m.rolling(r, L2, (_, f, t) => {
      const half = Math.floor((t - f + 1) / 2);
      const a = rs(f, t);
      const c = (rs(f, f + half - 1) + rs(f + half, t)) / 2;
      return Math.log(a / c) / Math.log(2);
    })];
  }, levels(0.5)),
];
