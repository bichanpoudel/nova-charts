import { TimeZoneResolver, type BarColumns } from '@nova-charts/core';
import { newDrawingId } from './manager';
import { getTool } from './registry';
import { DEFAULT_STYLE, type Anchor, type Drawing, type DrawingStyle, type ParamValue } from './types';

/**
 * Smart tools: pure analysis over bars that returns ordinary drawings (so users
 * can edit, style, lock or delete them like any other drawing).
 */

export interface SmartInput {
  bars: BarColumns;
  /** Inclusive index range to analyse (usually the visible range). */
  from: number;
  to: number;
  /** Interval in ms (session boxes are intraday only). */
  intervalMs: number;
}

export interface Pivots {
  highs: number[];
  lows: number[];
}

/** Swing highs/lows: strictly above/below `left` bars before and at least as extreme as `right` bars after. */
export function pivots(b: BarColumns, from: number, to: number, left = 3, right = 3): Pivots {
  const highs: number[] = [];
  const lows: number[] = [];
  for (let i = Math.max(from, left); i <= Math.min(to, b.length - 1 - right); i++) {
    let isH = true;
    let isL = true;
    for (let k = 1; k <= left && (isH || isL); k++) {
      if (b.high[i - k]! >= b.high[i]!) isH = false;
      if (b.low[i - k]! <= b.low[i]!) isL = false;
    }
    for (let k = 1; k <= right && (isH || isL); k++) {
      if (b.high[i + k]! > b.high[i]!) isH = false;
      if (b.low[i + k]! < b.low[i]!) isL = false;
    }
    if (isH) highs.push(i);
    if (isL) lows.push(i);
  }
  return { highs, lows };
}

export function atr(b: BarColumns, from: number, to: number): number {
  let s = 0;
  let n = 0;
  for (let i = Math.max(1, from); i <= to; i++) {
    s += Math.max(b.high[i]! - b.low[i]!, Math.abs(b.high[i]! - b.close[i - 1]!), Math.abs(b.low[i]! - b.close[i - 1]!));
    n++;
  }
  return n ? s / n : 0;
}

export function make(type: string, points: Anchor[], style: Partial<DrawingStyle> = {}, params: Record<string, ParamValue> = {}, name?: string): Drawing {
  const def = getTool(type);
  return {
    id: newDrawingId(),
    type,
    points,
    style: { ...DEFAULT_STYLE, ...(def?.defaults ?? {}), ...style },
    params: { ...(def?.params ?? {}), ...params },
    locked: false,
    hidden: false,
    z: 0,
    paneIndex: 0,
    createdAt: Date.now(),
    ...(name ? { name } : {}),
  };
}

const at = (b: BarColumns, i: number, price: number): Anchor => ({ time: b.time[Math.max(0, Math.min(b.length - 1, i))]!, price });
const UP = '#1FBF8F';
const DOWN = '#EF4F6B';

export function autoTrendlines(s: SmartInput): Drawing[] {
  const { bars: b, from, to } = s;
  const p = pivots(b, from, to, 5, 5);
  const out: Drawing[] = [];
  const hs = p.highs.slice(-2);
  if (hs.length === 2 && b.high[hs[1]!]! < b.high[hs[0]!]!) {
    out.push(make('trend-line', [at(b, hs[0]!, b.high[hs[0]!]!), at(b, hs[1]!, b.high[hs[1]!]!)], { color: DOWN, extendRight: true }, {}, 'Auto resistance trendline'));
  }
  const ls = p.lows.slice(-2);
  if (ls.length === 2 && b.low[ls[1]!]! > b.low[ls[0]!]!) {
    out.push(make('trend-line', [at(b, ls[0]!, b.low[ls[0]!]!), at(b, ls[1]!, b.low[ls[1]!]!)], { color: UP, extendRight: true }, {}, 'Auto support trendline'));
  }
  return out;
}

export function supportResistanceZones(s: SmartInput, maxZones = 6): Drawing[] {
  const { bars: b, from, to } = s;
  const p = pivots(b, from, to, 4, 4);
  const a = atr(b, from, to) || 1;
  const tol = a * 0.5;
  const touches = [...p.highs.map((i) => ({ i, price: b.high[i]! })), ...p.lows.map((i) => ({ i, price: b.low[i]! }))].sort((x, y) => x.price - y.price);
  const clusters: Array<{ lo: number; hi: number; first: number; n: number }> = [];
  for (const t of touches) {
    const c = clusters[clusters.length - 1];
    if (c && t.price - c.hi <= tol) {
      c.hi = t.price;
      c.first = Math.min(c.first, t.i);
      c.n++;
    } else clusters.push({ lo: t.price, hi: t.price, first: t.i, n: 1 });
  }
  const last = b.close[to]!;
  return clusters
    .filter((c) => c.n >= 2)
    .sort((x, y) => y.n - x.n)
    .slice(0, maxZones)
    .map((c) => {
      const isRes = (c.lo + c.hi) / 2 > last;
      const col = isRes ? DOWN : UP;
      return make('rectangle', [at(b, c.first, c.hi + a * 0.1), at(b, to, c.lo - a * 0.1)], { color: col, fill: isRes ? 'rgba(239,79,107,0.14)' : 'rgba(31,191,143,0.14)', extendRight: true, text: `${isRes ? 'R' : 'S'} ×${c.n}`, textColor: col, fontSize: 11 }, {}, `${isRes ? 'Resistance' : 'Support'} zone (${c.n} touches)`);
    });
}

export function supplyDemandZones(s: SmartInput, max = 6): Drawing[] {
  const { bars: b, from, to } = s;
  const a = atr(b, from, to) || 1;
  const out: Drawing[] = [];
  for (let i = to; i >= from + 3 && out.length < max; i--) {
    const range = b.high[i]! - b.low[i]!;
    const body = Math.abs(b.close[i]! - b.open[i]!);
    if (range < 2 * a || body < 0.6 * range) continue;
    // Base: up to three quiet bars just before the impulse.
    let k = i - 1;
    while (k > i - 4 && k > from && b.high[k]! - b.low[k]! < a) k--;
    const baseStart = k + 1;
    if (baseStart >= i) continue;
    let lo = Infinity;
    let hi = -Infinity;
    for (let j = baseStart; j < i; j++) {
      lo = Math.min(lo, b.low[j]!);
      hi = Math.max(hi, b.high[j]!);
    }
    const demand = b.close[i]! > b.open[i]!;
    out.push(
      make('rectangle', [at(b, baseStart, hi), at(b, to, lo)], { color: demand ? UP : DOWN, fill: demand ? 'rgba(31,191,143,0.16)' : 'rgba(239,79,107,0.16)', text: demand ? 'Demand' : 'Supply', textColor: demand ? UP : DOWN, fontSize: 11 }, {}, demand ? 'Demand zone' : 'Supply zone'),
    );
    i = baseStart;
  }
  return out;
}

export interface StructureEvent {
  index: number;
  kind: 'BOS' | 'CHoCH';
  dir: 'up' | 'down';
  level: number;
  pivot: number;
}

/** Break of structure / change of character from confirmed swing points. */
export function marketStructure(b: BarColumns, from: number, to: number, swing = 3): StructureEvent[] {
  const p = pivots(b, from, to, swing, swing);
  const out: StructureEvent[] = [];
  let trend: 'up' | 'down' | 'none' = 'none';
  let lastHigh = -1;
  let lastLow = -1;
  let hi = 0;
  let li = 0;
  for (let i = from; i <= to; i++) {
    // A pivot is confirmed `swing` bars after it forms.
    while (hi < p.highs.length && p.highs[hi]! + swing <= i) lastHigh = p.highs[hi++]!;
    while (li < p.lows.length && p.lows[li]! + swing <= i) lastLow = p.lows[li++]!;
    if (lastHigh >= 0 && b.close[i]! > b.high[lastHigh]!) {
      out.push({ index: i, kind: trend === 'down' ? 'CHoCH' : 'BOS', dir: 'up', level: b.high[lastHigh]!, pivot: lastHigh });
      trend = 'up';
      lastHigh = -1;
    } else if (lastLow >= 0 && b.close[i]! < b.low[lastLow]!) {
      out.push({ index: i, kind: trend === 'up' ? 'CHoCH' : 'BOS', dir: 'down', level: b.low[lastLow]!, pivot: lastLow });
      trend = 'down';
      lastLow = -1;
    }
  }
  return out;
}

export function structureMarkers(s: SmartInput): Drawing[] {
  const { bars: b } = s;
  return marketStructure(b, s.from, s.to)
    .slice(-12)
    .map((e) => {
      const col = e.dir === 'up' ? UP : DOWN;
      return make('trend-line', [at(b, e.pivot, e.level), at(b, e.index, e.level)], { color: col, dash: 'dashed', text: e.kind, textColor: col, fontSize: 11 }, {}, `${e.kind} ${e.dir}`);
    });
}

export interface Gap {
  start: number;
  end: number;
  top: number;
  bottom: number;
  dir: 'up' | 'down';
  filled: boolean;
}

/** Three-bar fair value gaps and where (if) they were filled. */
export function fairValueGaps(b: BarColumns, from: number, to: number): Gap[] {
  const out: Gap[] = [];
  for (let i = Math.max(from, 2); i <= to; i++) {
    if (b.low[i]! > b.high[i - 2]!) out.push({ start: i - 2, end: to, top: b.low[i]!, bottom: b.high[i - 2]!, dir: 'up', filled: false });
    else if (b.high[i]! < b.low[i - 2]!) out.push({ start: i - 2, end: to, top: b.low[i - 2]!, bottom: b.high[i]!, dir: 'down', filled: false });
  }
  for (const g of out) {
    for (let j = g.start + 3; j <= to; j++) {
      if ((g.dir === 'up' && b.low[j]! <= g.bottom) || (g.dir === 'down' && b.high[j]! >= g.top)) {
        g.end = j;
        g.filled = true;
        break;
      }
    }
  }
  return out;
}

export function fvgZones(s: SmartInput, max = 20): Drawing[] {
  const { bars: b } = s;
  return fairValueGaps(b, s.from, s.to)
    .filter((g) => !g.filled)
    .slice(-max)
    .map((g) =>
      make('rectangle', [at(b, g.start, g.top), at(b, g.end, g.bottom)], { color: g.dir === 'up' ? UP : DOWN, fill: g.dir === 'up' ? 'rgba(31,191,143,0.18)' : 'rgba(239,79,107,0.18)', width: 1, text: 'FVG', textColor: g.dir === 'up' ? UP : DOWN, fontSize: 10, extendRight: true }, {}, `Fair value gap (${g.dir})`),
    );
}

export function orderBlocks(s: SmartInput, max = 6): Drawing[] {
  const { bars: b } = s;
  const out: Drawing[] = [];
  for (const e of marketStructure(b, s.from, s.to).reverse()) {
    if (out.length >= max) break;
    // Last opposite-coloured candle before the move that broke structure.
    for (let j = e.index - 1; j >= Math.max(s.from, e.pivot - 10); j--) {
      const down = b.close[j]! < b.open[j]!;
      if ((e.dir === 'up' && down) || (e.dir === 'down' && !down)) {
        const col = e.dir === 'up' ? UP : DOWN;
        out.push(make('rectangle', [at(b, j, b.high[j]!), at(b, s.to, b.low[j]!)], { color: col, fill: e.dir === 'up' ? 'rgba(31,191,143,0.16)' : 'rgba(239,79,107,0.16)', text: e.dir === 'up' ? 'Bullish OB' : 'Bearish OB', textColor: col, fontSize: 10 }, {}, e.dir === 'up' ? 'Bullish order block' : 'Bearish order block'));
        break;
      }
    }
  }
  return out;
}

export function equalHighsLows(s: SmartInput): Drawing[] {
  const { bars: b, from, to } = s;
  const p = pivots(b, from, to, 3, 3);
  const tol = (atr(b, from, to) || 1) * 0.1;
  const out: Drawing[] = [];
  for (let k = 1; k < p.highs.length; k++) {
    const i = p.highs[k - 1]!;
    const j = p.highs[k]!;
    if (Math.abs(b.high[i]! - b.high[j]!) <= tol) out.push(make('trend-line', [at(b, i, b.high[i]!), at(b, j, b.high[j]!)], { color: DOWN, dash: 'dotted', text: 'EQH', textColor: DOWN, fontSize: 10 }, {}, 'Equal highs'));
  }
  for (let k = 1; k < p.lows.length; k++) {
    const i = p.lows[k - 1]!;
    const j = p.lows[k]!;
    if (Math.abs(b.low[i]! - b.low[j]!) <= tol) out.push(make('trend-line', [at(b, i, b.low[i]!), at(b, j, b.low[j]!)], { color: UP, dash: 'dotted', text: 'EQL', textColor: UP, fontSize: 10 }, {}, 'Equal lows'));
  }
  return out.slice(-12);
}

export function liquiditySweeps(s: SmartInput): Drawing[] {
  const { bars: b, from, to } = s;
  const p = pivots(b, from, to, 3, 3);
  const out: Drawing[] = [];
  let hi = 0;
  let li = 0;
  let lastHigh = -1;
  let lastLow = -1;
  for (let i = from; i <= to; i++) {
    while (hi < p.highs.length && p.highs[hi]! + 3 <= i) lastHigh = p.highs[hi++]!;
    while (li < p.lows.length && p.lows[li]! + 3 <= i) lastLow = p.lows[li++]!;
    if (lastHigh >= 0 && b.high[i]! > b.high[lastHigh]! && b.close[i]! < b.high[lastHigh]!) {
      out.push(make('arrow-mark-down', [at(b, i, b.high[i]!)], { text: 'Sweep' }, {}, 'Liquidity sweep (high)'));
      lastHigh = -1;
    }
    if (lastLow >= 0 && b.low[i]! < b.low[lastLow]! && b.close[i]! > b.low[lastLow]!) {
      out.push(make('arrow-mark-up', [at(b, i, b.low[i]!)], { text: 'Sweep' }, {}, 'Liquidity sweep (low)'));
      lastLow = -1;
    }
  }
  return out.slice(-15);
}

export interface SessionDef {
  name: string;
  timeZone: string;
  /** Minutes from local midnight. */
  start: number;
  end: number;
  color: string;
}

export const DEFAULT_SESSIONS: SessionDef[] = [
  { name: 'Asia', timeZone: 'Asia/Tokyo', start: 9 * 60, end: 15 * 60, color: '#A26BF2' },
  { name: 'London', timeZone: 'Europe/London', start: 8 * 60, end: 16 * 60 + 30, color: '#3FB6D9' },
  { name: 'New York', timeZone: 'America/New_York', start: 9 * 60 + 30, end: 16 * 60, color: '#F2A541' },
];

export function sessionBoxes(s: SmartInput, sessions: SessionDef[] = DEFAULT_SESSIONS, maxDays = 10): Drawing[] {
  const { bars: b, from, to } = s;
  if (s.intervalMs >= 86_400_000) return [];
  const out: Drawing[] = [];
  for (const sess of sessions) {
    const tz = new TimeZoneResolver(sess.timeZone);
    const boxes = new Map<number, { i0: number; i1: number; hi: number; lo: number }>();
    for (let i = from; i <= to; i++) {
      const local = tz.toLocal(b.time[i]!);
      const day = Math.floor(local / 86_400_000);
      const minute = Math.floor((local - day * 86_400_000) / 60_000);
      if (minute < sess.start || minute >= sess.end) continue;
      const bx = boxes.get(day);
      if (bx) {
        bx.i1 = i;
        bx.hi = Math.max(bx.hi, b.high[i]!);
        bx.lo = Math.min(bx.lo, b.low[i]!);
      } else boxes.set(day, { i0: i, i1: i, hi: b.high[i]!, lo: b.low[i]! });
    }
    for (const bx of [...boxes.values()].slice(-maxDays)) {
      out.push(make('rectangle', [at(b, bx.i0, bx.hi), at(b, bx.i1, bx.lo)], { color: sess.color, fill: `${sess.color}22`, width: 1, text: sess.name, textColor: sess.color, fontSize: 10 }, {}, `${sess.name} session`));
    }
  }
  return out;
}

// ---- harmonics -----------------------------------------------------------------------

/** Alternating zigzag of swing points. */
export function zigzag(b: BarColumns, from: number, to: number, swing = 4): Array<{ i: number; price: number; high: boolean }> {
  const p = pivots(b, from, to, swing, swing);
  const all = [...p.highs.map((i) => ({ i, price: b.high[i]!, high: true })), ...p.lows.map((i) => ({ i, price: b.low[i]!, high: false }))].sort((x, y) => x.i - y.i);
  const out: typeof all = [];
  for (const q of all) {
    const last = out[out.length - 1];
    if (last && last.high === q.high) {
      if ((q.high && q.price > last.price) || (!q.high && q.price < last.price)) out[out.length - 1] = q;
    } else out.push(q);
  }
  return out;
}

interface HarmonicSpec {
  name: string;
  ab: [number, number];
  bc: [number, number];
  cd: [number, number];
  ad: [number, number];
}

export const HARMONICS: HarmonicSpec[] = [
  { name: 'Gartley', ab: [0.568, 0.668], bc: [0.382, 0.886], cd: [1.13, 1.618], ad: [0.736, 0.836] },
  { name: 'Bat', ab: [0.382, 0.5], bc: [0.382, 0.886], cd: [1.618, 2.618], ad: [0.836, 0.936] },
  { name: 'Butterfly', ab: [0.736, 0.836], bc: [0.382, 0.886], cd: [1.618, 2.24], ad: [1.27, 1.618] },
  { name: 'Crab', ab: [0.382, 0.618], bc: [0.382, 0.886], cd: [2.24, 3.618], ad: [1.568, 1.668] },
];

export function classifyHarmonic(x: number, a: number, b2: number, c: number, d: number): string | null {
  const xa = Math.abs(a - x);
  const ab = Math.abs(b2 - a);
  const bc = Math.abs(c - b2);
  const cd = Math.abs(d - c);
  if (!xa || !ab || !bc) return null;
  const r = { ab: ab / xa, bc: bc / ab, cd: cd / bc, ad: Math.abs(d - a) / xa };
  const inR = (v: number, [lo, hi]: [number, number]): boolean => v >= lo && v <= hi;
  for (const h of HARMONICS) if (inR(r.ab, h.ab) && inR(r.bc, h.bc) && inR(r.cd, h.cd) && inR(r.ad, h.ad)) return h.name;
  return null;
}

export function harmonicPatterns(s: SmartInput, max = 3): Drawing[] {
  const { bars: b } = s;
  const zz = zigzag(b, s.from, s.to);
  const out: Drawing[] = [];
  for (let k = zz.length - 5; k >= 0 && out.length < max; k--) {
    const [x, a, bb, c, d] = zz.slice(k, k + 5) as [typeof zz[0], typeof zz[0], typeof zz[0], typeof zz[0], typeof zz[0]];
    const name = classifyHarmonic(x.price, a.price, bb.price, c.price, d.price);
    if (!name) continue;
    const bullish = !d.high;
    out.push(make('xabcd', [x, a, bb, c, d].map((q) => at(b, q.i, q.price)), { color: bullish ? UP : DOWN }, { name: `${bullish ? 'Bullish' : 'Bearish'} ${name}` }, `${bullish ? 'Bullish' : 'Bearish'} ${name}`));
  }
  return out;
}

export type SmartToolId =
  | 'auto-trendlines'
  | 'sr-zones'
  | 'supply-demand'
  | 'order-blocks'
  | 'fvg'
  | 'structure'
  | 'equal-highs-lows'
  | 'liquidity-sweeps'
  | 'session-boxes'
  | 'harmonic-detect';

export const SMART_TOOLS: ReadonlyArray<{ id: SmartToolId; label: string; icon: string; run: (s: SmartInput) => Drawing[] }> = [
  { id: 'auto-trendlines', label: 'Auto trendlines', icon: 'M3 18L21 8M3 12l18-8', run: autoTrendlines },
  { id: 'sr-zones', label: 'Auto support and resistance zones', icon: 'M3 6h18v3H3zM3 15h18v3H3z', run: (s) => supportResistanceZones(s) },
  { id: 'supply-demand', label: 'Supply and demand zones', icon: 'M4 5h10v4H4zM10 15h10v4H10zM8 9v6M16 9v6', run: (s) => supplyDemandZones(s) },
  { id: 'order-blocks', label: 'Order blocks', icon: 'M6 7h6v10H6zM15 4v16', run: (s) => orderBlocks(s) },
  { id: 'fvg', label: 'Fair value gaps', icon: 'M5 4v7M12 13v7M19 4v9M5 11h14M5 13h14', run: (s) => fvgZones(s) },
  { id: 'structure', label: 'Break of structure / change of character', icon: 'M3 16l4-6 3 3 4-7 3 4 4-4M10 6h11', run: structureMarkers },
  { id: 'equal-highs-lows', label: 'Equal highs and lows', icon: 'M4 7h16M4 17h16M7 7l3 5M17 7l-3 5', run: equalHighsLows },
  { id: 'liquidity-sweeps', label: 'Liquidity sweeps', icon: 'M3 9h14M17 5v8l-3-3M4 16c3 0 4-3 7-3', run: liquiditySweeps },
  { id: 'session-boxes', label: 'Session boxes (Asia, London, New York)', icon: 'M3 6h6v12H3zM9 8h6v8H9zM15 5h6v14h-6z', run: (s) => sessionBoxes(s) },
  { id: 'harmonic-detect', label: 'Harmonic pattern auto-detect', icon: 'M3 17l4-11 4 8 4-9 6 13', run: (s) => harmonicPatterns(s) },
];

/** Hook for "describe to draw": a provider turns a sentence into drawings (previewed, applied on confirm). */
export interface DrawingAssistant {
  describeToDraw(sentence: string, context: SmartInput): Promise<Drawing[]>;
}
