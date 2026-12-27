import type { BarStore } from '@nova-charts/core';
import { dist, lerp } from '../geometry';
import type { Anchor, Drawing, P, Shape, ToolContext, ToolDefinition } from '../types';
import { alpha, label, measure, pill, priceText, seg } from './common';

// ---- volume profile ----------------------------------------------------------------

export interface VolumeProfile {
  /** Bin lower edges. */
  low: number;
  step: number;
  up: Float64Array;
  down: Float64Array;
  poc: number;
  /** Value area (inclusive bin indices). */
  vaLow: number;
  vaHigh: number;
}

/**
 * Volume by price over bars [i0, i1]: each bar's volume is spread uniformly over
 * the bins its high-low range covers, split by bar direction. Value area grows
 * from the POC toward the larger neighbour until it holds `valueArea` of volume.
 */
export function volumeProfile(st: BarStore, i0: number, i1: number, rows: number, valueArea = 0.7): VolumeProfile | null {
  if (i1 < i0 || rows < 1) return null;
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = i0; i <= i1; i++) {
    lo = Math.min(lo, st.low[i]!);
    hi = Math.max(hi, st.high[i]!);
  }
  if (!(hi > lo)) hi = lo + 1e-9;
  const step = (hi - lo) / rows;
  const up = new Float64Array(rows);
  const down = new Float64Array(rows);
  for (let i = i0; i <= i1; i++) {
    const v = st.volume[i]!;
    if (!(v > 0)) continue;
    const b0 = Math.min(rows - 1, Math.floor((st.low[i]! - lo) / step));
    const b1 = Math.min(rows - 1, Math.floor((st.high[i]! - lo) / step));
    const share = v / (b1 - b0 + 1);
    const arr = st.close[i]! >= st.open[i]! ? up : down;
    for (let b = b0; b <= b1; b++) arr[b]! += share;
  }
  let poc = 0;
  let total = 0;
  for (let b = 0; b < rows; b++) {
    const t = up[b]! + down[b]!;
    total += t;
    if (t > up[poc]! + down[poc]!) poc = b;
  }
  let vaLow = poc;
  let vaHigh = poc;
  let acc = up[poc]! + down[poc]!;
  while (acc < total * valueArea && (vaLow > 0 || vaHigh < rows - 1)) {
    const below = vaLow > 0 ? up[vaLow - 1]! + down[vaLow - 1]! : -1;
    const above = vaHigh < rows - 1 ? up[vaHigh + 1]! + down[vaHigh + 1]! : -1;
    if (above >= below) acc += up[++vaHigh]! + down[vaHigh]!;
    else acc += up[--vaLow]! + down[vaLow]!;
  }
  return { low: lo, step, up, down, poc, vaLow, vaHigh };
}

function profileShapes(c: ToolContext, i0: number, i1: number, xLeft: number, xRight: number): Shape[] {
  const st = c.data.store;
  if (!st || i1 < i0) return [];
  const rows = Number(c.d.params['rows'] ?? 24);
  const vp = volumeProfile(st, i0, i1, rows);
  if (!vp) return [];
  const th = c.theme;
  const maxV = Math.max(...Array.from(vp.up, (u, b) => u + vp.down[b]!));
  const width = Math.max(40, Math.min(220, (xRight - xLeft) * 0.35));
  const out: Shape[] = [];
  for (let b = 0; b < rows; b++) {
    const yTop = c.toScreen({ time: 0, price: vp.low + (b + 1) * vp.step }).y;
    const yBot = c.toScreen({ time: 0, price: vp.low + b * vp.step }).y;
    const h = Math.max(1, Math.abs(yBot - yTop) - 1);
    const inVa = b >= vp.vaLow && b <= vp.vaHigh;
    const wu = maxV > 0 ? (vp.up[b]! / maxV) * width : 0;
    const wd = maxV > 0 ? (vp.down[b]! / maxV) * width : 0;
    out.push({ k: 'rect', x: xLeft, y: Math.min(yTop, yBot), w: wu, h, fill: alpha(th.up, inVa ? 0.45 : 0.22), stroke: false, noHit: true });
    out.push({ k: 'rect', x: xLeft + wu, y: Math.min(yTop, yBot), w: wd, h, fill: alpha(th.down, inVa ? 0.45 : 0.22), stroke: false, noHit: true });
  }
  const pocY = c.toScreen({ time: 0, price: vp.low + (vp.poc + 0.5) * vp.step }).y;
  out.push(seg({ x: xLeft, y: pocY }, { x: xRight, y: pocY }, { color: '#F2A541', width: 1.5, noHit: true }));
  out.push(label(xRight + 4, pocY, 'POC', { size: 11, color: '#F2A541', noHit: true }));
  const vah = c.toScreen({ time: 0, price: vp.low + (vp.vaHigh + 1) * vp.step }).y;
  const val = c.toScreen({ time: 0, price: vp.low + vp.vaLow * vp.step }).y;
  out.push(seg({ x: xLeft, y: vah }, { x: xRight, y: vah }, { dash: 'dashed', width: 1, noHit: true }), seg({ x: xLeft, y: val }, { x: xRight, y: val }, { dash: 'dashed', width: 1, noHit: true }));
  out.push({ k: 'rect', x: xLeft, y: Math.min(vah, val), w: xRight - xLeft, h: Math.abs(val - vah), fill: null, stroke: true, width: 1, dash: 'dotted' });
  return out;
}

// ---- anchored VWAP ------------------------------------------------------------------

export function anchoredVwap(st: BarStore, from: number): { vwap: Float64Array; sd: Float64Array } {
  const n = Math.max(0, st.length - from);
  const vwap = new Float64Array(n);
  const sd = new Float64Array(n);
  let pv = 0;
  let vol = 0;
  let pv2 = 0;
  for (let k = 0; k < n; k++) {
    const i = from + k;
    const tp = (st.high[i]! + st.low[i]! + st.close[i]!) / 3;
    const v = Number.isFinite(st.volume[i]!) && st.volume[i]! > 0 ? st.volume[i]! : 1;
    pv += tp * v;
    pv2 += tp * tp * v;
    vol += v;
    const m = pv / vol;
    vwap[k] = m;
    sd[k] = Math.sqrt(Math.max(0, pv2 / vol - m * m));
  }
  return { vwap, sd };
}

type Vwap = ReturnType<typeof anchoredVwap>;
const vwapCache = new WeakMap<BarStore, { version: number; byAnchor: Map<number, Vwap> }>();

/** `anchoredVwap`, kept until the bars change: panning and hovering redraw the same values. */
function cachedVwap(st: BarStore, from: number): Vwap {
  let c = vwapCache.get(st);
  if (!c || c.version !== st.version) vwapCache.set(st, (c = { version: st.version, byAnchor: new Map() }));
  let v = c.byAnchor.get(from);
  if (!v) {
    // Dragging the anchor visits many bars: keep a handful.
    if (c.byAnchor.size >= 16) c.byAnchor.clear();
    c.byAnchor.set(from, (v = anchoredVwap(st, from)));
  }
  return v;
}

/** Bar indices to draw a line through: those in view plus one each side, at most about two per pixel. */
function drawnIndices(c: ToolContext, from: number, last: number): number[] {
  const i0 = Math.max(from, c.data.indexAtOrBefore(c.toAnchor({ x: c.pane.x, y: 0 }).time) - 1);
  const i1 = Math.min(last, c.data.indexAtOrAfter(c.toAnchor({ x: c.pane.x + c.pane.w, y: 0 }).time) + 1);
  // Steps sit on multiples of the stride, so panning does not change which bars are used.
  const stride = Math.max(1, Math.floor((i1 - i0) / Math.max(1, c.pane.w * 2)));
  const out: number[] = [];
  for (let i = i0; i <= i1; i = Math.min(i1, (Math.floor(i / stride) + 1) * stride)) {
    out.push(i);
    if (i === i1) break;
  }
  return out;
}

// ---- positions ------------------------------------------------------------------------

function avgRange(c: ToolContext, at: number): number {
  const st = c.data.store;
  if (!st || st.length === 0) return Math.abs(at) * 0.01;
  const end = Math.min(st.length - 1, c.data.indexAtOrBefore(Date.now()));
  let s = 0;
  let n = 0;
  for (let i = Math.max(0, end - 50); i <= end; i++) {
    s += st.high[i]! - st.low[i]!;
    n++;
  }
  return n ? s / n : Math.abs(at) * 0.01;
}

/** Result of replaying the bars inside a long/short position. */
export interface TradeOutcome {
  /** waiting: entry not reached yet; open: filled, neither level hit; target / stop: closed there. */
  status: 'waiting' | 'open' | 'target' | 'stop';
  /** Bar index where the entry filled (-1 while waiting). */
  entryIndex: number;
  /** Bar index of the exit (closed) or the last bar inside the position (open); -1 while waiting. */
  exitIndex: number;
  /** Exit price (target / stop) or the last close inside the position (open). */
  exitPrice: number;
}

/**
 * Replays bars [i0, i1] for a position: the entry fills on the first bar whose range
 * touches it, then the first bar to reach the target or the stop closes the trade.
 * A bar that reaches both counts as a stop (the conservative reading).
 */
export function simulatePosition(st: Pick<BarStore, 'high' | 'low' | 'close'>, i0: number, i1: number, side: 'long' | 'short', entry: number, target: number, stop: number): TradeOutcome {
  const waiting: TradeOutcome = { status: 'waiting', entryIndex: -1, exitIndex: -1, exitPrice: entry };
  let fill = -1;
  for (let i = Math.max(0, i0); i <= i1; i++) {
    if (st.low[i]! <= entry && st.high[i]! >= entry) {
      fill = i;
      break;
    }
  }
  if (fill < 0) return waiting;
  for (let i = fill; i <= i1; i++) {
    const hi = st.high[i]!;
    const lo = st.low[i]!;
    const hitStop = side === 'long' ? lo <= stop : hi >= stop;
    const hitTarget = side === 'long' ? hi >= target : lo <= target;
    if (hitStop) return { status: 'stop', entryIndex: fill, exitIndex: i, exitPrice: stop };
    if (hitTarget) return { status: 'target', entryIndex: fill, exitIndex: i, exitPrice: target };
  }
  return { status: 'open', entryIndex: fill, exitIndex: i1, exitPrice: st.close[i1]! };
}

/** Quantity from the inputs: explicit quantity, or account × risk % ÷ distance to the stop. */
export function positionQuantity(params: Drawing['params'], entry: number, stop: number): number {
  const risk = Math.abs(entry - stop);
  const acct = Number(params['account'] ?? 0);
  const riskPct = Number(params['riskPercent'] ?? 1);
  return Number(params['quantity']) || (risk > 0 ? Math.floor(((acct * riskPct) / 100 / risk) * 1000) / 1000 : 0);
}

/** Long <-> short: mirror the target and the stop around the entry. */
export function reversePosition(d: Drawing): Drawing {
  if (d.type !== 'long-position' && d.type !== 'short-position') return d;
  const [e, t, s] = d.points;
  const points = e && t && s ? [e, { ...t, price: 2 * e.price - t.price }, { ...s, price: 2 * e.price - s.price }] : d.points;
  return { ...d, type: d.type === 'long-position' ? 'short-position' : 'long-position', points };
}

const fmtMoney = (v: number): string => `${v >= 0 ? '' : '\u2212'}${Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function position(side: 'long' | 'short'): ToolDefinition {
  const sign = side === 'long' ? 1 : -1;
  return {
    type: `${side}-position`,
    label: side === 'long' ? 'Long position' : 'Short position',
    category: 'forecast',
    group: 'Forecasting',
    icon: side === 'long' ? 'M4 5h16v14H4zM4 12.5h16M12 10.2V6.8M10 8.6 12 6.8l2 1.8||M4 5h16v7.5H4z' : 'M4 5h16v14H4zM4 11.5h16M12 13.8v3.4M10 15.4l2 1.8 2-1.8||M4 11.5h16V19H4z',
    points: 1,
    pointLabels: ['Entry', 'Target', 'Stop'],
    params: { account: 10000, riskPercent: 1, quantity: 0, fees: 0 },
    paramSpecs: [
      { key: 'account', label: 'Account size', kind: 'number', min: 0 },
      { key: 'riskPercent', label: 'Risk %', kind: 'number', min: 0, max: 100, step: 0.1 },
      { key: 'quantity', label: 'Quantity (0 = from risk)', kind: 'number', min: 0 },
      { key: 'fees', label: 'Fees per trade', kind: 'number', min: 0 },
    ],
    init: (d, c) => {
      const e = d.points[0]!;
      const r = avgRange(c, e.price);
      const ts = c.chart.timeScale();
      const end = ts.logicalToTime(ts.timeToLogical(e.time) + 25);
      d.points = [e, { time: end, price: e.price + sign * 3 * r }, { time: end, price: e.price - sign * 1.5 * r }];
    },
    constrain: (pts, i) => {
      if (pts.length < 3) return;
      if (i === 1) pts[2] = { ...pts[2]!, time: pts[1]!.time };
      if (i === 2) pts[1] = { ...pts[1]!, time: pts[2]!.time };
    },
    // Target and stop on the left edge (drag up/down), width on the right edge (drag left/right), entry at the left middle.
    handles: (d, toScreen) => {
      if (d.points.length < 3) return [{ p: toScreen(d.points[0]!), cursor: 'move', drag: (o, to) => [to, ...o.slice(1)] }];
      const [e, t, s] = d.points as [Anchor, Anchor, Anchor];
      const pe = toScreen(e);
      const pt = toScreen(t);
      const ps = toScreen(s);
      // Keep the target on its side of the entry and the stop on the other.
      const clampT = (price: number, o: Anchor[]): number => (sign > 0 ? Math.max(price, o[0]!.price) : Math.min(price, o[0]!.price));
      const clampS = (price: number, o: Anchor[]): number => (sign > 0 ? Math.min(price, o[0]!.price) : Math.max(price, o[0]!.price));
      return [
        { p: { x: pe.x, y: pt.y }, cursor: 'ns-resize', drag: (o, to) => [o[0]!, { ...o[1]!, price: clampT(to.price, o) }, o[2]!] },
        { p: { x: pe.x, y: ps.y }, cursor: 'ns-resize', drag: (o, to) => [o[0]!, o[1]!, { ...o[2]!, price: clampS(to.price, o) }] },
        {
          p: { x: pt.x, y: pe.y },
          cursor: 'ew-resize',
          drag: (o, to) => {
            const time = Math.max(to.time, o[0]!.time + 1);
            return [o[0]!, { ...o[1]!, time }, { ...o[2]!, time }];
          },
        },
        {
          p: pe,
          cursor: 'move',
          // Entry price and start time; target and stop stay where they are (drag the body to move everything).
          drag: (o, to) => [{ time: Math.min(to.time, o[1]!.time - 1), price: to.price }, o[1]!, o[2]!],
        },
      ];
    },
    shapes: (c) => {
      if (c.d.points.length < 3) return [{ k: 'rect', x: c.pts[0]!.x - 4, y: c.pts[0]!.y - 4, w: 8, h: 8, fill: c.d.style.color, stroke: false }];
      const [e, t, s] = c.d.points as [Anchor, Anchor, Anchor];
      const pe = c.pts[0]!;
      const x1 = c.pts[1]!.x;
      const yt = c.pts[1]!.y;
      const ys = c.pts[2]!.y;
      const th = c.theme;
      const risk = Math.abs(e.price - s.price);
      const reward = Math.abs(t.price - e.price);
      const fees = Number(c.d.params['fees'] ?? 0);
      const qty = positionQuantity(c.d.params, e.price, s.price);
      const left = Math.min(pe.x, x1);
      const w = Math.abs(x1 - pe.x);
      const out: Shape[] = [
        { k: 'rect', x: left, y: Math.min(pe.y, yt), w, h: Math.abs(yt - pe.y), fill: alpha(th.up, 0.16), stroke: false },
        { k: 'rect', x: left, y: Math.min(pe.y, ys), w, h: Math.abs(ys - pe.y), fill: alpha(th.down, 0.16), stroke: false },
      ];
      // Replay the bars inside the position: where it filled, and where target or stop closed it.
      const st = c.data.store;
      let outcome: TradeOutcome = { status: 'waiting', entryIndex: -1, exitIndex: -1, exitPrice: e.price };
      if (st && st.length > 0) {
        const i0 = c.data.indexAtOrAfter(e.time);
        const i1 = c.data.indexAtOrBefore(t.time);
        if (i0 >= 0 && st.time[i0]! >= e.time && i1 >= i0) outcome = simulatePosition(st, i0, i1, side, e.price, t.price, s.price);
      }
      if (st && outcome.status !== 'waiting') {
        const xa = c.toScreen({ time: st.time[outcome.entryIndex]!, price: e.price }).x;
        const pb = c.toScreen({ time: st.time[outcome.exitIndex]!, price: outcome.exitPrice });
        const win = (outcome.exitPrice - e.price) * sign >= 0;
        // The trade's path: darker shade between entry and exit price, from fill to exit.
        out.push({ k: 'rect', x: Math.min(xa, pb.x), y: Math.min(pe.y, pb.y), w: Math.max(1, Math.abs(pb.x - xa)), h: Math.abs(pb.y - pe.y), fill: alpha(win ? th.up : th.down, 0.36), stroke: false, noHit: true });
        out.push(seg({ x: xa, y: pe.y }, pb, { color: th.text, width: 1, dash: 'dashed', noHit: true }));
      }
      out.push(seg({ x: left, y: pe.y }, { x: left + w, y: pe.y }, { color: th.text, width: 1 }));
      if (c.d.style.showLabels) {
        const cx = left + w / 2;
        // Short labels: price and percent on the edges; side, size and outcome in one pill by the entry.
        const signed = (p: number): string => {
          const v = ((p - e.price) / e.price) * 100 * sign;
          return `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(2)}%`;
        };
        out.push(pill(left, yt + (sign > 0 ? -12 : 12), `Target ${priceText(c, t.price)}  ${signed(t.price)}`, th.up, { align: 'left' }));
        out.push(pill(left, ys + (sign > 0 ? 12 : -12), `Stop ${priceText(c, s.price)}  ${signed(s.price)}`, th.down, { align: 'left' }));
        const rr = (risk > 0 ? reward / risk : 0).toFixed(2);
        let head: string;
        let bg: string;
        if (outcome.status === 'waiting') {
          head = `${sign > 0 ? 'Long' : 'Short'} · ${qty}
R/R ${rr}`;
          bg = th.neutral;
        } else {
          const pnl = (outcome.exitPrice - e.price) * sign * qty - fees;
          head = `${pnl >= 0 ? '+' : ''}${fmtMoney(pnl)}  ${signed(outcome.exitPrice)}
${outcome.status === 'open' ? 'Open' : 'Closed'} · R/R ${rr}`;
          bg = pnl >= 0 ? th.up : th.down;
        }
        // Just beside the entry line, on the profit side, so the line and its handles stay visible.
        out.push(pill(cx, pe.y + (sign > 0 ? -22 : 22), head, bg));
      }
      return out;
    },
  };
}

// ---- deterministic ghost candles ----------------------------------------------------------------

function ghostCandles(c: ToolContext, path: P[], barsPerSegment: number[], seed: number): Shape[] {
  const out: Shape[] = [];
  const th = c.theme;
  const sp = Math.max(1, c.chart.timeScale().barSpacing);
  const w = Math.max(1, sp * 0.6);
  let s = seed;
  const rnd = (): number => ((s = (s * 16807) % 2147483647) / 2147483647);
  let prevY = path[0]?.y ?? 0;
  for (let k = 0; k < path.length - 1; k++) {
    const a = path[k]!;
    const b = path[k + 1]!;
    const n = Math.max(1, barsPerSegment[k] ?? 1);
    for (let j = 1; j <= n; j++) {
      const p = lerp(a, b, j / n);
      const o = prevY;
      const cl = p.y + (rnd() - 0.5) * 4;
      const top = Math.min(o, cl) - rnd() * 6;
      const bot = Math.max(o, cl) + rnd() * 6;
      const up = cl <= o;
      const col = alpha(up ? th.up : th.down, 0.55);
      out.push(seg({ x: p.x, y: top }, { x: p.x, y: bot }, { color: col, width: 1, noHit: true }));
      out.push({ k: 'rect', x: p.x - w / 2, y: Math.min(o, cl), w, h: Math.max(1, Math.abs(cl - o)), fill: col, stroke: false, noHit: true });
      prevY = cl;
    }
  }
  return out;
}

export const FORECAST_TOOLS: ToolDefinition[] = [
  position('long'),
  position('short'),
  {
    type: 'position-forecast',
    label: 'Position forecast',
    category: 'forecast',
    group: 'Forecasting',
    icon: 'M5 17.5 10.5 12l3 3L19 9.5M15 9.5h4v4|M3.3 17.5a1.7 1.7 0 1 0 3.4 0a1.7 1.7 0 1 0 -3.4 0',
    points: 2,
    shapes: (c) => {
      const [a, b] = [c.pts[0]!, c.pts[1]!];
      const up = c.d.points[1]!.price >= c.d.points[0]!.price;
      return [
        seg(a, b, { arrowB: true }),
        { k: 'circle', c: b, r: 5, fill: up ? c.theme.up : c.theme.down },
        pill(b.x, b.y + (up ? -22 : 22), measure(c, c.d.points[0]!, c.d.points[1]!).replace('\n', ' · '), up ? c.theme.up : c.theme.down),
      ];
    },
  },
  {
    type: 'bar-pattern',
    label: 'Bar pattern',
    category: 'forecast',
    group: 'Forecasting',
    icon: 'M6 4v16M12 6v12M18 5v14M10.8 9h2.4v6h-2.4z|M4.8 7.5h2.4v8H4.8zM16.8 8h2.4v7h-2.4z',
    points: 3,
    shapes: (c) => {
      const st = c.data.store;
      const [a, b, target] = c.d.points as [Anchor, Anchor, Anchor];
      const out: Shape[] = [{ k: 'rect', x: Math.min(c.pts[0]!.x, c.pts[1]!.x), y: c.pane.y, w: Math.abs(c.pts[1]!.x - c.pts[0]!.x), h: c.pane.h, fill: 'rgba(91,140,255,0.06)', stroke: true, dash: 'dotted', width: 1 }];
      if (!st || !target) return out;
      const i0 = c.data.indexAtOrAfter(Math.min(a.time, b.time));
      const i1 = c.data.indexAtOrBefore(Math.max(a.time, b.time));
      if (i1 < i0) return out;
      const ts = c.chart.timeScale();
      const base = ts.timeToLogical(target.time);
      const shift = target.price - st.open[i0]!;
      const th = c.theme;
      const w = Math.max(1, ts.barSpacing * 0.6);
      for (let i = i0; i <= Math.min(i1, i0 + 2000); i++) {
        const x = c.toScreen({ time: ts.logicalToTime(base + (i - i0)), price: 0 }).x;
        const y = (p: number): number => c.toScreen({ time: 0, price: p + shift }).y;
        const up = st.close[i]! >= st.open[i]!;
        const col = alpha(up ? th.up : th.down, 0.5);
        out.push(seg({ x, y: y(st.high[i]!) }, { x, y: y(st.low[i]!) }, { color: col, width: 1, noHit: true }));
        out.push({ k: 'rect', x: x - w / 2, y: Math.min(y(st.open[i]!), y(st.close[i]!)), w, h: Math.max(1, Math.abs(y(st.close[i]!) - y(st.open[i]!))), fill: col, stroke: false, noHit: true });
      }
      out.push({ k: 'circle', c: c.pts[2]!, r: 4, fill: c.d.style.color });
      return out;
    },
  },
  {
    type: 'ghost-feed',
    label: 'Ghost feed',
    category: 'forecast',
    group: 'Forecasting',
    icon: 'M5 4v16M11 6v12M17 5v13M15.8 8h2.4v7h-2.4zM9.8 9h2.4v5H9.8z|M3.8 7h2.4v9H3.8z|M9.8 9h2.4v5H9.8zM15.8 8h2.4v7h-2.4z',
    points: 'multi',
    shapes: (c) => {
      const ts = c.chart.timeScale();
      const bars = c.d.points.slice(1).map((p, k) => Math.round(Math.abs(ts.timeToLogical(p.time) - ts.timeToLogical(c.d.points[k]!.time))));
      return [{ k: 'poly', pts: c.pts, dash: 'dotted', width: 1 }, ...ghostCandles(c, c.pts, bars, (c.d.createdAt % 100000) + 7)];
    },
  },
  {
    type: 'projection',
    label: 'Projection',
    category: 'forecast',
    group: 'Forecasting',
    icon: 'M5 18 11 7l8 6M11 7a7 7 0 0 1 6.6 8.8|M3.3 18a1.7 1.7 0 1 0 3.4 0a1.7 1.7 0 1 0 -3.4 0M9.3 7a1.7 1.7 0 1 0 3.4 0a1.7 1.7 0 1 0 -3.4 0M17.3 13a1.7 1.7 0 1 0 3.4 0a1.7 1.7 0 1 0 -3.4 0',
    points: 3,
    shapes: (c) => {
      const [a, b, p] = c.d.points as [Anchor, Anchor, Anchor];
      const ts = c.chart.timeScale();
      const proj: Anchor = { time: ts.logicalToTime(ts.timeToLogical(p.time) + (ts.timeToLogical(b.time) - ts.timeToLogical(a.time))), price: p.price + (b.price - a.price) };
      const q = c.toScreen(proj);
      return [{ k: 'poly', pts: [c.pts[0]!, c.pts[1]!, c.pts[2]!] }, seg(c.pts[2]!, q, { dash: 'dashed', arrowB: true }), pill(q.x, q.y - 14, `${priceText(c, proj.price)} (${(((proj.price - p.price) / p.price) * 100).toFixed(2)}%)`, c.d.style.color)];
    },
  },
  {
    type: 'sector',
    label: 'Sector',
    category: 'forecast',
    group: 'Forecasting',
    icon: 'M5 18 19 7M5 18h14M15 8.5a12 12 0 0 1 1.6 9.5|M3.3 18a1.7 1.7 0 1 0 3.4 0a1.7 1.7 0 1 0 -3.4 0|M5 18 19 7a14 14 0 0 1 0 11z',
    points: 3,
    defaults: { fill: 'rgba(91,140,255,0.12)' },
    shapes: (c) => {
      const [o, a, b] = [c.pts[0]!, c.pts[1]!, c.pts[2]!];
      const r = dist(o, a);
      const a0 = Math.atan2(a.y - o.y, a.x - o.x);
      const a1 = Math.atan2(b.y - o.y, b.x - o.x);
      const pts: P[] = [o];
      let d = a1 - a0;
      if (d > Math.PI) d -= Math.PI * 2;
      if (d < -Math.PI) d += Math.PI * 2;
      for (let k = 0; k <= 32; k++) pts.push({ x: o.x + Math.cos(a0 + (d * k) / 32) * r, y: o.y + Math.sin(a0 + (d * k) / 32) * r });
      return [{ k: 'poly', pts, closed: true, fill: c.d.style.fill }, label(o.x, o.y - 10, `${Math.abs((d * 180) / Math.PI).toFixed(1)}°`, { align: 'center', size: 12, noHit: true })];
    },
  },
  {
    type: 'anchored-vwap',
    label: 'Anchored VWAP',
    category: 'forecast',
    group: 'Volume-based',
    icon: 'M5 18c3-1 4.5-7 8-8s4.5-1 6-4|M3.3 18a1.7 1.7 0 1 0 3.4 0a1.7 1.7 0 1 0 -3.4 0',
    points: 1,
    params: { bands: 1 },
    paramSpecs: [{ key: 'bands', label: 'Standard deviation bands', kind: 'number', min: 0, max: 3, step: 0.5 }],
    defaults: { color: '#F2A541' },
    shapes: (c) => {
      const st = c.data.store;
      if (!st || st.length === 0) return [];
      const from = c.data.indexAtOrAfter(c.d.points[0]!.time);
      const { vwap, sd } = cachedVwap(st, from);
      const at = drawnIndices(c, from, st.length - 1);
      const k = Number(c.d.params['bands'] ?? 0);
      const line = (off: number): P[] => at.map((i) => c.toScreen({ time: st.time[i]!, price: vwap[i - from]! + off * sd[i - from]! }));
      const out: Shape[] = [];
      const main = line(0);
      out.push({ k: 'path', cmds: main.map((p, i) => (i === 0 ? ['M', p.x, p.y] : ['L', p.x, p.y])), hit: main });
      if (k > 0) {
        for (const s of [k, -k]) {
          const pts = line(s);
          out.push({ k: 'path', cmds: pts.map((p, i) => (i === 0 ? ['M', p.x, p.y] : ['L', p.x, p.y])), hit: pts, dash: 'dashed', width: 1, noHit: true });
        }
      }
      out.push({ k: 'circle', c: c.pts[0]!, r: 3.5, fill: c.d.style.color });
      return out;
    },
  },
  {
    type: 'fixed-range-volume-profile',
    label: 'Fixed range volume profile',
    category: 'forecast',
    group: 'Volume-based',
    icon: 'M4 3.5v17M20 3.5v17||M4 5h10v2.6H4zM4 9.2h14v2.6H4zM4 13.4h8v2.6H4zM4 17.6h11v2.2H4z',
    points: 2,
    params: { rows: 24 },
    paramSpecs: [{ key: 'rows', label: 'Rows', kind: 'number', min: 4, max: 200 }],
    shapes: (c) => {
      const [a, b] = c.d.points as [Anchor, Anchor];
      const i0 = c.data.indexAtOrAfter(Math.min(a.time, b.time));
      const i1 = c.data.indexAtOrBefore(Math.max(a.time, b.time));
      const xl = Math.min(c.pts[0]!.x, c.pts[1]!.x);
      const xr = Math.max(c.pts[0]!.x, c.pts[1]!.x);
      return [
        seg({ x: xl, y: c.pane.y }, { x: xl, y: c.pane.y + c.pane.h }, { dash: 'dotted', width: 1 }),
        seg({ x: xr, y: c.pane.y }, { x: xr, y: c.pane.y + c.pane.h }, { dash: 'dotted', width: 1 }),
        ...profileShapes(c, i0, i1, xl, xr),
      ];
    },
  },
  {
    type: 'anchored-volume-profile',
    label: 'Anchored volume profile',
    category: 'forecast',
    group: 'Volume-based',
    icon: 'M6 3.5v17|M4.4 20.5a1.6 1.6 0 1 0 3.2 0a1.6 1.6 0 1 0 -3.2 0|M6 5h10v2.6H6zM6 9.2h13v2.6H6zM6 13.4h7v2.6H6zM6 17.6h9v1.6H6z',
    points: 1,
    params: { rows: 24 },
    paramSpecs: [{ key: 'rows', label: 'Rows', kind: 'number', min: 4, max: 200 }],
    shapes: (c) => {
      const st = c.data.store;
      if (!st || st.length === 0) return [];
      const i0 = c.data.indexAtOrAfter(c.d.points[0]!.time);
      const xl = c.pts[0]!.x;
      const xr = c.toScreen({ time: st.time[st.length - 1]!, price: 0 }).x;
      return [seg({ x: xl, y: c.pane.y }, { x: xl, y: c.pane.y + c.pane.h }, { dash: 'dotted', width: 1 }), ...profileShapes(c, i0, st.length - 1, xl, Math.max(xr, xl + 40))];
    },
  },
];

// ---- measurers ------------------------------------------------------------------------

function measurer(kind: 'price' | 'date' | 'both'): (c: ToolContext) => Shape[] {
  return (c) => {
    const [a, b] = [c.pts[0]!, c.pts[1]!];
    const [A, B] = c.d.points as [Anchor, Anchor];
    const up = B.price >= A.price;
    const col = up ? c.theme.up : c.theme.down;
    const fill = alpha(col, 0.14);
    const out: Shape[] = [];
    const st = c.data.store;
    const ts = c.chart.timeScale();
    const bars = Math.round(ts.timeToLogical(B.time) - ts.timeToLogical(A.time));
    let vol = 0;
    if (st && kind !== 'price') {
      const i0 = c.data.indexAtOrAfter(Math.min(A.time, B.time));
      const i1 = c.data.indexAtOrBefore(Math.max(A.time, B.time));
      for (let i = i0; i <= i1; i++) if (Number.isFinite(st.volume[i]!)) vol += st.volume[i]!;
    }
    const dp = B.price - A.price;
    const tick = Math.pow(10, -c.data.precision);
    const priceLine = `${dp >= 0 ? '+' : ''}${priceText(c, dp)} (${((dp / A.price) * 100).toFixed(2)}%) · ${Math.round(dp / tick)} ticks`;
    const span = measure(c, A, B).split('\n')[1] ?? '';
    const volText = vol > 0 ? ` · vol ${vol >= 1e6 ? `${(vol / 1e6).toFixed(2)}M` : vol >= 1e3 ? `${(vol / 1e3).toFixed(1)}K` : vol.toFixed(0)}` : '';
    if (kind === 'price') {
      out.push({ k: 'rect', x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.max(2, Math.abs(b.x - a.x)), h: Math.abs(b.y - a.y), fill, stroke: false });
      out.push(seg({ x: (a.x + b.x) / 2, y: a.y }, { x: (a.x + b.x) / 2, y: b.y }, { arrowB: true, color: col }));
      out.push(pill((a.x + b.x) / 2, b.y + (up ? -14 : 14), priceLine, col));
    } else if (kind === 'date') {
      out.push({ k: 'rect', x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), h: Math.max(2, Math.abs(b.y - a.y)), fill: alpha('#5B8CFF', 0.14), stroke: false });
      out.push(seg({ x: a.x, y: (a.y + b.y) / 2 }, { x: b.x, y: (a.y + b.y) / 2 }, { arrowB: true, color: '#5B8CFF' }));
      out.push(pill((a.x + b.x) / 2, Math.max(a.y, b.y) + 14, `${bars} bars, ${span.replace(/^\d+ bars, /, '')}${volText}`, '#5B8CFF'));
    } else {
      out.push({ k: 'rect', x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y), fill, stroke: false });
      out.push(seg({ x: (a.x + b.x) / 2, y: a.y }, { x: (a.x + b.x) / 2, y: b.y }, { arrowB: true, color: col, noHit: true }));
      out.push(seg({ x: a.x, y: (a.y + b.y) / 2 }, { x: b.x, y: (a.y + b.y) / 2 }, { arrowB: true, color: col, noHit: true }));
      out.push(pill((a.x + b.x) / 2, b.y + (up ? -22 : 22), `${priceLine}\n${bars} bars, ${span.replace(/^\d+ bars, /, '')}${volText}`, col));
    }
    return out;
  };
}

export const MEASURE_TOOLS: ToolDefinition[] = [
  { type: 'price-range', label: 'Price range', category: 'forecast', group: 'Measurers', icon: 'M12 3v18M8.5 6.5L12 3l3.5 3.5M8.5 17.5L12 21l3.5-3.5M5 3h14M5 21h14', points: 2, shapes: measurer('price') },
  { type: 'date-range', label: 'Date range', category: 'forecast', group: 'Measurers', icon: 'M3 12h18M6.5 8.5L3 12l3.5 3.5M17.5 8.5L21 12l-3.5 3.5M3 5v14M21 5v14', points: 2, shapes: measurer('date') },
  { type: 'date-price-range', label: 'Date and price range', category: 'forecast', group: 'Measurers', icon: 'M4 4h16v16H4zM12 7v10M9.5 9.5L12 7l2.5 2.5M7 12h10M14.5 9.5L17 12l-2.5 2.5', points: 2, shapes: measurer('both') },
];
