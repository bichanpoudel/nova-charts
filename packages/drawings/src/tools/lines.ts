import { lerp, midpoint } from '../geometry';
import type { Shape, ToolContext, ToolDefinition } from '../types';
import { alpha, angleDeg, label, levels, measure, pill, priceText, seg, userText, visibleLevels } from './common';

const ext = (c: ToolContext): { extendA: boolean; extendB: boolean } => ({ extendA: c.d.style.extendLeft, extendB: c.d.style.extendRight });

/** Linear regression of closes between two times: slope/intercept in index space and std dev. */
export function regression(c: ToolContext, t0: number, t1: number): { i0: number; i1: number; a: number; b: number; sd: number; r: number } | null {
  const st = c.data.store;
  if (!st) return null;
  const i0 = c.data.indexAtOrAfter(Math.min(t0, t1));
  const i1 = c.data.indexAtOrBefore(Math.max(t0, t1));
  const n = i1 - i0 + 1;
  if (n < 2) return null;
  let sx = 0;
  let sy = 0;
  let sxx = 0;
  let sxy = 0;
  let syy = 0;
  for (let i = i0; i <= i1; i++) {
    const x = i - i0;
    const y = st.close[i]!;
    sx += x;
    sy += y;
    sxx += x * x;
    sxy += x * y;
    syy += y * y;
  }
  const b = (n * sxy - sx * sy) / (n * sxx - sx * sx || 1);
  const a = (sy - b * sx) / n;
  let ss = 0;
  for (let i = i0; i <= i1; i++) {
    const e = st.close[i]! - (a + b * (i - i0));
    ss += e * e;
  }
  const sd = Math.sqrt(ss / n);
  const r = (n * sxy - sx * sy) / Math.sqrt((n * sxx - sx * sx) * (n * syy - sy * sy) || 1);
  return { i0, i1, a, b, sd, r };
}

export const LINE_TOOLS: ToolDefinition[] = [
  {
    type: 'trend-line',
    label: 'Trend line',
    category: 'lines',
    group: 'Lines',
    icon: 'M6.9 19a1.9 1.9 0 1 0-3.8 0a1.9 1.9 0 1 0 3.8 0M20.9 5a1.9 1.9 0 1 0-3.8 0a1.9 1.9 0 1 0 3.8 0M6.34 17.66L17.66 6.34',
    shortcut: 'Alt+T',
    points: 2,
    shapes: (c) => [seg(c.pts[0]!, c.pts[1]!, ext(c)), ...userText(c, midpoint(c.pts[0]!, c.pts[1]!), { y: midpoint(c.pts[0]!, c.pts[1]!).y - 6 })],
    textEditable: true,
  },
  {
    type: 'ray',
    label: 'Ray',
    category: 'lines',
    group: 'Lines',
    icon: 'M6.9 19a1.9 1.9 0 1 0-3.8 0a1.9 1.9 0 1 0 3.8 0M12.9 13a1.9 1.9 0 1 0-3.8 0a1.9 1.9 0 1 0 3.8 0M6.34 17.66L9.66 14.34M12.34 11.66L21 3',
    points: 2,
    shapes: (c) => [seg(c.pts[0]!, c.pts[1]!, { extendB: true })],
  },
  {
    type: 'info-line',
    label: 'Info line',
    category: 'lines',
    group: 'Lines',
    icon: 'M6.9 19a1.9 1.9 0 1 0-3.8 0a1.9 1.9 0 1 0 3.8 0M18.9 11a1.9 1.9 0 1 0-3.8 0a1.9 1.9 0 1 0 3.8 0M6.58 17.95L15.42 12.05M4 4h8v5H4zM6.5 6.5h3',
    points: 2,
    shapes: (c) => {
      const [a, b] = [c.pts[0]!, c.pts[1]!];
      const ang = angleDeg(a, b).toFixed(1);
      return [seg(a, b, ext(c)), label(b.x + 8, b.y, `${measure(c, c.d.points[0]!, c.d.points[1]!)}\n${ang}°`, { bg: alpha('#10151D', 0.85), border: c.d.style.color, size: 12, pad: 5, color: '#E6EAF2', baseline: 'middle', noHit: true })];
    },
  },
  {
    type: 'extended-line',
    label: 'Extended line',
    category: 'lines',
    group: 'Lines',
    icon: 'M2 22L6.66 17.34M9.9 16a1.9 1.9 0 1 0-3.8 0a1.9 1.9 0 1 0 3.8 0M9.34 14.66L14.66 9.34M17.9 8a1.9 1.9 0 1 0-3.8 0a1.9 1.9 0 1 0 3.8 0M17.34 6.66L22 2',
    points: 2,
    shapes: (c) => [seg(c.pts[0]!, c.pts[1]!, { extendA: true, extendB: true })],
  },
  {
    type: 'trend-angle',
    label: 'Trend angle',
    category: 'lines',
    group: 'Lines',
    icon: 'M6.9 18a1.9 1.9 0 1 0-3.8 0a1.9 1.9 0 1 0 3.8 0M20.9 7a1.9 1.9 0 1 0-3.8 0a1.9 1.9 0 1 0 3.8 0M6.49 16.83L17.51 8.17M6.9 18L20 18M12 18a7 7 0 0 0-1.4-4.2',
    points: 2,
    shapes: (c) => {
      const [a, b] = [c.pts[0]!, c.pts[1]!];
      const deg = angleDeg(a, b);
      const r = 36;
      const end = (-deg * Math.PI) / 180;
      return [
        seg(a, b),
        seg(a, { x: a.x + r + 14, y: a.y }, { dash: 'dotted', noHit: true }),
        { k: 'arc', c: a, r, a0: Math.min(0, end), a1: Math.max(0, end), noHit: true },
        label(a.x + r + 6, a.y + (deg > 0 ? -12 : 12), `${deg.toFixed(1)}°`, { size: 12, noHit: true }),
      ];
    },
  },
  {
    type: 'horizontal-line',
    label: 'Horizontal line',
    category: 'lines',
    group: 'Lines',
    icon: 'M2 12L10.1 12M13.9 12a1.9 1.9 0 1 0-3.8 0a1.9 1.9 0 1 0 3.8 0M13.9 12L22 12',
    shortcut: 'Alt+H',
    points: 1,
    shapes: (c) => {
      const p = c.pts[0]!;
      return [
        seg({ x: c.pane.x, y: p.y }, { x: c.pane.x + c.pane.w, y: p.y }),
        ...(c.d.style.showLabels ? [pill(c.pane.x + c.pane.w - 40, p.y, priceText(c, c.d.points[0]!.price), c.d.style.color)] : []),
        ...userText(c, { x: c.pane.x + 60, y: p.y - 4 }),
      ];
    },
    textEditable: true,
  },
  {
    type: 'horizontal-ray',
    label: 'Horizontal ray',
    category: 'lines',
    group: 'Lines',
    icon: 'M7.9 12a1.9 1.9 0 1 0-3.8 0a1.9 1.9 0 1 0 3.8 0M7.9 12L22 12',
    shortcut: 'Alt+J',
    points: 1,
    shapes: (c) => {
      const p = c.pts[0]!;
      return [seg(p, { x: c.pane.x + c.pane.w, y: p.y }), ...(c.d.style.showLabels ? [pill(p.x + 40, p.y - 12, priceText(c, c.d.points[0]!.price), c.d.style.color)] : [])];
    },
  },
  {
    type: 'vertical-line',
    label: 'Vertical line',
    category: 'lines',
    group: 'Lines',
    icon: 'M12 2L12 10.1M13.9 12a1.9 1.9 0 1 0-3.8 0a1.9 1.9 0 1 0 3.8 0M12 13.9L12 22',
    shortcut: 'Alt+V',
    points: 1,
    shapes: (c) => {
      const p = c.pts[0]!;
      return [seg({ x: p.x, y: c.pane.y }, { x: p.x, y: c.pane.y + c.pane.h }), ...userText(c, { x: p.x + 4, y: c.pane.y + 16 }, { align: 'left' })];
    },
    textEditable: true,
  },
  {
    type: 'cross-line',
    label: 'Cross line',
    category: 'lines',
    group: 'Lines',
    icon: 'M2 12L10.1 12M13.9 12L22 12M12 2L12 10.1M12 13.9L12 22M13.9 12a1.9 1.9 0 1 0-3.8 0a1.9 1.9 0 1 0 3.8 0',
    shortcut: 'Alt+C',
    points: 1,
    shapes: (c) => {
      const p = c.pts[0]!;
      return [seg({ x: c.pane.x, y: p.y }, { x: c.pane.x + c.pane.w, y: p.y }), seg({ x: p.x, y: c.pane.y }, { x: p.x, y: c.pane.y + c.pane.h })];
    },
  },
  // ---- channels ----
  {
    type: 'parallel-channel',
    label: 'Parallel channel',
    category: 'lines',
    group: 'Channels',
    icon: 'M5.9 14a1.9 1.9 0 1 0-3.8 0a1.9 1.9 0 1 0 3.8 0M15.9 4a1.9 1.9 0 1 0-3.8 0a1.9 1.9 0 1 0 3.8 0M5.34 12.66L12.66 5.34M11.9 20a1.9 1.9 0 1 0-3.8 0a1.9 1.9 0 1 0 3.8 0M11.34 18.66L20 10M7 17l10-10',
    points: 3,
    defaults: { fill: 'rgba(91,140,255,0.10)' },
    shapes: (c) => {
      const [a, b, p] = [c.pts[0]!, c.pts[1]!, c.pts[2]!];
      // Offset of p from line ab, applied to both ends.
      const off = { x: 0, y: p.y - (a.y + ((b.y - a.y) * (p.x - a.x)) / (b.x - a.x || 1e-9)) };
      const a2 = { x: a.x, y: a.y + off.y };
      const b2 = { x: b.x, y: b.y + off.y };
      const e = ext(c);
      return [
        { k: 'poly', pts: [a, b, b2, a2], closed: true, fill: c.d.style.fill, stroke: false, noHit: true },
        seg(a, b, e),
        seg(a2, b2, e),
        seg(midpoint(a, a2), midpoint(b, b2), { ...e, dash: 'dashed', noHit: true }),
      ];
    },
  },
  {
    type: 'regression-trend',
    label: 'Regression trend',
    category: 'lines',
    group: 'Channels',
    icon: 'M5.9 14a1.9 1.9 0 1 0-3.8 0a1.9 1.9 0 1 0 3.8 0M21.9 8a1.9 1.9 0 1 0-3.8 0a1.9 1.9 0 1 0 3.8 0M5.78 13.33L18.22 8.67M4 9l16-6M4 19l16-6',
    points: 2,
    params: { deviations: 2 },
    paramSpecs: [{ key: 'deviations', label: 'Standard deviations', kind: 'number', min: 0.5, max: 5, step: 0.5 }],
    defaults: { fill: 'rgba(91,140,255,0.08)' },
    shapes: (c) => {
      const reg = regression(c, c.d.points[0]!.time, c.d.points[1]!.time);
      if (!reg) return [seg(c.pts[0]!, c.pts[1]!)];
      const st = c.data.store!;
      const k = Number(c.d.params['deviations'] ?? 2);
      const at = (i: number, off: number) => c.toScreen({ time: st.time[i]!, price: reg.a + reg.b * (i - reg.i0) + off });
      const lines: Shape[] = [];
      const up0 = at(reg.i0, k * reg.sd);
      const up1 = at(reg.i1, k * reg.sd);
      const dn0 = at(reg.i0, -k * reg.sd);
      const dn1 = at(reg.i1, -k * reg.sd);
      const e = ext(c);
      lines.push({ k: 'poly', pts: [up0, up1, dn1, dn0], closed: true, fill: c.d.style.fill, stroke: false, noHit: true });
      lines.push(seg(at(reg.i0, 0), at(reg.i1, 0), { ...e, dash: 'dashed' }), seg(up0, up1, e), seg(dn0, dn1, e));
      if (c.d.style.showLabels) lines.push(label(up1.x + 6, up1.y, `r = ${reg.r.toFixed(3)}`, { size: 12, noHit: true }));
      return lines;
    },
  },
  {
    type: 'flat-top-bottom',
    label: 'Flat top / bottom',
    category: 'lines',
    group: 'Channels',
    icon: 'M3 6h18M5.9 19a1.9 1.9 0 1 0-3.8 0a1.9 1.9 0 1 0 3.8 0M21.9 12a1.9 1.9 0 1 0-3.8 0a1.9 1.9 0 1 0 3.8 0M5.74 18.24L18.26 12.76',
    points: 3,
    defaults: { fill: 'rgba(91,140,255,0.10)' },
    constrain: (pts, _i, ctx) => {
      // The flat edge spans the same time as the trend edge.
      if (pts.length > 2) pts[2] = { time: pts[0]!.time, price: pts[2]!.price };
      void ctx;
    },
    shapes: (c) => {
      const [a, b, p] = [c.pts[0]!, c.pts[1]!, c.pts[2]!];
      const f0 = { x: a.x, y: p.y };
      const f1 = { x: b.x, y: p.y };
      return [{ k: 'poly', pts: [a, b, f1, f0], closed: true, fill: c.d.style.fill, stroke: false, noHit: true }, seg(a, b, ext(c)), seg(f0, f1, ext(c))];
    },
  },
  {
    type: 'disjoint-channel',
    label: 'Disjoint channel',
    category: 'lines',
    group: 'Channels',
    icon: 'M5.9 6a1.9 1.9 0 1 0-3.8 0a1.9 1.9 0 1 0 3.8 0M21.9 11a1.9 1.9 0 1 0-3.8 0a1.9 1.9 0 1 0 3.8 0M5.81 6.57L18.19 10.43M5.9 18a1.9 1.9 0 1 0-3.8 0a1.9 1.9 0 1 0 3.8 0M21.9 13a1.9 1.9 0 1 0-3.8 0a1.9 1.9 0 1 0 3.8 0M5.81 17.43L18.19 13.57',
    points: 3,
    defaults: { fill: 'rgba(91,140,255,0.10)' },
    shapes: (c) => {
      const [a, b, p] = [c.pts[0]!, c.pts[1]!, c.pts[2]!];
      // Second edge starts at p and mirrors the slope of ab.
      const q = { x: p.x + (b.x - a.x), y: p.y - (b.y - a.y) };
      return [{ k: 'poly', pts: [a, b, q, p], closed: true, fill: c.d.style.fill, stroke: false, noHit: true }, seg(a, b, ext(c)), seg(p, q, ext(c))];
    },
  },
];

// ---- pitchforks ------------------------------------------------------------------

type Fork = 'standard' | 'schiff' | 'modified' | 'inside';

function pitchfork(kind: Fork): (c: ToolContext) => Shape[] {
  return (c) => {
    const [p0, p1, p2] = [c.pts[0]!, c.pts[1]!, c.pts[2]!];
    const m = midpoint(p1, p2);
    let origin = p0;
    if (kind === 'schiff') origin = { x: p0.x, y: (p0.y + p1.y) / 2 };
    else if (kind === 'modified') origin = midpoint(p0, p1);
    else if (kind === 'inside') origin = midpoint(p0, m);
    const dir = { x: m.x - origin.x, y: m.y - origin.y };
    const out: Shape[] = [];
    const lv = visibleLevels(c);
    const fill = c.d.style.fill;
    // Tines at multiples of the half-width (m→p1 / m→p2), level 1 = the classic tines.
    const lineAt = (v: number): [typeof p1, typeof p1] => {
      const base = v >= 0 ? lerp(m, p1, v) : lerp(m, p2, -v);
      return [base, { x: base.x + dir.x, y: base.y + dir.y }];
    };
    if (fill) {
      const [u0, u1] = lineAt(1);
      const [d0, d1] = lineAt(-1);
      out.push({ k: 'poly', pts: [u0, u1, d1, d0], closed: true, fill, stroke: false, noHit: true });
    }
    out.push(seg(p0, p1, { dash: 'dotted', noHit: true }), seg(p1, p2, { dash: 'dotted', noHit: true }));
    out.push(seg(origin, m, { extendB: true }));
    for (const l of lv) {
      if (l.value === 0) continue;
      for (const sign of [1, -1]) {
        const [s0, s1] = lineAt(l.value * sign);
        out.push(seg(s0, s1, { extendB: true, color: l.color }));
      }
    }
    return out;
  };
}

const PITCH_LEVELS = levels([0.5, 1, 1.5, 2], ['#8C93A3', '#5B8CFF', '#4CC38A', '#F2A541']).map((l) => ({ ...l, visible: l.value === 1 }));

export const PITCHFORK_TOOLS: ToolDefinition[] = (
  [
    ['pitchfork', 'Pitchfork', 'standard', 'M4 12h16M7 6l13 0M7 18h13M4 12l3-6M4 12l3 6'],
    ['schiff-pitchfork', 'Schiff pitchfork', 'schiff', 'M4 9h16M7 5h13M7 13h13M4 9l3-4M4 9l3 4M4 19l3-6'],
    ['modified-schiff-pitchfork', 'Modified Schiff pitchfork', 'modified', 'M6 10h14M8 6h12M8 14h12M6 10l2-4M6 10l2 4M3 19l3-9'],
    ['inside-pitchfork', 'Inside pitchfork', 'inside', 'M8 12h12M10 8h10M10 16h10M8 12l2-4M8 12l2 4M3 12h5'],
  ] as const
).map(([type, label, kind, icon]) => ({
  type,
  label,
  category: 'lines' as const,
  group: 'Pitchforks',
  icon,
  points: 3,
  defaults: { levels: PITCH_LEVELS, fill: 'rgba(91,140,255,0.08)' },
  shapes: pitchfork(kind),
}));
