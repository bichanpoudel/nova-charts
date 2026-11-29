import { dist, lerp } from '../geometry';
import type { P, Shape, ToolContext, ToolDefinition } from '../types';
import { alpha, FIB_CIRCLES, FIB_EXTENSION, FIB_RETRACEMENT, FIB_TIME, GANN_BOX, label, levelPrice, levels, priceText, seg, visibleLevels } from './common';

/** Horizontal level lines between two x positions with labels and alternating fills. */
function priceLevels(c: ToolContext, x0: number, x1: number, priceOf: (v: number) => number): Shape[] {
  const out: Shape[] = [];
  const lv = visibleLevels(c).sort((a, b) => a.value - b.value);
  const left = Math.min(x0, x1);
  const right = Math.max(x0, x1);
  const ys = lv.map((l) => c.toScreen({ time: c.d.points[0]!.time, price: priceOf(l.value) }).y);
  if (c.d.style.fill !== null) {
    for (let i = 0; i < lv.length - 1; i++) {
      out.push({ k: 'rect', x: left, y: Math.min(ys[i]!, ys[i + 1]!), w: right - left, h: Math.abs(ys[i + 1]! - ys[i]!), fill: alpha(lv[i]!.color, 0.08), stroke: false, noHit: true });
    }
  }
  lv.forEach((l, i) => {
    const y = ys[i]!;
    out.push(seg({ x: left, y }, { x: right, y }, { color: l.color, extendA: c.d.style.extendLeft, extendB: c.d.style.extendRight }));
    if (c.d.style.showLabels) out.push(label(left - 4, y, `${l.value} (${priceText(c, priceOf(l.value))})`, { align: 'right', size: 12, color: l.color, noHit: true }));
  });
  return out;
}

/** Vertical lines at logical-time multiples. */
function timeLevels(c: ToolContext, baseTime: number, spanBars: number): Shape[] {
  const ts = c.chart.timeScale();
  const base = ts.timeToLogical(baseTime);
  const out: Shape[] = [];
  for (const l of visibleLevels(c)) {
    const x = c.toScreen({ time: ts.logicalToTime(base + spanBars * l.value), price: 0 }).x;
    out.push(seg({ x, y: c.pane.y }, { x, y: c.pane.y + c.pane.h }, { color: l.color }));
    if (c.d.style.showLabels) out.push(label(x + 3, c.pane.y + c.pane.h - 10, String(l.value), { size: 11, color: l.color, noHit: true }));
  }
  return out;
}

function bars(c: ToolContext, i: number, j: number): number {
  const ts = c.chart.timeScale();
  return ts.timeToLogical(c.d.points[j]!.time) - ts.timeToLogical(c.d.points[i]!.time);
}

/** Fan of rays from `o` through points on segment a→b at the given fractions. */
function fan(o: P, a: P, b: P, c: ToolContext): Shape[] {
  return visibleLevels(c).map((l) => seg(o, lerp(a, b, l.value), { extendB: true, color: l.color }));
}

const SPEED_LEVELS = levels([0, 0.25, 0.382, 0.5, 0.618, 0.75, 1]);
const GANN_FAN = levels([1 / 8, 1 / 4, 1 / 3, 1 / 2, 1, 2, 3, 4, 8]);

export const FIB_TOOLS: ToolDefinition[] = [
  {
    type: 'fib-retracement',
    label: 'Fib retracement',
    category: 'fib',
    group: 'Fibonacci',
    icon: 'M3 4.5h18M3 9.5h18M3 14.5h18M3 19.5h18M7.9 19.5a1.9 1.9 0 1 0-3.8 0a1.9 1.9 0 1 0 3.8 0M19.9 4.5a1.9 1.9 0 1 0-3.8 0a1.9 1.9 0 1 0 3.8 0',
    shortcut: 'Alt+F',
    points: 2,
    defaults: { levels: FIB_RETRACEMENT, fill: '' },
    shapes: (c) => {
      const [a, b] = c.d.points as [typeof c.d.points[0], typeof c.d.points[0]];
      return [seg(c.pts[0]!, c.pts[1]!, { dash: 'dashed', noHit: false, width: 1 }), ...priceLevels(c, c.pts[0]!.x, c.pts[1]!.x, (v) => levelPrice(a!, b!, v))];
    },
  },
  {
    type: 'fib-extension',
    label: 'Trend-based fib extension',
    category: 'fib',
    group: 'Fibonacci',
    icon: 'M5.9 19a1.9 1.9 0 1 0-3.8 0a1.9 1.9 0 1 0 3.8 0M10.9 8a1.9 1.9 0 1 0-3.8 0a1.9 1.9 0 1 0 3.8 0M14.9 15a1.9 1.9 0 1 0-3.8 0a1.9 1.9 0 1 0 3.8 0M4.79 17.27L8.21 9.73M9.94 9.65L12.06 13.35M13 5h8M13 10h8M13 15.5h8M13 20h8',
    points: 3,
    defaults: { levels: FIB_EXTENSION, fill: '' },
    shapes: (c) => {
      const [a, b, p] = c.d.points;
      const move = b!.price - a!.price;
      return [
        { k: 'poly', pts: [c.pts[0]!, c.pts[1]!, c.pts[2]!], dash: 'dashed', width: 1 },
        ...priceLevels(c, c.pts[2]!.x, c.pts[2]!.x + Math.max(60, Math.abs(c.pts[1]!.x - c.pts[0]!.x)), (v) => p!.price + move * v),
      ];
    },
  },
  {
    type: 'fib-channel',
    label: 'Fib channel',
    category: 'fib',
    group: 'Fibonacci',
    icon: 'M5.9 13a1.9 1.9 0 1 0-3.8 0a1.9 1.9 0 1 0 3.8 0M15.9 4a1.9 1.9 0 1 0-3.8 0a1.9 1.9 0 1 0 3.8 0M5.41 11.73L12.59 5.27M6 18l12-10M9 21l12-10',
    points: 3,
    defaults: { levels: levels([0, 0.382, 0.618, 1, 1.618]), fill: '' },
    shapes: (c) => {
      const [a, b, p] = [c.pts[0]!, c.pts[1]!, c.pts[2]!];
      const off = p.y - (a.y + ((b.y - a.y) * (p.x - a.x)) / (b.x - a.x || 1e-9));
      return [
        ...visibleLevels(c).map((l) => seg({ x: a.x, y: a.y + off * l.value }, { x: b.x, y: b.y + off * l.value }, { color: l.color, extendA: c.d.style.extendLeft, extendB: c.d.style.extendRight || true })),
      ];
    },
  },
  {
    type: 'fib-time-zone',
    label: 'Fib time zone',
    category: 'fib',
    group: 'Fibonacci',
    icon: 'M4 4v16M6 4v16M9 4v16M14 4v16M21 4v16M5.9 20a1.9 1.9 0 1 0-3.8 0a1.9 1.9 0 1 0 3.8 0',
    points: 2,
    defaults: { levels: FIB_TIME },
    shapes: (c) => [seg(c.pts[0]!, c.pts[1]!, { dash: 'dotted', width: 1 }), ...timeLevels(c, c.d.points[0]!.time, bars(c, 0, 1))],
  },
  {
    type: 'fib-speed-fan',
    label: 'Fib speed resistance fan',
    category: 'fib',
    group: 'Fibonacci',
    icon: 'M5.9 20a1.9 1.9 0 1 0-3.8 0a1.9 1.9 0 1 0 3.8 0M5.4 18.6L20 4M5.8 19.2L20 12M4.8 18.2L12 4M5.9 20H20M4 18.1V4',
    points: 2,
    defaults: { levels: SPEED_LEVELS },
    shapes: (c) => {
      const [a, b] = [c.pts[0]!, c.pts[1]!];
      // Price fan (fractions of the vertical move) and time fan (fractions of the horizontal move).
      return [
        ...fan(a, { x: b.x, y: a.y }, b, c),
        ...visibleLevels(c).map((l) => seg(a, lerp({ x: a.x, y: b.y }, b, l.value), { extendB: true, color: l.color, dash: 'dotted' })),
        { k: 'rect', x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y), stroke: true, width: 1, dash: 'dotted', noHit: true },
      ];
    },
  },
  {
    type: 'fib-time-extension',
    label: 'Trend-based fib time',
    category: 'fib',
    group: 'Fibonacci',
    icon: 'M3 18l5-12 5 10M15 4v16M18 4v16M21 4v16',
    points: 3,
    defaults: { levels: levels([0, 0.382, 0.5, 0.618, 1, 1.382, 1.618, 2, 2.618]) },
    shapes: (c) => [{ k: 'poly', pts: [c.pts[0]!, c.pts[1]!, c.pts[2]!], dash: 'dashed', width: 1 }, ...timeLevels(c, c.d.points[2]!.time, bars(c, 0, 1))],
  },
  {
    type: 'fib-circles',
    label: 'Fib circles',
    category: 'fib',
    group: 'Fibonacci',
    icon: 'M12 12m-3 0a3 3 0 1 0 6 0a3 3 0 1 0-6 0M12 12m-6 0a6 6 0 1 0 12 0a6 6 0 1 0-12 0M12 12m-9 0a9 9 0 1 0 18 0a9 9 0 1 0-18 0',
    points: 2,
    defaults: { levels: FIB_CIRCLES },
    shapes: (c) => {
      const [a, b] = [c.pts[0]!, c.pts[1]!];
      const r = dist(a, b);
      return [seg(a, b, { dash: 'dotted', width: 1 }), ...visibleLevels(c).map((l): Shape => ({ k: 'circle', c: a, r: r * l.value, color: l.color }))];
    },
  },
  {
    type: 'fib-spiral',
    label: 'Fib spiral',
    category: 'fib',
    group: 'Fibonacci',
    icon: 'M12 12c0-1 1-2 2-1s1 3-1 4-5 0-5-3 3-6 7-5 7 5 4 9',
    points: 2,
    shapes: (c) => {
      const [a, b] = [c.pts[0]!, c.pts[1]!];
      // Golden logarithmic spiral through b around a: r = r0 * phi^(2θ/π).
      const r0 = dist(a, b);
      const th0 = Math.atan2(b.y - a.y, b.x - a.x);
      const k = Math.log(1.618033988749895) / (Math.PI / 2);
      const pts: P[] = [];
      for (let t = -6 * Math.PI; t <= 2.5 * Math.PI; t += 0.08) {
        const r = r0 * Math.exp(k * t);
        if (r > 4000) break;
        pts.push({ x: a.x + r * Math.cos(th0 + t), y: a.y + r * Math.sin(th0 + t) });
      }
      return [seg(a, b, { dash: 'dotted', width: 1 }), { k: 'path', cmds: pts.map((p, i) => (i === 0 ? ['M', p.x, p.y] : ['L', p.x, p.y])), hit: pts }];
    },
  },
  {
    type: 'fib-speed-arcs',
    label: 'Fib speed resistance arcs',
    category: 'fib',
    group: 'Fibonacci',
    icon: 'M4 20a8 8 0 0 1 8-8M4 20a12 12 0 0 1 12-12M4 20a16 16 0 0 1 16-16',
    points: 2,
    defaults: { levels: levels([0.236, 0.382, 0.5, 0.618, 0.786, 1]) },
    shapes: (c) => {
      const [a, b] = [c.pts[0]!, c.pts[1]!];
      const r = dist(a, b);
      // Arcs centred on the end point, facing back toward the start (half circle).
      const toward = Math.atan2(a.y - b.y, a.x - b.x);
      const a0 = toward - Math.PI / 2;
      const a1 = toward + Math.PI / 2;
      return [seg(a, b, { dash: 'dotted', width: 1 }), ...visibleLevels(c).map((l): Shape => ({ k: 'arc', c: b, r: r * l.value, a0, a1, color: l.color }))];
    },
  },
  {
    type: 'fib-wedge',
    label: 'Fib wedge',
    category: 'fib',
    group: 'Fibonacci',
    icon: 'M4 12L20 4M4 12l16 8M14 7a8 8 0 0 1 0 10',
    points: 3,
    defaults: { levels: levels([0.236, 0.382, 0.5, 0.618, 0.786, 1]) },
    shapes: (c) => {
      const [o, a, b] = [c.pts[0]!, c.pts[1]!, c.pts[2]!];
      const r = dist(o, a);
      const a0 = Math.atan2(a.y - o.y, a.x - o.x);
      let a1 = Math.atan2(b.y - o.y, b.x - o.x);
      if (a1 < a0) a1 += Math.PI * 2;
      const ccw = a1 - a0 > Math.PI;
      return [seg(o, a), seg(o, { x: o.x + Math.cos(Math.atan2(b.y - o.y, b.x - o.x)) * r, y: o.y + Math.sin(Math.atan2(b.y - o.y, b.x - o.x)) * r }), ...visibleLevels(c).map((l): Shape => ({ k: 'arc', c: o, r: r * l.value, a0, a1: a0 + (a1 - a0), ccw, color: l.color }))];
    },
  },
  {
    type: 'pitchfan',
    label: 'Pitchfan',
    category: 'fib',
    group: 'Fibonacci',
    icon: 'M4 12l16-8M4 12h16M4 12l16 8M4 12l16-4M4 12l16 4',
    points: 3,
    defaults: { levels: levels([0, 0.25, 0.382, 0.5, 0.618, 0.75, 1]) },
    shapes: (c) => [seg(c.pts[1]!, c.pts[2]!, { dash: 'dotted', width: 1 }), ...fan(c.pts[0]!, c.pts[1]!, c.pts[2]!, c)],
  },
  // ---- Gann ----
  {
    type: 'gann-box',
    label: 'Gann box',
    category: 'fib',
    group: 'Gann',
    icon: 'M4 4h16v16H4zM4 9.5h16M4 14.5h16M9.5 4v16M14.5 4v16',
    points: 2,
    defaults: { levels: GANN_BOX, fill: 'rgba(91,140,255,0.06)' },
    shapes: (c) => gannGrid(c, false),
  },
  {
    type: 'gann-square-fixed',
    label: 'Gann square fixed',
    category: 'fib',
    group: 'Gann',
    icon: 'M4 4h16v16H4zM4 20L20 4M4 4l16 16M12 4v16',
    points: 2,
    defaults: { levels: GANN_BOX, fill: 'rgba(91,140,255,0.06)' },
    // Keep the box square on screen (fixed price-to-bar ratio at creation).
    constrain: (pts, i, ctx) => {
      if (i !== 1 || pts.length < 2) return;
      const a = ctx.toScreen(pts[0]!);
      const b = ctx.toScreen(pts[1]!);
      const side = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y));
      pts[1] = ctx.toAnchor({ x: a.x + Math.sign(b.x - a.x || 1) * side, y: a.y + Math.sign(b.y - a.y || 1) * side });
    },
    shapes: (c) => gannGrid(c, true),
  },
  {
    type: 'gann-square',
    label: 'Gann square',
    category: 'fib',
    group: 'Gann',
    icon: 'M4 4h16v16H4zM4 20L20 4M4 4l16 16M4 20a16 16 0 0 1 16-16',
    points: 2,
    defaults: { levels: GANN_BOX, fill: 'rgba(91,140,255,0.06)' },
    shapes: (c) => {
      const [a, b] = [c.pts[0]!, c.pts[1]!];
      const r = Math.abs(b.x - a.x);
      const arcs: Shape[] = visibleLevels(c)
        .filter((l) => l.value > 0)
        .map((l) => ({ k: 'ellipse', c: a, rx: r * l.value, ry: Math.abs(b.y - a.y) * l.value, color: l.color, noHit: true }));
      return [...gannGrid(c, true), ...arcs];
    },
  },
  {
    type: 'gann-fan',
    label: 'Gann fan',
    category: 'fib',
    group: 'Gann',
    icon: 'M5.9 20a1.9 1.9 0 1 0-3.8 0a1.9 1.9 0 1 0 3.8 0M5.4 18.6L20 4M5.7 19.1l14.3-7.1M4.9 18.3l7.1-14.3M5.9 19.5L20 16M4.5 18.1L8 4',
    points: 2,
    defaults: { levels: GANN_FAN },
    shapes: (c) => {
      const [a, b] = [c.pts[0]!, c.pts[1]!];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      // Angles: 1x1 through b; nx1 / 1xn scale price per bar.
      return visibleLevels(c).map((l) => {
        const end = { x: a.x + dx, y: a.y + dy * l.value };
        const name = l.value >= 1 ? `${Math.round(l.value)}x1` : `1x${Math.round(1 / l.value)}`;
        return [seg(a, end, { extendB: true, color: l.color }), label(end.x + 4, end.y, name, { size: 11, color: l.color, noHit: true })] as Shape[];
      }).flat();
    },
  },
];

function gannGrid(c: ToolContext, diagonals: boolean): Shape[] {
  const [a, b] = [c.pts[0]!, c.pts[1]!];
  const out: Shape[] = [{ k: 'rect', x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y), fill: c.d.style.fill }];
  for (const l of visibleLevels(c)) {
    const x = a.x + (b.x - a.x) * l.value;
    const y = a.y + (b.y - a.y) * l.value;
    out.push(seg({ x, y: a.y }, { x, y: b.y }, { color: l.color, width: 1, noHit: true }), seg({ x: a.x, y }, { x: b.x, y }, { color: l.color, width: 1, noHit: true }));
  }
  out.push(seg(a, b, { width: 1, noHit: true }));
  if (diagonals) out.push(seg({ x: a.x, y: b.y }, { x: b.x, y: a.y }, { width: 1, noHit: true }));
  return out;
}
