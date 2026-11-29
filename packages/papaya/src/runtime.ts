/* eslint-disable @typescript-eslint/no-explicit-any -- a dynamically typed script interpreter */
import type { BarColumns } from '@nova-charts/core';
import type { InputSpec, PlotKind } from '@nova-charts/indicators';
import { PapayaError } from './lexer';
import { Parser, type Expr, type Pos, type Stmt } from './parser';

type V = any;
type Fn = () => V;

export interface PlotMeta {
  key: string;
  title: string;
  kind: PlotKind;
  color: string;
  width: number;
}
export interface HlineMeta {
  title: string;
  color: string;
}
export interface ScriptMeta {
  title: string;
  short: string;
  overlay: boolean;
  precision?: number;
  inputs: InputSpec[];
  plots: PlotMeta[];
  hlines: HlineMeta[];
  fills: ScriptFill[];
  /** Calls that were accepted but are not drawn yet (plotshape, label.new …). */
  warnings: string[];
}
export interface RunOptions {
  inputs?: Record<string, V>;
  intervalMs?: number;
  symbol?: string;
  mintick?: number;
  /** Abort runs longer than this (ms). Default 5000. */
  timeLimitMs?: number;
}
export interface ScriptMark {
  index: number;
  at: 'above' | 'below' | 'price' | 'top' | 'bottom';
  price?: number;
  shape: 'triangleup' | 'triangledown' | 'arrowup' | 'arrowdown' | 'circle' | 'cross' | 'xcross' | 'diamond' | 'square' | 'flag' | 'labelup' | 'labeldown' | 'char';
  color: string;
  text?: string;
  char?: string;
  size?: number;
}
export interface ScriptFill {
  a: { plot: number } | { hline: number };
  b: { plot: number } | { hline: number };
  color: string;
}
export interface RunResult {
  plots: Float64Array[];
  /** Last non-na colour each plot used. */
  plotColors: Array<string | null>;
  /** Per-bar colours for plots whose colour changes (null when it never changes). */
  colorSeries: Array<Array<string | null> | null>;
  marks: ScriptMark[];
  background: Array<string | null> | null;
  hlines: number[];
}

const fin = Number.isFinite;
const isNa = (v: V): boolean => v === undefined || v === null || (typeof v === 'number' && Number.isNaN(v));
const truthy = (v: V): boolean => v === true || (typeof v === 'number' && v !== 0 && v === v);
const toNum = (v: V): number => (typeof v === 'number' ? v : typeof v === 'boolean' ? (v ? 1 : 0) : NaN);

const SHAPES: Record<string, ScriptMark['shape']> = {
  'shape.triangleup': 'triangleup', 'shape.triangledown': 'triangledown', 'shape.arrowup': 'arrowup', 'shape.arrowdown': 'arrowdown', 'shape.circle': 'circle',
  'shape.cross': 'cross', 'shape.xcross': 'xcross', 'shape.diamond': 'diamond', 'shape.square': 'square', 'shape.flag': 'flag', 'shape.labelup': 'labelup', 'shape.labeldown': 'labeldown',
};
const LOCATIONS: Record<string, ScriptMark['at']> = { 'location.abovebar': 'above', 'location.belowbar': 'below', 'location.top': 'top', 'location.bottom': 'bottom', 'location.absolute': 'price' };
const SIZES: Record<string, number> = { 'size.tiny': 6, 'size.small': 8, 'size.normal': 11, 'size.large': 15, 'size.huge': 22, 'size.auto': 8 };

const COLORS: Record<string, string> = {
  aqua: '#00BCD4', black: '#363A45', blue: '#2962FF', fuchsia: '#E040FB', gray: '#787B86', green: '#4CAF50', lime: '#00E676', maroon: '#880E4F',
  navy: '#311B92', olive: '#808000', orange: '#FF9800', purple: '#9C27B0', red: '#F23645', silver: '#B2B5BE', teal: '#089981', white: '#FFFFFF', yellow: '#FFEB3B',
};
const PLOT_STYLE: Record<string, PlotKind> = {
  'plot.style_line': 'line', 'plot.style_linebr': 'line', 'plot.style_stepline': 'step', 'plot.style_stepline_diamond': 'step', 'plot.style_histogram': 'histogram',
  'plot.style_columns': 'columns', 'plot.style_area': 'area', 'plot.style_areabr': 'area', 'plot.style_circles': 'line', 'plot.style_cross': 'line',
};
const UNSUPPORTED = /^(plotarrow|plotcandle|plotbar|barcolor|alert|alertcondition|label\.|line\.|box\.|table\.|linefill\.|polyline\.|strategy\.|log\.|runtime\.error|request\.)/;

function hexToRgba(c: string, transp: number): string {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(c);
  if (!m) return c;
  const a = Math.max(0, Math.min(1, 1 - transp / 100));
  return `rgba(${parseInt(m[1]!, 16)},${parseInt(m[2]!, 16)},${parseInt(m[3]!, 16)},${+a.toFixed(3)})`;
}

class Frame {
  slots = 0;
  isVar: boolean[] = [];
  add(isVar: boolean): number {
    this.isVar.push(isVar);
    return this.slots++;
  }
}

class Inst {
  vars: V[][];
  last: V[];
  init: boolean[];
  states: V[] = [];
  kids = new Map<number, Inst>();
  bar = -1;
  constructor(
    readonly frame: Frame,
    n: number,
  ) {
    this.vars = Array.from({ length: frame.slots }, () => new Array(n));
    this.last = new Array(frame.slots).fill(NaN);
    this.init = new Array(frame.slots).fill(false);
  }
}

interface Rt {
  i: number;
  n: number;
  b: BarColumns & { intervalMs: number };
  inputs: Record<string, V>;
  root: Inst;
  inst: Inst;
  plots: Float64Array[];
  plotColors: Array<string | null>;
  colorSeries: Array<Array<string | null> | null>;
  marks: ScriptMark[];
  bg: Array<string | null> | null;
  hlines: number[];
  pre: Record<string, Float64Array>;
  opts: RunOptions;
  colorFirst: Array<Array<[number, string | null]>>;
  meta: ScriptMeta;
  depth: number;
}

class BreakSig {}
class ContinueSig {}
const BREAK = new BreakSig();
const CONTINUE = new ContinueSig();

interface Scope {
  names: Map<string, number>;
  parent: Scope | null;
  frame: Frame;
  global: boolean;
}
interface FuncInfo {
  frame: Frame;
  params: Array<{ slot: number; def: Fn | null }>;
  body: Fn;
}

// ---------------------------------------------------------------------------------------
// Built-in library
// ---------------------------------------------------------------------------------------

type BFn = (st: V, a: V[]) => V;
interface Builtin {
  p: string[];
  f: BFn;
}

const hist = (st: V, v: V): number[] => {
  const b: number[] = (st.b ??= []);
  b.push(toNum(v));
  return b;
};
const back = (b: number[], k: number): number => b[b.length - 1 - k] ?? NaN;
const sub = (st: V, k: string): V => (st[k] ??= {});
const L = (x: V, d = 14): number => Math.max(1, Math.round(isNa(x) ? d : toNum(x)));

function windowSum(b: number[], len: number): number {
  if (b.length < len) return NaN;
  let s = 0;
  for (let k = 0; k < len; k++) {
    const v = back(b, k);
    if (!fin(v)) return NaN;
    s += v;
  }
  return s;
}

function emaA(st: V, src: V, len: number, alpha: number): number {
  const v = toNum(src);
  if (st.v === undefined) {
    if (!fin(v)) return NaN;
    const seed: number[] = (st.seed ??= []);
    seed.push(v);
    if (seed.length < len) return NaN;
    st.v = seed.reduce((x, y) => x + y, 0) / len;
    st.seed = undefined;
    return st.v;
  }
  if (fin(v)) st.v += alpha * (v - st.v);
  return st.v;
}

function makeLibrary(rt: Rt): Record<string, Builtin> {
  const c = (k: keyof BarColumns): number => (rt.b[k] as Float64Array)[rt.i]!;
  const sma: BFn = (st, [src, len]) => {
    const l = L(len);
    const s = windowSum(hist(st, src), l);
    return s / l;
  };
  const ema: BFn = (st, [src, len]) => emaA(st, src, L(len), 2 / (L(len) + 1));
  const rma: BFn = (st, [src, len]) => emaA(st, src, L(len), 1 / L(len));
  const wma: BFn = (st, [src, len]) => {
    const l = L(len);
    const b = hist(st, src);
    if (b.length < l) return NaN;
    let s = 0;
    for (let k = 0; k < l; k++) s += back(b, k) * (l - k);
    return s / ((l * (l + 1)) / 2);
  };
  const win = (b: number[], l: number): number[] | null => {
    if (b.length < l) return null;
    const w = b.slice(b.length - l);
    return w.every(fin) ? w : null;
  };
  const stdevF = (w: number[] | null, biased = true): number => {
    if (!w) return NaN;
    const m = w.reduce((x, y) => x + y, 0) / w.length;
    const v = w.reduce((x, y) => x + (y - m) ** 2, 0) / (biased ? w.length : Math.max(1, w.length - 1));
    return Math.sqrt(v);
  };
  const hiLo = (hi: boolean, bars: boolean): BFn => (st, [s, l]) => {
    let src = s;
    let len = l;
    if (len === undefined) {
      len = s;
      src = hi ? c('high') : c('low');
    }
    const n = L(len);
    const b = hist(st, src);
    if (b.length < n) return NaN;
    let best = back(b, 0);
    let at = 0;
    for (let k = 1; k < n; k++) {
      const v = back(b, k);
      if (hi ? v > best : v < best) {
        best = v;
        at = k;
      }
    }
    return bars ? -at : best;
  };
  const change: BFn = (st, [src, len]) => {
    const b = hist(st, src);
    return back(b, 0) - back(b, L(len, 1));
  };
  const rsi: BFn = (st, [src, len]) => {
    const ch = change(sub(st, 'c'), [src, 1]);
    const u = rma(sub(st, 'u'), [fin(ch) ? Math.max(ch, 0) : NaN, len]);
    const d = rma(sub(st, 'd'), [fin(ch) ? Math.max(-ch, 0) : NaN, len]);
    if (!fin(u) || !fin(d)) return NaN;
    return d === 0 ? (u === 0 ? 50 : 100) : 100 - 100 / (1 + u / d);
  };
  const tr = (): number => rt.pre.tr![rt.i]!;
  const atr: BFn = (st, [len]) => rma(st, [tr(), len]);
  const linreg: BFn = (st, [src, len, off]) => {
    const l = Math.max(2, L(len));
    const w = win(hist(st, src), l);
    if (!w) return NaN;
    const sx = ((l - 1) * l) / 2;
    const sxx = ((l - 1) * l * (2 * l - 1)) / 6;
    let sy = 0;
    let sxy = 0;
    w.forEach((y, x) => {
      sy += y;
      sxy += x * y;
    });
    const slope = (l * sxy - sx * sy) / (l * sxx - sx * sx);
    return (sy - slope * sx) / l + slope * (l - 1 - toNum(off ?? 0));
  };
  const crossF = (kind: 'over' | 'under' | 'any'): BFn => (st, [a, b]) => {
    const x = toNum(a);
    const y = toNum(b);
    const px = st.px;
    const py = st.py;
    st.px = x;
    st.py = y;
    if (![x, y, px, py].every(fin)) return false;
    const over = x > y && px <= py;
    const under = x < y && px >= py;
    return kind === 'over' ? over : kind === 'under' ? under : over || under;
  };
  const pivot = (hi: boolean): BFn => (st, a) => {
    let [src, left, right] = a;
    if (right === undefined) {
      right = left;
      left = src;
      src = hi ? c('high') : c('low');
    }
    const lb = L(left, 5);
    const rb = L(right, 5);
    const b = hist(st, src);
    const ci = b.length - 1 - rb;
    if (ci - lb < 0) return NaN;
    const v = b[ci]!;
    for (let j = ci - lb; j <= ci + rb; j++) {
      if (j === ci) continue;
      const w = b[j]!;
      if (j < ci ? (hi ? w >= v : w <= v) : hi ? w > v : w < v) return NaN;
    }
    return v;
  };
  const stoch: BFn = (st, [src, high, low, len]) => {
    const hh = hiLo(true, false)(sub(st, 'h'), [high, len]);
    const ll = hiLo(false, false)(sub(st, 'l'), [low, len]);
    return hh === ll ? 50 : (100 * (toNum(src) - ll)) / (hh - ll);
  };
  const vwapF = (st: V, src: V): number => {
    const day = Math.floor(rt.b.time[rt.i]! / 86_400_000);
    if (st.day !== day) {
      st.day = day;
      st.pv = 0;
      st.v = 0;
    }
    const vol = fin(c('volume')) ? c('volume') : 0;
    st.pv += toNum(src) * vol;
    st.v += vol;
    return st.v > 0 ? st.pv / st.v : NaN;
  };
  const arr = (a: V): V[] => {
    if (!Array.isArray(a)) throw new Error('Expected an array');
    return a;
  };
  const nums = (a: V[]): number[] => a.map(toNum).filter(fin);

  const lib: Record<string, Builtin> = {
    // ---- ta ----
    'ta.sma': { p: ['source', 'length'], f: sma },
    'ta.ema': { p: ['source', 'length'], f: ema },
    'ta.rma': { p: ['source', 'length'], f: rma },
    'ta.wma': { p: ['source', 'length'], f: wma },
    'ta.hma': {
      p: ['source', 'length'],
      f: (st, [src, len]) => {
        const l = L(len);
        const a = wma(sub(st, 'a'), [src, Math.max(1, Math.floor(l / 2))]);
        const b = wma(sub(st, 'b'), [src, l]);
        return wma(sub(st, 'c'), [2 * a - b, Math.max(1, Math.floor(Math.sqrt(l)))]);
      },
    },
    'ta.vwma': { p: ['source', 'length'], f: (st, [src, len]) => sma(sub(st, 'a'), [toNum(src) * c('volume'), len]) / sma(sub(st, 'b'), [c('volume'), len]) },
    'ta.swma': {
      p: ['source'],
      f: (st, [src]) => {
        const b = hist(st, src);
        return b.length < 4 ? NaN : (back(b, 3) + 2 * back(b, 2) + 2 * back(b, 1) + back(b, 0)) / 6;
      },
    },
    'ta.alma': {
      p: ['source', 'length', 'offset', 'sigma'],
      f: (st, [src, len, off, sig]) => {
        const l = L(len, 9);
        const w = win(hist(st, src), l);
        if (!w) return NaN;
        const m = toNum(off ?? 0.85) * (l - 1);
        const s = l / toNum(sig ?? 6);
        let num = 0;
        let den = 0;
        w.forEach((v, i) => {
          const k = Math.exp(-((i - m) ** 2) / (2 * s * s));
          num += v * k;
          den += k;
        });
        return num / den;
      },
    },
    'ta.linreg': { p: ['source', 'length', 'offset'], f: linreg },
    'ta.stdev': { p: ['source', 'length', 'biased'], f: (st, [src, len, biased]) => stdevF(win(hist(st, src), L(len)), biased !== false) },
    'ta.variance': { p: ['source', 'length', 'biased'], f: (st, [src, len, biased]) => stdevF(win(hist(st, src), L(len)), biased !== false) ** 2 },
    'ta.dev': {
      p: ['source', 'length'],
      f: (st, [src, len]) => {
        const w = win(hist(st, src), L(len));
        if (!w) return NaN;
        const m = w.reduce((x, y) => x + y, 0) / w.length;
        return w.reduce((x, y) => x + Math.abs(y - m), 0) / w.length;
      },
    },
    'ta.highest': { p: ['source', 'length'], f: hiLo(true, false) },
    'ta.lowest': { p: ['source', 'length'], f: hiLo(false, false) },
    'ta.highestbars': { p: ['source', 'length'], f: hiLo(true, true) },
    'ta.lowestbars': { p: ['source', 'length'], f: hiLo(false, true) },
    'ta.range': { p: ['source', 'length'], f: (st, [src, len]) => hiLo(true, false)(sub(st, 'h'), [src, len]) - hiLo(false, false)(sub(st, 'l'), [src, len]) },
    'ta.median': {
      p: ['source', 'length'],
      f: (st, [src, len]) => {
        const w = win(hist(st, src), L(len));
        if (!w) return NaN;
        const s = [...w].sort((x, y) => x - y);
        const k = s.length >> 1;
        return s.length % 2 ? s[k]! : (s[k - 1]! + s[k]!) / 2;
      },
    },
    'ta.change': { p: ['source', 'length'], f: change },
    'ta.mom': { p: ['source', 'length'], f: change },
    'ta.roc': {
      p: ['source', 'length'],
      f: (st, [src, len]) => {
        const b = hist(st, src);
        const p = back(b, L(len, 1));
        return p === 0 ? NaN : (100 * (back(b, 0) - p)) / p;
      },
    },
    'ta.rsi': { p: ['source', 'length'], f: rsi },
    'ta.tr': { p: ['handle_na'], f: () => tr() },
    'ta.atr': { p: ['length'], f: atr },
    'ta.macd': {
      p: ['source', 'fastlen', 'slowlen', 'siglen'],
      f: (st, [src, f, s, g]) => {
        const m = ema(sub(st, 'f'), [src, f]) - ema(sub(st, 's'), [src, s]);
        const sig = ema(sub(st, 'g'), [m, g]);
        return [m, sig, m - sig];
      },
    },
    'ta.bb': {
      p: ['series', 'length', 'mult'],
      f: (st, [src, len, mult]) => {
        const basis = sma(sub(st, 'm'), [src, len]);
        const d = toNum(mult) * stdevF(win(hist(sub(st, 'd'), src), L(len)));
        return [basis, basis + d, basis - d];
      },
    },
    'ta.bbw': {
      p: ['series', 'length', 'mult'],
      f: (st, [src, len, mult]) => {
        const basis = sma(sub(st, 'm'), [src, len]);
        const d = toNum(mult) * stdevF(win(hist(sub(st, 'd'), src), L(len)));
        return (2 * d) / basis;
      },
    },
    'ta.kc': {
      p: ['series', 'length', 'mult', 'useTrueRange'],
      f: (st, [src, len, mult, useTr]) => {
        const basis = ema(sub(st, 'm'), [src, len]);
        const r = ema(sub(st, 'r'), [useTr === false ? c('high') - c('low') : tr(), len]);
        return [basis, basis + toNum(mult) * r, basis - toNum(mult) * r];
      },
    },
    'ta.stoch': { p: ['source', 'high', 'low', 'length'], f: stoch },
    'ta.cci': {
      p: ['source', 'length'],
      f: (st, [src, len]) => {
        const m = sma(sub(st, 'm'), [src, len]);
        const w = win(hist(sub(st, 'd'), src), L(len));
        if (!w) return NaN;
        const mu = w.reduce((x, y) => x + y, 0) / w.length;
        const d = w.reduce((x, y) => x + Math.abs(y - mu), 0) / w.length;
        return d === 0 ? 0 : (toNum(src) - m) / (0.015 * d);
      },
    },
    'ta.mfi': {
      p: ['series', 'length'],
      f: (st, [src, len]) => {
        const ch = change(sub(st, 'c'), [src, 1]);
        const mf = toNum(src) * c('volume');
        const up = windowSum(hist(sub(st, 'u'), fin(ch) ? (ch > 0 ? mf : 0) : NaN), L(len));
        const dn = windowSum(hist(sub(st, 'd'), fin(ch) ? (ch < 0 ? mf : 0) : NaN), L(len));
        return up + dn === 0 ? 50 : (100 * up) / (up + dn);
      },
    },
    'ta.wpr': { p: ['length'], f: (st, [len]) => stoch(st, [c('close'), c('high'), c('low'), len]) - 100 },
    'ta.cmo': {
      p: ['series', 'length'],
      f: (st, [src, len]) => {
        const ch = change(sub(st, 'c'), [src, 1]);
        const u = windowSum(hist(sub(st, 'u'), fin(ch) ? Math.max(ch, 0) : NaN), L(len));
        const d = windowSum(hist(sub(st, 'd'), fin(ch) ? Math.max(-ch, 0) : NaN), L(len));
        return u + d === 0 ? 0 : (100 * (u - d)) / (u + d);
      },
    },
    'ta.tsi': {
      p: ['source', 'short_length', 'long_length'],
      f: (st, [src, s, l]) => {
        const ch = change(sub(st, 'c'), [src, 1]);
        const n = ema(sub(st, 'n2'), [ema(sub(st, 'n1'), [ch, l]), s]);
        const d = ema(sub(st, 'd2'), [ema(sub(st, 'd1'), [Math.abs(ch), l]), s]);
        return n / d;
      },
    },
    'ta.cum': {
      p: ['source'],
      f: (st, [src]) => {
        const v = toNum(src);
        st.s = (st.s ?? 0) + (fin(v) ? v : 0);
        return st.s;
      },
    },
    'ta.crossover': { p: ['source1', 'source2'], f: crossF('over') },
    'ta.crossunder': { p: ['source1', 'source2'], f: crossF('under') },
    'ta.cross': { p: ['source1', 'source2'], f: crossF('any') },
    'ta.rising': {
      p: ['source', 'length'],
      f: (st, [src, len]) => {
        const b = hist(st, src);
        const l = L(len, 1);
        if (b.length <= l) return false;
        for (let k = 1; k <= l; k++) if (!(back(b, 0) > back(b, k))) return false;
        return true;
      },
    },
    'ta.falling': {
      p: ['source', 'length'],
      f: (st, [src, len]) => {
        const b = hist(st, src);
        const l = L(len, 1);
        if (b.length <= l) return false;
        for (let k = 1; k <= l; k++) if (!(back(b, 0) < back(b, k))) return false;
        return true;
      },
    },
    'ta.barssince': {
      p: ['condition'],
      f: (st, [cond]) => {
        if (truthy(cond)) st.c = 0;
        else if (st.c !== undefined) st.c++;
        return st.c ?? NaN;
      },
    },
    'ta.valuewhen': {
      p: ['condition', 'source', 'occurrence'],
      f: (st, [cond, src, occ]) => {
        const v: V[] = (st.v ??= []);
        if (truthy(cond)) v.push(src);
        return v[v.length - 1 - Math.round(toNum(occ ?? 0))] ?? NaN;
      },
    },
    'ta.pivothigh': { p: ['source', 'leftbars', 'rightbars'], f: pivot(true) },
    'ta.pivotlow': { p: ['source', 'leftbars', 'rightbars'], f: pivot(false) },
    'ta.percentrank': {
      p: ['source', 'length'],
      f: (st, [src, len]) => {
        const b = hist(st, src);
        const l = L(len);
        if (b.length <= l) return NaN;
        const v = back(b, 0);
        let cnt = 0;
        for (let k = 1; k <= l; k++) if (back(b, k) <= v) cnt++;
        return (100 * cnt) / l;
      },
    },
    'ta.correlation': {
      p: ['source1', 'source2', 'length'],
      f: (st, [a, b, len]) => {
        const l = L(len);
        const x = win(hist(sub(st, 'a'), a), l);
        const y = win(hist(sub(st, 'b'), b), l);
        if (!x || !y) return NaN;
        const mx = x.reduce((p, q) => p + q, 0) / l;
        const my = y.reduce((p, q) => p + q, 0) / l;
        let cv = 0;
        let vx = 0;
        let vy = 0;
        for (let k = 0; k < l; k++) {
          cv += (x[k]! - mx) * (y[k]! - my);
          vx += (x[k]! - mx) ** 2;
          vy += (y[k]! - my) ** 2;
        }
        return vx === 0 || vy === 0 ? NaN : cv / Math.sqrt(vx * vy);
      },
    },
    'ta.vwap': { p: ['source'], f: (st, [src]) => vwapF(st, src) },
    'ta.sar': {
      p: ['start', 'inc', 'max'],
      f: (st, [start, inc, max]) => {
        const h = c('high');
        const l = c('low');
        if (st.v === undefined) {
          if (st.ph === undefined) {
            st.ph = h;
            st.pl = l;
            st.pc = c('close');
            return NaN;
          }
          st.long = c('close') >= st.pc;
          st.af = toNum(start);
          st.ep = st.long ? Math.max(h, st.ph) : Math.min(l, st.pl);
          st.v = st.long ? Math.min(l, st.pl) : Math.max(h, st.ph);
          st.ph = h;
          st.pl = l;
          return st.v;
        }
        let v = st.v + st.af * (st.ep - st.v);
        if (st.long) {
          v = Math.min(v, st.pl);
          if (l < v) {
            st.long = false;
            v = st.ep;
            st.ep = l;
            st.af = toNum(start);
          } else if (h > st.ep) {
            st.ep = h;
            st.af = Math.min(toNum(max), st.af + toNum(inc));
          }
        } else {
          v = Math.max(v, st.ph);
          if (h > v) {
            st.long = true;
            v = st.ep;
            st.ep = h;
            st.af = toNum(start);
          } else if (l < st.ep) {
            st.ep = l;
            st.af = Math.min(toNum(max), st.af + toNum(inc));
          }
        }
        st.v = v;
        st.ph = h;
        st.pl = l;
        return v;
      },
    },
    'ta.supertrend': {
      p: ['factor', 'atrPeriod'],
      f: (st, [factor, per]) => {
        const a = atr(sub(st, 'a'), [per]);
        const pc = st.pc ?? c('close');
        st.pc = c('close');
        if (!fin(a)) return [NaN, NaN];
        const mid = (c('high') + c('low')) / 2;
        const up = mid + toNum(factor) * a;
        const lo = mid - toNum(factor) * a;
        const fu = st.fu === undefined || up < st.fu || pc > st.fu ? up : st.fu;
        const fl = st.fl === undefined || lo > st.fl || pc < st.fl ? lo : st.fl;
        let dir: number;
        if (st.st === undefined) dir = 1;
        else if (st.st === st.fu) dir = c('close') > fu ? -1 : 1;
        else dir = c('close') < fl ? 1 : -1;
        st.fu = fu;
        st.fl = fl;
        st.dir = dir;
        st.st = dir === -1 ? fl : fu;
        return [st.st, dir];
      },
    },
    'ta.dmi': {
      p: ['diLength', 'adxSmoothing'],
      f: (st, [dl, as]) => {
        const h = c('high');
        const l = c('low');
        const up = st.ph === undefined ? NaN : h - st.ph;
        const dn = st.pl === undefined ? NaN : st.pl - l;
        st.ph = h;
        st.pl = l;
        const pdm = fin(up) ? (up > dn && up > 0 ? up : 0) : NaN;
        const ndm = fin(dn) ? (dn > up && dn > 0 ? dn : 0) : NaN;
        const t = rma(sub(st, 't'), [tr(), dl]);
        const p = (100 * rma(sub(st, 'p'), [pdm, dl])) / t;
        const m = (100 * rma(sub(st, 'm'), [ndm, dl])) / t;
        const dx = p + m === 0 ? 0 : (100 * Math.abs(p - m)) / (p + m);
        return [p, m, rma(sub(st, 'x'), [dx, as])];
      },
    },
    // ---- math ----
    'math.abs': { p: ['x'], f: (_, [x]) => Math.abs(toNum(x)) },
    'math.max': { p: ['*'], f: (_, a) => Math.max(...a.map(toNum)) },
    'math.min': { p: ['*'], f: (_, a) => Math.min(...a.map(toNum)) },
    'math.avg': { p: ['*'], f: (_, a) => a.map(toNum).reduce((x, y) => x + y, 0) / a.length },
    'math.pow': { p: ['base', 'exponent'], f: (_, [x, y]) => toNum(x) ** toNum(y) },
    'math.sqrt': { p: ['x'], f: (_, [x]) => Math.sqrt(toNum(x)) },
    'math.log': { p: ['x'], f: (_, [x]) => Math.log(toNum(x)) },
    'math.log10': { p: ['x'], f: (_, [x]) => Math.log10(toNum(x)) },
    'math.exp': { p: ['x'], f: (_, [x]) => Math.exp(toNum(x)) },
    'math.floor': { p: ['x'], f: (_, [x]) => Math.floor(toNum(x)) },
    'math.ceil': { p: ['x'], f: (_, [x]) => Math.ceil(toNum(x)) },
    'math.sign': { p: ['x'], f: (_, [x]) => Math.sign(toNum(x)) },
    'math.round': {
      p: ['x', 'precision'],
      f: (_, [x, p]) => {
        const k = 10 ** Math.round(toNum(p ?? 0));
        return Math.round(toNum(x) * k) / k;
      },
    },
    'math.round_to_mintick': { p: ['x'], f: (_, [x]) => Math.round(toNum(x) / (rt.opts.mintick ?? 0.01)) * (rt.opts.mintick ?? 0.01) },
    'math.sin': { p: ['x'], f: (_, [x]) => Math.sin(toNum(x)) },
    'math.cos': { p: ['x'], f: (_, [x]) => Math.cos(toNum(x)) },
    'math.tan': { p: ['x'], f: (_, [x]) => Math.tan(toNum(x)) },
    'math.asin': { p: ['x'], f: (_, [x]) => Math.asin(toNum(x)) },
    'math.acos': { p: ['x'], f: (_, [x]) => Math.acos(toNum(x)) },
    'math.atan': { p: ['x'], f: (_, [x]) => Math.atan(toNum(x)) },
    'math.todegrees': { p: ['x'], f: (_, [x]) => (toNum(x) * 180) / Math.PI },
    'math.toradians': { p: ['x'], f: (_, [x]) => (toNum(x) * Math.PI) / 180 },
    'math.sum': { p: ['source', 'length'], f: (st, [src, len]) => windowSum(hist(st, src), L(len)) },
    'math.random': {
      p: ['min', 'max', 'seed'],
      f: (st, [lo, hi]) => {
        st.s = ((st.s ?? 12345) * 1103515245 + 12345) % 2147483648;
        const r = st.s / 2147483648;
        return toNum(lo ?? 0) + r * (toNum(hi ?? 1) - toNum(lo ?? 0));
      },
    },
    // ---- na helpers ----
    nz: { p: ['source', 'replacement'], f: (_, [x, r]) => (isNa(x) ? (r ?? 0) : x) },
    na: { p: ['x'], f: (_, [x]) => isNa(x) },
    fixnan: {
      p: ['source'],
      f: (st, [x]) => {
        if (!isNa(x)) st.v = x;
        return st.v ?? NaN;
      },
    },
    // ---- conversions ----
    int: { p: ['x'], f: (_, [x]) => Math.trunc(toNum(x)) },
    float: { p: ['x'], f: (_, [x]) => toNum(x) },
    bool: { p: ['x'], f: (_, [x]) => truthy(x) },
    'str.tostring': {
      p: ['value', 'format'],
      f: (_, [v, fmt]) => {
        if (typeof v !== 'number') return String(v);
        if (Number.isNaN(v)) return 'NaN';
        const m = typeof fmt === 'string' ? /\.(#+|0+)/.exec(fmt) : null;
        return m ? v.toFixed(m[1]!.length) : String(+v.toFixed(10));
      },
    },
    'str.length': { p: ['string'], f: (_, [s]) => String(s).length },
    'str.upper': { p: ['source'], f: (_, [s]) => String(s).toUpperCase() },
    'str.lower': { p: ['source'], f: (_, [s]) => String(s).toLowerCase() },
    'str.contains': { p: ['source', 'str'], f: (_, [s, x]) => String(s).includes(String(x)) },
    'str.format': { p: ['*'], f: (_, [fmt, ...a]) => String(fmt).replace(/\{(\d+)[^}]*\}/g, (_m, k) => String(a[+k] ?? '')) },
    // ---- colour ----
    'color.new': { p: ['color', 'transp'], f: (_, [col, t]) => (typeof col === 'string' ? hexToRgba(col, toNum(t ?? 0)) : col) },
    'color.rgb': { p: ['red', 'green', 'blue', 'transp'], f: (_, [r, g, b, t]) => `rgba(${toNum(r)},${toNum(g)},${toNum(b)},${1 - toNum(t ?? 0) / 100})` },
    // ---- arrays ----
    'array.new_float': { p: ['size', 'initial_value'], f: (_, [n, v]) => new Array(Math.max(0, Math.round(toNum(n ?? 0)))).fill(v ?? NaN) },
    'array.new_int': { p: ['size', 'initial_value'], f: (_, [n, v]) => new Array(Math.max(0, Math.round(toNum(n ?? 0)))).fill(v ?? NaN) },
    'array.new_bool': { p: ['size', 'initial_value'], f: (_, [n, v]) => new Array(Math.max(0, Math.round(toNum(n ?? 0)))).fill(v ?? false) },
    'array.new_string': { p: ['size', 'initial_value'], f: (_, [n, v]) => new Array(Math.max(0, Math.round(toNum(n ?? 0)))).fill(v ?? '') },
    'array.from': { p: ['*'], f: (_, a) => [...a] },
    'array.size': { p: ['id'], f: (_, [a]) => arr(a).length },
    'array.get': { p: ['id', 'index'], f: (_, [a, i]) => arr(a)[Math.round(toNum(i))] ?? NaN },
    'array.set': { p: ['id', 'index', 'value'], f: (_, [a, i, v]) => void (arr(a)[Math.round(toNum(i))] = v) },
    'array.push': { p: ['id', 'value'], f: (_, [a, v]) => void arr(a).push(v) },
    'array.pop': { p: ['id'], f: (_, [a]) => arr(a).pop() ?? NaN },
    'array.shift': { p: ['id'], f: (_, [a]) => arr(a).shift() ?? NaN },
    'array.unshift': { p: ['id', 'value'], f: (_, [a, v]) => void arr(a).unshift(v) },
    'array.insert': { p: ['id', 'index', 'value'], f: (_, [a, i, v]) => void arr(a).splice(Math.round(toNum(i)), 0, v) },
    'array.remove': { p: ['id', 'index'], f: (_, [a, i]) => arr(a).splice(Math.round(toNum(i)), 1)[0] ?? NaN },
    'array.clear': { p: ['id'], f: (_, [a]) => void (arr(a).length = 0) },
    'array.first': { p: ['id'], f: (_, [a]) => arr(a)[0] ?? NaN },
    'array.last': { p: ['id'], f: (_, [a]) => arr(a)[arr(a).length - 1] ?? NaN },
    'array.includes': { p: ['id', 'value'], f: (_, [a, v]) => arr(a).includes(v) },
    'array.indexof': { p: ['id', 'value'], f: (_, [a, v]) => arr(a).indexOf(v) },
    'array.reverse': { p: ['id'], f: (_, [a]) => void arr(a).reverse() },
    'array.sort': { p: ['id', 'order'], f: (_, [a, o]) => void arr(a).sort((x, y) => (o === 'order.descending' ? toNum(y) - toNum(x) : toNum(x) - toNum(y))) },
    'array.copy': { p: ['id'], f: (_, [a]) => [...arr(a)] },
    'array.slice': { p: ['id', 'index_from', 'index_to'], f: (_, [a, f, t]) => arr(a).slice(toNum(f), toNum(t)) },
    'array.sum': { p: ['id'], f: (_, [a]) => nums(arr(a)).reduce((x, y) => x + y, 0) },
    'array.avg': { p: ['id'], f: (_, [a]) => nums(arr(a)).reduce((x, y) => x + y, 0) / Math.max(1, nums(arr(a)).length) },
    'array.max': { p: ['id'], f: (_, [a]) => Math.max(...nums(arr(a))) },
    'array.min': { p: ['id'], f: (_, [a]) => Math.min(...nums(arr(a))) },
    'array.stdev': { p: ['id'], f: (_, [a]) => stdevF(nums(arr(a))) },
    // ---- time helpers (UTC) ----
    year: { p: ['time'], f: (_, [t]) => new Date(toNum(t ?? rt.b.time[rt.i])).getUTCFullYear() },
    month: { p: ['time'], f: (_, [t]) => new Date(toNum(t ?? rt.b.time[rt.i])).getUTCMonth() + 1 },
    dayofmonth: { p: ['time'], f: (_, [t]) => new Date(toNum(t ?? rt.b.time[rt.i])).getUTCDate() },
    dayofweek: { p: ['time'], f: (_, [t]) => new Date(toNum(t ?? rt.b.time[rt.i])).getUTCDay() + 1 },
    hour: { p: ['time'], f: (_, [t]) => new Date(toNum(t ?? rt.b.time[rt.i])).getUTCHours() },
    minute: { p: ['time'], f: (_, [t]) => new Date(toNum(t ?? rt.b.time[rt.i])).getUTCMinutes() },
  };
  return lib;
}

const SERIES_VARS = ['open', 'high', 'low', 'close', 'volume', 'hl2', 'hlc3', 'ohlc4', 'hlcc4', 'time', 'time_close', 'bar_index', 'ta.tr', 'ta.obv', 'ta.vwap', 'ta.accdist'] as const;

function precompute(b: BarColumns & { intervalMs: number }): Record<string, Float64Array> {
  const n = b.length;
  const f = (g: (i: number) => number): Float64Array => {
    const o = new Float64Array(n);
    for (let i = 0; i < n; i++) o[i] = g(i);
    return o;
  };
  const tr = f((i) => (i === 0 ? b.high[0]! - b.low[0]! : Math.max(b.high[i]! - b.low[i]!, Math.abs(b.high[i]! - b.close[i - 1]!), Math.abs(b.low[i]! - b.close[i - 1]!))));
  let obv = 0;
  let ad = 0;
  let day = NaN;
  let pv = 0;
  let vv = 0;
  const vol = (i: number): number => (fin(b.volume[i]!) ? b.volume[i]! : 0);
  return {
    open: b.open.subarray(0, n),
    high: b.high.subarray(0, n),
    low: b.low.subarray(0, n),
    close: b.close.subarray(0, n),
    volume: b.volume.subarray(0, n),
    hl2: f((i) => (b.high[i]! + b.low[i]!) / 2),
    hlc3: f((i) => (b.high[i]! + b.low[i]! + b.close[i]!) / 3),
    ohlc4: f((i) => (b.open[i]! + b.high[i]! + b.low[i]! + b.close[i]!) / 4),
    hlcc4: f((i) => (b.high[i]! + b.low[i]! + 2 * b.close[i]!) / 4),
    time: b.time.subarray(0, n),
    time_close: f((i) => b.time[i]! + b.intervalMs),
    bar_index: f((i) => i),
    'ta.tr': tr,
    tr,
    'ta.obv': f((i) => (obv += i === 0 ? 0 : b.close[i]! > b.close[i - 1]! ? vol(i) : b.close[i]! < b.close[i - 1]! ? -vol(i) : 0)),
    'ta.accdist': f((i) => {
      const r = b.high[i]! - b.low[i]!;
      return (ad += r === 0 ? 0 : ((b.close[i]! - b.low[i]! - (b.high[i]! - b.close[i]!)) / r) * vol(i));
    }),
    'ta.vwap': f((i) => {
      const d = Math.floor(b.time[i]! / 86_400_000);
      if (d !== day) {
        day = d;
        pv = vv = 0;
      }
      pv += ((b.high[i]! + b.low[i]! + b.close[i]!) / 3) * vol(i);
      vv += vol(i);
      return vv > 0 ? pv / vv : NaN;
    }),
  };
}

// ---------------------------------------------------------------------------------------
// Compiler
// ---------------------------------------------------------------------------------------

export class CompiledScript {
  readonly meta: ScriptMeta;
  private readonly rt: Rt;
  private readonly body: Fn;
  private readonly rootFrame: Frame;

  constructor(source: string) {
    const { body } = Parser.parse(source);
    this.rootFrame = new Frame();
    const meta: ScriptMeta = { title: 'Papaya script', short: 'Script', overlay: false, inputs: [], plots: [], hlines: [], fills: [], warnings: [] };
    const handles = new Map<string, { plot: number } | { hline: number }>();
    this.meta = meta;
    const rt = {} as Rt;
    this.rt = rt;
    const lib = makeLibrary(rt);
    const funcs = new Map<string, FuncInfo>();
    const warned = new Set<string>();
    const inputKeys = new Set<string>();

    const fail = (msg: string, at: Pos): never => {
      throw new PapayaError(msg, at.line, at.col);
    };
    const lookup = (sc: Scope, name: string): { slot: number; global: boolean } | null => {
      for (let s: Scope | null = sc; s; s = s.parent) {
        const v = s.names.get(name);
        if (v !== undefined) return { slot: v, global: s.global && !sc.global ? true : false };
      }
      return null;
    };
    const child = (sc: Scope): Scope => ({ names: new Map(), parent: sc, frame: sc.frame, global: sc.global });

    /** Constant-fold literals for metadata (titles, defaults, colours, styles). */
    const constEval = (e: Expr | undefined): V => {
      if (!e) return undefined;
      switch (e.k) {
        case 'num':
        case 'str':
        case 'bool':
        case 'color':
          return e.v;
        case 'na':
          return NaN;
        case 'unary':
          return e.op === '-' ? -toNum(constEval(e.e)) : constEval(e.e);
        case 'id':
          if (e.name.startsWith('color.')) return COLORS[e.name.slice(6)];
          return e.name;
        case 'tuple':
          return e.items.map(constEval);
        case 'call':
          if (e.callee === 'color.new') return hexToRgba(String(constEval(e.args[0] ?? e.named.color)), toNum(constEval(e.args[1] ?? e.named.transp) ?? 0));
          return undefined;
        default:
          return undefined;
      }
    };
    const argOf = (e: Extract<Expr, { k: 'call' }>, i: number, name: string): Expr | undefined => e.named[name] ?? e.args[i];

    const seriesArr = (name: string): Fn | null => ((SERIES_VARS as readonly string[]).includes(name) ? () => rt.pre[name] : null);

    const readVar = (r: { slot: number; global: boolean }): Fn => {
      const s = r.slot;
      return r.global ? () => rt.root.vars[s]![rt.i] ?? NaN : () => rt.inst.vars[s]![rt.i] ?? NaN;
    };
    const writeVar = (r: { slot: number; global: boolean }, v: V): V => {
      const inst = r.global ? rt.root : rt.inst;
      inst.vars[r.slot]![rt.i] = v;
      inst.last[r.slot] = v;
      return v;
    };

    const compileId = (e: Extract<Expr, { k: 'id' }>, sc: Scope): Fn => {
      const r = lookup(sc, e.name);
      if (r) return readVar(r);
      const arr = seriesArr(e.name);
      if (arr) return () => arr()[rt.i] ?? NaN;
      const n = e.name;
      if (n.startsWith('color.')) {
        const col = COLORS[n.slice(6)];
        if (!col) fail(`Unknown colour "${n}"`, e);
        return () => col;
      }
      switch (n) {
        case 'last_bar_index':
          return () => rt.n - 1;
        case 'math.pi':
          return () => Math.PI;
        case 'math.e':
          return () => Math.E;
        case 'math.phi':
          return () => 1.618033988749895;
        case 'math.rphi':
          return () => 0.618033988749895;
        case 'barstate.isfirst':
          return () => rt.i === 0;
        case 'barstate.islast':
          return () => rt.i === rt.n - 1;
        case 'barstate.isconfirmed':
        case 'barstate.ishistory':
        case 'barstate.isnew':
          return () => true;
        case 'barstate.isrealtime':
          return () => false;
        case 'timeframe.isintraday':
          return () => rt.b.intervalMs < 86_400_000;
        case 'timeframe.isdaily':
          return () => rt.b.intervalMs >= 86_400_000 && rt.b.intervalMs < 7 * 86_400_000;
        case 'timeframe.isweekly':
          return () => rt.b.intervalMs >= 7 * 86_400_000 && rt.b.intervalMs < 28 * 86_400_000;
        case 'timeframe.ismonthly':
          return () => rt.b.intervalMs >= 28 * 86_400_000;
        case 'timeframe.isseconds':
          return () => rt.b.intervalMs < 60_000;
        case 'timeframe.isminutes':
          return () => rt.b.intervalMs >= 60_000 && rt.b.intervalMs < 86_400_000;
        case 'timeframe.multiplier':
          return () => {
            const m = rt.b.intervalMs;
            return m >= 86_400_000 ? Math.round(m / 86_400_000) : m >= 60_000 ? Math.round(m / 60_000) : Math.round(m / 1000);
          };
        case 'timeframe.period':
          return () => {
            const m = rt.b.intervalMs;
            return m >= 86_400_000 ? `${Math.round(m / 86_400_000)}D` : m >= 60_000 ? String(Math.round(m / 60_000)) : `${Math.round(m / 1000)}S`;
          };
        case 'syminfo.ticker':
        case 'syminfo.tickerid':
          return () => rt.opts.symbol ?? '';
        case 'syminfo.mintick':
          return () => rt.opts.mintick ?? 0.01;
        case 'year':
        case 'month':
        case 'dayofmonth':
        case 'dayofweek':
        case 'hour':
        case 'minute': {
          const f = lib[n]!.f;
          return () => f({}, []);
        }
      }
      // Namespaced constants (plot.style_*, shape.*, location.*, order.*…) evaluate to their name.
      if (/^(plot|hline|shape|location|size|display|format|order|extend|xloc|yloc|line|label|position|text|font|scale|currency|dayofweek|session|alert|barmerge|adjustment)\./.test(n)) return () => n;
      return fail(`Unknown identifier "${n}"`, e);
    };

    const compileCall = (e: Extract<Expr, { k: 'call' }>, sc: Scope): Fn => {
      const name = e.callee;
      // ---- declarations and metadata ----
      if (name === 'indicator' || name === 'study' || name === 'strategy') {
        if (name === 'strategy') meta.warnings.push('strategy() runs as an indicator; orders are not simulated yet.');
        meta.title = String(constEval(argOf(e, 0, 'title')) ?? meta.title);
        meta.short = String(constEval(argOf(e, 1, 'shorttitle')) ?? meta.title);
        meta.overlay = constEval(e.named.overlay) === true;
        const prec = constEval(e.named.precision);
        if (typeof prec === 'number') meta.precision = prec;
        return () => NaN;
      }
      if (name === 'input' || name.startsWith('input.')) {
        const kind = name === 'input' ? 'auto' : name.slice(6);
        const defE = argOf(e, 0, 'defval');
        let def = constEval(defE);
        const title = String(constEval(argOf(e, 1, 'title')) ?? `Input ${meta.inputs.length + 1}`);
        let key = title.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || `input${meta.inputs.length + 1}`;
        while (inputKeys.has(key)) key += '_';
        inputKeys.add(key);
        const options = constEval(e.named.options);
        const spec: InputSpec = { key, label: title, kind: 'float', default: def ?? 0 };
        if (kind === 'source' || (kind === 'auto' && defE?.k === 'id' && seriesArr(String(def)))) {
          spec.kind = 'source';
          spec.default = String(def ?? 'close');
          spec.options = ['close', 'open', 'high', 'low', 'hl2', 'hlc3', 'ohlc4', 'hlcc4', 'volume'];
          meta.inputs.push(spec);
          return () => rt.pre[String(rt.inputs[key] ?? spec.default)]?.[rt.i] ?? NaN;
        }
        if (kind === 'bool' || typeof def === 'boolean') spec.kind = 'bool';
        else if (kind === 'string' || kind === 'timeframe' || kind === 'session' || kind === 'symbol' || typeof def === 'string' || Array.isArray(options)) {
          spec.kind = 'select';
          spec.options = Array.isArray(options) ? options.map(String) : [String(def ?? '')];
          def = String(def ?? spec.options[0] ?? '');
          spec.default = def;
        } else if (kind === 'color') {
          spec.kind = 'select';
          spec.options = [String(def)];
        } else {
          spec.kind = kind === 'int' || (kind === 'auto' && Number.isInteger(def)) ? 'int' : 'float';
          const mn = constEval(e.named.minval);
          const mx = constEval(e.named.maxval);
          const stp = constEval(e.named.step);
          if (typeof mn === 'number') spec.min = mn;
          if (typeof mx === 'number') spec.max = mx;
          if (typeof stp === 'number') spec.step = stp;
        }
        meta.inputs.push(spec);
        return () => rt.inputs[key] ?? spec.default;
      }
      if (name === 'plot') {
        const k = meta.plots.length;
        const title = String(constEval(argOf(e, 1, 'title')) ?? `Plot ${k + 1}`);
        const colE = argOf(e, 2, 'color');
        const staticColor = constEval(colE);
        const style = String(constEval(e.named.style) ?? 'plot.style_line');
        const width = toNum(constEval(argOf(e, 3, 'linewidth')) ?? 1.5);
        meta.plots.push({ key: `plot${k}`, title, kind: PLOT_STYLE[style] ?? 'line', color: typeof staticColor === 'string' && staticColor.startsWith('#') ? staticColor : (typeof staticColor === 'string' && staticColor.startsWith('rgb') ? staticColor : ['#2962FF', '#FF6D00', '#089981', '#F23645', '#7E57C2'][k % 5]!), width: fin(width) ? width : 1.5 });
        const val = compileExpr(argOf(e, 0, 'series') ?? fail('plot() needs a series', e), sc);
        const col = colE && !(typeof staticColor === 'string') ? compileExpr(colE, sc) : null;
        return () => {
          rt.plots[k]![rt.i] = toNum(val());
          if (col) {
            const cv = col();
            const c2 = typeof cv === 'string' ? cv : null;
            if (c2) {
              if (rt.plotColors[k] && rt.plotColors[k] !== c2 && !rt.colorSeries[k]) rt.colorSeries[k] = new Array(rt.n).fill(null);
              rt.plotColors[k] = c2;
            }
            const series = rt.colorSeries[k];
            if (series) series[rt.i] = c2;
            else (rt.colorFirst[k] ??= []).push([rt.i, c2]);
          }
          return k;
        };
      }
      if (name === 'hline') {
        const k = meta.hlines.length;
        const colE = argOf(e, 2, 'color');
        const col = constEval(colE);
        meta.hlines.push({ title: String(constEval(argOf(e, 1, 'title')) ?? `Level ${k + 1}`), color: typeof col === 'string' && !col.includes('.') ? col : 'rgba(120,123,134,0.6)' });
        const val = compileExpr(argOf(e, 0, 'price') ?? fail('hline() needs a price', e), sc);
        return () => {
          if (!fin(rt.hlines[k]!)) rt.hlines[k] = toNum(val());
          return k;
        };
      }
      if (name === 'plotshape' || name === 'plotchar') {
        const isChar = name === 'plotchar';
        const val = compileExpr(argOf(e, 0, 'series') ?? fail(`${name}() needs a series`, e), sc);
        const styleE = isChar ? undefined : argOf(e, 2, 'style');
        const shape = isChar ? 'char' : (SHAPES[String(constEval(styleE) ?? 'shape.xcross')] ?? 'xcross');
        const chr = isChar ? String(constEval(argOf(e, 2, 'char')) ?? '•') : undefined;
        const at = LOCATIONS[String(constEval(argOf(e, 3, 'location')) ?? 'location.abovebar')] ?? 'above';
        const colE = argOf(e, 4, 'color');
        const colStatic = constEval(colE);
        const colF = colE && typeof colStatic !== 'string' ? compileExpr(colE, sc) : null;
        const text = constEval(e.named.text);
        const size = SIZES[String(constEval(e.named.size) ?? 'size.auto')] ?? 8;
        const fallback = '#2962FF';
        return () => {
          const v = val();
          const hit = at === 'price' ? fin(toNum(v)) : truthy(v);
          if (!hit) return NaN;
          const c = colF ? colF() : colStatic;
          if (isNa(c)) return NaN;
          const m: ScriptMark = { index: rt.i, at, shape, color: typeof c === 'string' ? c : fallback, size };
          if (at === 'price') m.price = toNum(v);
          else if (rt.meta.overlay === false) m.price = toNum(v);
          if (typeof text === 'string' && text) m.text = text;
          if (chr) m.char = chr;
          rt.marks.push(m);
          return NaN;
        };
      }
      if (name === 'bgcolor') {
        const colE = argOf(e, 0, 'color') ?? fail('bgcolor() needs a colour', e);
        const colF = compileExpr(colE, sc);
        return () => {
          const c = colF();
          if (typeof c === 'string') (rt.bg ??= new Array(rt.n).fill(null))[rt.i] = c;
          return NaN;
        };
      }
      if (name === 'fill') {
        const ref = (x: Expr | undefined): { plot: number } | { hline: number } | null => (x && x.k === 'id' ? (handles.get(x.name) ?? null) : null);
        const a = ref(argOf(e, 0, 'plot1') ?? argOf(e, 0, 'hline1'));
        const b = ref(argOf(e, 1, 'plot2') ?? argOf(e, 1, 'hline2'));
        const col = constEval(argOf(e, 2, 'color'));
        if (!a || !b) {
          meta.warnings.push(`fill() on line ${e.line} needs two variables assigned from plot() or hline(); it is ignored.`);
          return () => NaN;
        }
        meta.fills.push({ a, b, color: typeof col === 'string' && !col.startsWith('color.') ? col : 'rgba(41,98,255,0.12)' });
        return () => NaN;
      }
      if (UNSUPPORTED.test(name)) {
        if (!warned.has(name)) {
          warned.add(name);
          meta.warnings.push(`${name}() is not drawn yet and is ignored (line ${e.line}).`);
        }
        // still evaluate arguments for side effects? No: they are visual only.
        return () => NaN;
      }
      // ---- user functions ----
      const fn = funcs.get(name);
      if (fn) {
        const argFns = e.args.map((a) => compileExpr(a, sc));
        const id = e.id;
        const named = Object.entries(e.named);
        if (named.length) fail('Named arguments for user functions are not supported yet', e);
        return () => {
          const vals = argFns.map((f) => f());
          const parent = rt.inst;
          let kid = parent.kids.get(id);
          if (!kid) {
            kid = new Inst(fn.frame, rt.n);
            parent.kids.set(id, kid);
          }
          if (++rt.depth > 64) {
            rt.depth = 0;
            throw new Error(`Function ${name}() calls itself too deeply (recursion is not supported)`);
          }
          beginBar(kid);
          rt.inst = kid;
          try {
            fn.params.forEach((p, i) => {
              const v = i < vals.length ? vals[i] : p.def ? p.def() : NaN;
              kid.vars[p.slot]![rt.i] = v;
              kid.last[p.slot] = v;
            });
            return fn.body();
          } finally {
            rt.inst = parent;
            rt.depth--;
          }
        };
      }
      // ---- library ----
      const b = lib[name];
      if (!b) return fail(`Unknown function "${name}"`, e);
      let argFns: Fn[];
      if (b.p[0] === '*') argFns = e.args.map((a) => compileExpr(a, sc));
      else {
        for (const k of Object.keys(e.named)) if (!b.p.includes(k)) fail(`${name}() has no parameter "${k}"`, e);
        if (e.args.length > b.p.length) fail(`${name}() takes at most ${b.p.length} arguments`, e);
        argFns = b.p.map((pn, i) => {
          const a = e.named[pn] ?? e.args[i];
          return a ? compileExpr(a, sc) : () => undefined;
        });
        // trim trailing undefined so overloads (ta.highest(len)) can detect arity
        while (argFns.length && !(e.named[b.p[argFns.length - 1]!] ?? e.args[argFns.length - 1])) argFns.pop();
      }
      const id = e.id;
      const f = b.f;
      return () => {
        const states = rt.inst.states;
        const st = (states[id] ??= {});
        return f(
          st,
          argFns.map((a) => a()),
        );
      };
    };

    const BIN: Record<string, (a: V, b: V) => V> = {
      '+': (a, b) => (typeof a === 'string' || typeof b === 'string' ? `${isNa(a) ? '' : a}${isNa(b) ? '' : b}` : toNum(a) + toNum(b)),
      '-': (a, b) => toNum(a) - toNum(b),
      '*': (a, b) => toNum(a) * toNum(b),
      '/': (a, b) => {
        const r = toNum(a) / toNum(b);
        return fin(r) ? r : NaN;
      },
      '%': (a, b) => toNum(a) % toNum(b),
      '<': (a, b) => toNum(a) < toNum(b),
      '>': (a, b) => toNum(a) > toNum(b),
      '<=': (a, b) => toNum(a) <= toNum(b),
      '>=': (a, b) => toNum(a) >= toNum(b),
      '==': (a, b) => (typeof a === 'number' || typeof b === 'number' ? toNum(a) === toNum(b) : a === b),
      '!=': (a, b) => (typeof a === 'number' || typeof b === 'number' ? !(toNum(a) === toNum(b)) && !isNa(a) && !isNa(b) : a !== b),
    };

    const compileExpr = (e: Expr, sc: Scope): Fn => {
      switch (e.k) {
        case 'num':
        case 'str':
        case 'bool':
        case 'color': {
          const v = e.v;
          return () => v;
        }
        case 'na':
          return () => NaN;
        case 'id':
          return compileId(e, sc);
        case 'call':
          return compileCall(e, sc);
        case 'tuple': {
          const items = e.items.map((x) => compileExpr(x, sc));
          return () => items.map((f) => f());
        }
        case 'unary': {
          const x = compileExpr(e.e, sc);
          if (e.op === 'not') return () => !truthy(x());
          if (e.op === '-') return () => -toNum(x());
          return x;
        }
        case 'bin': {
          const a = compileExpr(e.a, sc);
          const b = compileExpr(e.b, sc);
          if (e.op === 'and') return () => truthy(a()) && truthy(b());
          if (e.op === 'or') return () => truthy(a()) || truthy(b());
          const f = BIN[e.op]!;
          return () => f(a(), b());
        }
        case 'tern': {
          const c = compileExpr(e.c, sc);
          const a = compileExpr(e.a, sc);
          const b = compileExpr(e.b, sc);
          return () => (truthy(c()) ? a() : b());
        }
        case 'index': {
          const k = compileExpr(e.idx, sc);
          const off = (): number => Math.round(toNum(k()));
          if (e.obj.k === 'id') {
            const r = lookup(sc, e.obj.name);
            if (r) {
              const s = r.slot;
              const g = r.global;
              return () => {
                const j = rt.i - off();
                return j < 0 ? NaN : ((g ? rt.root : rt.inst).vars[s]![j] ?? NaN);
              };
            }
            const arr = seriesArr(e.obj.name);
            if (arr) return () => arr()[rt.i - off()] ?? NaN;
          }
          // history of an arbitrary expression: record it every time it is evaluated
          const inner = compileExpr(e.obj, sc);
          const id = e.id;
          return () => {
            const buf: V[] = (rt.inst.states[id] ??= []);
            buf[rt.i] = inner();
            const j = rt.i - off();
            return j < 0 ? NaN : (buf[j] ?? NaN);
          };
        }
        case 'if': {
          const c = compileExpr(e.cond, sc);
          const t = compileBlock(e.then, child(sc));
          const f = e.els ? compileBlock(e.els, child(sc)) : null;
          return () => (truthy(c()) ? t() : f ? f() : NaN);
        }
        case 'switch': {
          const subj = e.subject ? compileExpr(e.subject, sc) : null;
          const cases = e.cases.map((cs) => ({ when: cs.when ? compileExpr(cs.when, sc) : null, body: compileBlock(cs.body, child(sc)) }));
          return () => {
            const s = subj ? subj() : undefined;
            for (const cs of cases) {
              if (!cs.when) return cs.body();
              const w = cs.when();
              if (subj ? BIN['=='](s, w) : truthy(w)) return cs.body();
            }
            return NaN;
          };
        }
        case 'for': {
          const inner = child(sc);
          const slot = sc.frame.add(false);
          inner.names.set(e.v, slot);
          const ref = { slot, global: false };
          const from = compileExpr(e.from, sc);
          const to = compileExpr(e.to, sc);
          const by = e.by ? compileExpr(e.by, sc) : null;
          const body = compileBlock(e.body, inner);
          return () => {
            const a = toNum(from());
            const z = toNum(to());
            if (!fin(a) || !fin(z)) return NaN;
            const step = by ? Math.abs(toNum(by())) || 1 : 1;
            const dir = z >= a ? 1 : -1;
            let last: V = NaN;
            let guard = 0;
            for (let v = a; dir > 0 ? v <= z : v >= z; v += dir * step) {
              if (++guard > 100_000) throw new Error('Loop ran more than 100,000 iterations on one bar');
              writeVar(ref, v);
              try {
                last = body();
              } catch (x) {
                if (x === BREAK) break;
                if (x === CONTINUE) continue;
                throw x;
              }
            }
            return last;
          };
        }
        case 'forin': {
          const inner = child(sc);
          const slot = sc.frame.add(false);
          inner.names.set(e.v, slot);
          const ref = { slot, global: false };
          const iref = e.idx ? { slot: sc.frame.add(false), global: false } : null;
          if (e.idx && iref) inner.names.set(e.idx, iref.slot);
          const arrF = compileExpr(e.arr, sc);
          const body = compileBlock(e.body, inner);
          return () => {
            const a = arrF();
            if (!Array.isArray(a)) return NaN;
            let last: V = NaN;
            for (let i = 0; i < a.length; i++) {
              writeVar(ref, a[i]);
              if (iref) writeVar(iref, i);
              try {
                last = body();
              } catch (x) {
                if (x === BREAK) break;
                if (x === CONTINUE) continue;
                throw x;
              }
            }
            return last;
          };
        }
        case 'while': {
          const c = compileExpr(e.cond, sc);
          const body = compileBlock(e.body, child(sc));
          return () => {
            let last: V = NaN;
            let guard = 0;
            while (truthy(c())) {
              if (++guard > 100_000) throw new Error('Loop ran more than 100,000 iterations on one bar');
              try {
                last = body();
              } catch (x) {
                if (x === BREAK) break;
                if (x === CONTINUE) continue;
                throw x;
              }
            }
            return last;
          };
        }
      }
    };

    const compileStmt = (s: Stmt, sc: Scope): Fn => {
      switch (s.k) {
        case 'expr':
          return compileExpr(s.e, sc);
        case 'break':
          return () => {
            throw BREAK;
          };
        case 'continue':
          return () => {
            throw CONTINUE;
          };
        case 'decl': {
          const np = meta.plots.length;
          const nh = meta.hlines.length;
          const e = compileExpr(s.e, sc);
          if (s.e.k === 'call' && s.e.callee === 'plot' && meta.plots.length > np) handles.set(s.name, { plot: np });
          if (s.e.k === 'call' && s.e.callee === 'hline' && meta.hlines.length > nh) handles.set(s.name, { hline: nh });
          const slot = sc.frame.add(s.isVar);
          sc.names.set(s.name, slot);
          const ref = { slot, global: false };
          if (s.isVar) {
            return () => {
              const inst = rt.inst;
              if (!inst.init[slot]) {
                inst.init[slot] = true;
                return writeVar(ref, e());
              }
              return inst.vars[slot]![rt.i];
            };
          }
          return () => writeVar(ref, e());
        }
        case 'tdecl': {
          const e = compileExpr(s.e, sc);
          const refs = s.names.map((n) => {
            const slot = sc.frame.add(false);
            sc.names.set(n, slot);
            return { slot, global: false };
          });
          return () => {
            const v = e();
            const arr = Array.isArray(v) ? v : [v];
            refs.forEach((r, i) => writeVar(r, arr[i] ?? NaN));
            return v;
          };
        }
        case 'assign': {
          const r = lookup(sc, s.name) ?? fail(`"${s.name}" must be declared with = before using ${s.op}`, s);
          const e = compileExpr(s.e, sc);
          const read = readVar(r);
          if (s.op === ':=') return () => writeVar(r, e());
          const f = BIN[s.op[0]!]!;
          return () => writeVar(r, f(read(), e()));
        }
        case 'func': {
          if (!sc.global) fail('Functions must be declared at the top level', s);
          if (lib[s.name]) fail(`"${s.name}" is a built-in function name`, s);
          const frame = new Frame();
          const fsc: Scope = { names: new Map(), parent: sc, frame, global: false };
          const params = s.params.map((p) => {
            const slot = frame.add(false);
            fsc.names.set(p.name, slot);
            return { slot, def: p.def ? compileExpr(p.def, sc) : null };
          });
          const info: FuncInfo = { frame, params, body: () => NaN };
          funcs.set(s.name, info);
          info.body = compileBlock(s.body, fsc);
          return () => NaN;
        }
      }
    };

    const compileBlock = (stmts: Stmt[], sc: Scope): Fn => {
      const fns = stmts.map((s) => compileStmt(s, sc));
      if (fns.length === 1) return fns[0]!;
      return () => {
        let v: V = NaN;
        for (const f of fns) v = f();
        return v;
      };
    };

    const rootScope: Scope = { names: new Map(), parent: null, frame: this.rootFrame, global: true };
    this.body = compileBlock(body, rootScope);
    if (meta.plots.length === 0 && meta.hlines.length === 0) meta.warnings.push('The script has no plot() calls, so nothing is drawn.');

    function beginBar(inst: Inst): void {
      if (inst.bar === rt.i) return;
      inst.bar = rt.i;
      const fr = inst.frame;
      for (let s = 0; s < fr.slots; s++) inst.vars[s]![rt.i] = fr.isVar[s] ? inst.last[s] : NaN;
    }
    this.beginBar = beginBar;
  }

  private beginBar: (inst: Inst) => void;

  /** Execute over all bars. */
  run(bars: BarColumns, options: RunOptions = {}): RunResult {
    const n = bars.length;
    const b = { ...bars, intervalMs: options.intervalMs ?? (bars as { intervalMs?: number }).intervalMs ?? 60_000 };
    const rt = this.rt;
    rt.n = n;
    rt.b = b;
    rt.opts = options;
    rt.inputs = {};
    for (const i of this.meta.inputs) rt.inputs[i.key] = options.inputs?.[i.key] ?? i.default;
    rt.pre = precompute(b);
    rt.root = new Inst(this.rootFrame, n);
    rt.inst = rt.root;
    rt.plots = this.meta.plots.map(() => new Float64Array(n).fill(NaN));
    rt.plotColors = this.meta.plots.map(() => null);
    rt.colorSeries = this.meta.plots.map(() => null);
    rt.colorFirst = [];
    rt.marks = [];
    rt.bg = null;
    rt.meta = this.meta;
    rt.depth = 0;
    rt.hlines = this.meta.hlines.map(() => NaN);
    const started = Date.now();
    const budget = options.timeLimitMs ?? 5_000;
    for (let i = 0; i < n; i++) {
      if ((i & 255) === 0 && Date.now() - started > budget) throw new Error(`Script stopped: it ran longer than ${budget / 1000} s. Simplify loops or use fewer bars.`);
      rt.i = i;
      rt.inst = rt.root;
      this.beginBar(rt.root);
      try {
        this.body();
      } catch (x) {
        if (x === BREAK || x === CONTINUE) continue;
        const msg = x instanceof Error ? x.message : String(x);
        throw new Error(`Runtime error on bar ${i}: ${msg}`, { cause: x });
      }
    }
    // Plots whose colour changed part-way: back-fill the bars before the change.
    rt.colorSeries.forEach((series, k) => {
      if (!series) return;
      for (const [i, c] of rt.colorFirst[k] ?? []) series[i] = c;
    });
    return { plots: rt.plots, plotColors: rt.plotColors, colorSeries: rt.colorSeries, marks: rt.marks, background: rt.bg, hlines: rt.hlines };
  }
}

export function compile(source: string): CompiledScript {
  return new CompiledScript(source);
}

/** Every callable name with its parameters (editor autocomplete, docs). */
export const PAPAYA_FUNCTIONS: ReadonlyArray<{ name: string; params: readonly string[] }> = [
  { name: 'indicator', params: ['title', 'shorttitle', 'overlay', 'precision'] },
  { name: 'plot', params: ['series', 'title', 'color', 'linewidth', 'style'] },
  { name: 'hline', params: ['price', 'title', 'color'] },
  { name: 'input.int', params: ['defval', 'title', 'minval', 'maxval', 'step'] },
  { name: 'input.float', params: ['defval', 'title', 'minval', 'maxval', 'step'] },
  { name: 'input.bool', params: ['defval', 'title'] },
  { name: 'input.string', params: ['defval', 'title', 'options'] },
  { name: 'input.source', params: ['defval', 'title'] },
  ...Object.entries(makeLibrary({} as Rt)).map(([name, b]) => ({ name, params: b.p[0] === '*' ? ['...values'] : b.p })),
];

/** Built-in variables. */
export const PAPAYA_VARIABLES: readonly string[] = [...SERIES_VARS, 'last_bar_index', 'na', 'barstate.isfirst', 'barstate.islast', 'timeframe.period', 'timeframe.isintraday', 'syminfo.ticker', 'syminfo.mintick', 'math.pi', ...Object.keys(COLORS).map((c) => `color.${c}`), ...Object.keys(PLOT_STYLE)];
