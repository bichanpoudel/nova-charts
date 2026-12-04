import { extendSegment, midpoint } from '../geometry';
import type { Anchor, P, Shape, ToolContext, ToolDefinition } from '../types';
import { alpha, label, seg } from './common';

/** Labels above peaks and below troughs. */
function pointLabels(c: ToolContext, names: readonly string[]): Shape[] {
  return c.pts.map((p, i) => {
    const prev = c.pts[i - 1];
    const next = c.pts[i + 1];
    const peak = (prev ? p.y <= prev.y : true) && (next ? p.y <= next.y : true);
    return label(p.x, p.y + (peak ? -12 : 12), names[i] ?? '', { align: 'center', size: 12, bold: true, color: c.d.style.color, noHit: true });
  });
}

const ratio = (a: Anchor, b: Anchor, c2: Anchor, d: Anchor): number => Math.abs((d.price - c2.price) / (b.price - a.price || 1e-12));

function ratioLabel(c: ToolContext, i: number, j: number, value: number): Shape {
  const m = midpoint(c.pts[i]!, c.pts[j]!);
  return label(m.x, m.y, value.toFixed(3), { align: 'center', size: 11, bg: alpha('#10151D', 0.8), color: '#E6EAF2', pad: 3, noHit: true });
}

function harmonic(names: readonly string[]): (c: ToolContext) => Shape[] {
  return (c) => {
    const [x, a, b, cc, d] = c.pts;
    const P = c.d.points;
    const out: Shape[] = [];
    const fill = c.d.style.fill ?? alpha(c.d.style.color, 0.12);
    if (x && a && b) out.push({ k: 'poly', pts: [x, a, b], closed: true, fill, stroke: false, noHit: true });
    if (b && cc && d) out.push({ k: 'poly', pts: [b, cc, d], closed: true, fill, stroke: false, noHit: true });
    out.push({ k: 'poly', pts: c.pts });
    if (x && b) out.push(seg(x, b, { dash: 'dotted', width: 1, noHit: true }));
    if (b && d) out.push(seg(b, d, { dash: 'dotted', width: 1, noHit: true }));
    if (x && d) out.push(seg(x, d, { dash: 'dotted', width: 1, noHit: true }));
    if (c.d.style.showLabels && P.length >= 5) {
      out.push(ratioLabel(c, 0, 2, ratio(P[0]!, P[1]!, P[1]!, P[2]!)));
      out.push(ratioLabel(c, 1, 3, ratio(P[1]!, P[2]!, P[2]!, P[3]!)));
      out.push(ratioLabel(c, 2, 4, ratio(P[2]!, P[3]!, P[3]!, P[4]!)));
      out.push(ratioLabel(c, 0, 4, ratio(P[0]!, P[1]!, P[1]!, P[4]!)));
    }
    out.push(...pointLabels(c, names));
    if (c.d.params['name']) out.push(label(c.pts[4]?.x ?? 0, (c.pts[4]?.y ?? 0) + 26, String(c.d.params['name']), { align: 'center', size: 12, noHit: true }));
    return out;
  };
}

function wave(names: readonly string[]): (c: ToolContext) => Shape[] {
  return (c) => [{ k: 'poly', pts: c.pts }, ...pointLabels(c, names)];
}

export const PATTERN_TOOLS: ToolDefinition[] = [
  { type: 'xabcd', label: 'XABCD pattern', category: 'patterns', group: 'Chart patterns', icon: 'M4.9 17a1.9 1.9 0 1 0-3.8 0a1.9 1.9 0 1 0 3.8 0M9.9 6a1.9 1.9 0 1 0-3.8 0a1.9 1.9 0 1 0 3.8 0M13.9 14a1.9 1.9 0 1 0-3.8 0a1.9 1.9 0 1 0 3.8 0M17.9 6a1.9 1.9 0 1 0-3.8 0a1.9 1.9 0 1 0 3.8 0M22.9 18a1.9 1.9 0 1 0-3.8 0a1.9 1.9 0 1 0 3.8 0M3.79 15.27L7.21 7.73M8.85 7.7L11.15 12.3M12.85 12.3L15.15 7.7M16.73 7.75L20.27 16.25', points: 5, shapes: harmonic(['X', 'A', 'B', 'C', 'D']) },
  { type: 'cypher', label: 'Cypher pattern', category: 'patterns', group: 'Chart patterns', icon: 'M3 17l4-11 4 7 4-10 6 15', points: 5, shapes: harmonic(['X', 'A', 'B', 'C', 'D']) },
  {
    type: 'head-shoulders',
    label: 'Head and shoulders',
    category: 'patterns',
    group: 'Chart patterns',
    icon: 'M2 18l3.5-7 3 4 3.5-10 3.5 10 3-4 3.5 7M4 15.5h16',
    points: 7,
    shapes: (c) => {
      const out: Shape[] = [{ k: 'poly', pts: c.pts }];
      const [, , l, , r] = c.pts;
      if (l && r) out.push(seg(l, r, { extendA: true, extendB: true, dash: 'dashed', noHit: true }));
      if (c.pts.length >= 7) {
        out.push(label(c.pts[1]!.x, c.pts[1]!.y - 12, 'Left shoulder', { align: 'center', size: 12, noHit: true }));
        out.push(label(c.pts[3]!.x, c.pts[3]!.y - 12, 'Head', { align: 'center', size: 12, noHit: true }));
        out.push(label(c.pts[5]!.x, c.pts[5]!.y - 12, 'Right shoulder', { align: 'center', size: 12, noHit: true }));
      }
      return out;
    },
  },
  {
    type: 'abcd',
    label: 'ABCD pattern',
    category: 'patterns',
    group: 'Chart patterns',
    icon: 'M4.9 18a1.9 1.9 0 1 0-3.8 0a1.9 1.9 0 1 0 3.8 0M10.9 6a1.9 1.9 0 1 0-3.8 0a1.9 1.9 0 1 0 3.8 0M15.9 13a1.9 1.9 0 1 0-3.8 0a1.9 1.9 0 1 0 3.8 0M22.9 4a1.9 1.9 0 1 0-3.8 0a1.9 1.9 0 1 0 3.8 0M3.85 16.3L8.15 7.7M10.1 7.55L12.9 11.45M15.17 11.5L19.83 5.5',
    points: 4,
    shapes: (c) => {
      const P = c.d.points;
      const out: Shape[] = [{ k: 'poly', pts: c.pts }, ...pointLabels(c, ['A', 'B', 'C', 'D'])];
      if (c.d.style.showLabels && P.length >= 4) {
        out.push(ratioLabel(c, 0, 2, ratio(P[0]!, P[1]!, P[1]!, P[2]!)), ratioLabel(c, 1, 3, ratio(P[1]!, P[2]!, P[2]!, P[3]!)));
      }
      return out;
    },
  },
  {
    type: 'triangle-pattern',
    label: 'Triangle pattern',
    category: 'patterns',
    group: 'Chart patterns',
    icon: 'M4.9 5a1.9 1.9 0 1 0-3.8 0a1.9 1.9 0 1 0 3.8 0M10.9 18a1.9 1.9 0 1 0-3.8 0a1.9 1.9 0 1 0 3.8 0M14.9 9a1.9 1.9 0 1 0-3.8 0a1.9 1.9 0 1 0 3.8 0M18.9 15a1.9 1.9 0 1 0-3.8 0a1.9 1.9 0 1 0 3.8 0M22.9 12a1.9 1.9 0 1 0-3.8 0a1.9 1.9 0 1 0 3.8 0M3.8 6.73L8.2 16.27M9.77 16.26L12.23 10.74M14.05 10.58L15.95 13.42M18.52 13.86L19.48 13.14',
    points: 4,
    defaults: { fill: 'rgba(91,140,255,0.10)' },
    shapes: (c) => {
      const [a, b, cc, d] = c.pts;
      const out: Shape[] = [{ k: 'poly', pts: c.pts }];
      if (a && b && cc && d) {
        const [u0, u1] = extendSegment(a, cc, c.pane, false, true);
        const [l0, l1] = extendSegment(b, d, c.pane, false, true);
        out.push(seg(u0, u1, { dash: 'dashed', noHit: true }), seg(l0, l1, { dash: 'dashed', noHit: true }));
        out.push({ k: 'poly', pts: [a, cc, d, b], closed: true, fill: c.d.style.fill, stroke: false, noHit: true });
      }
      return [...out, ...pointLabels(c, ['A', 'B', 'C', 'D'])];
    },
  },
  { type: 'three-drives', label: 'Three drives pattern', category: 'patterns', group: 'Chart patterns', icon: 'M2 19l3-6 3 3 4-8 3 3 4-8 3 3', points: 7, shapes: wave(['', '1', '', '2', '', '3', '']) },
  // ---- Elliott ----
  { type: 'elliott-impulse', label: 'Elliott impulse wave (1-2-3-4-5)', category: 'patterns', group: 'Elliott waves', icon: 'M4.9 19a1.9 1.9 0 1 0-3.8 0a1.9 1.9 0 1 0 3.8 0M8.9 11a1.9 1.9 0 1 0-3.8 0a1.9 1.9 0 1 0 3.8 0M11.9 15a1.9 1.9 0 1 0-3.8 0a1.9 1.9 0 1 0 3.8 0M16.9 4a1.9 1.9 0 1 0-3.8 0a1.9 1.9 0 1 0 3.8 0M19.9 10a1.9 1.9 0 1 0-3.8 0a1.9 1.9 0 1 0 3.8 0M22.9 6a1.9 1.9 0 1 0-3.8 0a1.9 1.9 0 1 0 3.8 0M3.85 17.3L6.15 12.7M8.14 12.52L8.86 13.48M10.79 13.27L14.21 5.73M15.85 5.7L17.15 8.3M19.14 8.48L19.86 7.52', points: 6, shapes: wave(['0', '1', '2', '3', '4', '5']) },
  { type: 'elliott-correction', label: 'Elliott correction wave (A-B-C)', category: 'patterns', group: 'Elliott waves', icon: 'M5.9 5a1.9 1.9 0 1 0-3.8 0a1.9 1.9 0 1 0 3.8 0M11.9 16a1.9 1.9 0 1 0-3.8 0a1.9 1.9 0 1 0 3.8 0M15.9 11a1.9 1.9 0 1 0-3.8 0a1.9 1.9 0 1 0 3.8 0M21.9 19a1.9 1.9 0 1 0-3.8 0a1.9 1.9 0 1 0 3.8 0M4.91 6.67L9.09 14.33M11.19 14.52L12.81 12.48M15.14 12.52L18.86 17.48', points: 4, shapes: wave(['0', 'A', 'B', 'C']) },
  { type: 'elliott-triangle', label: 'Elliott triangle wave (A-B-C-D-E)', category: 'patterns', group: 'Elliott waves', icon: 'M2 5l4 13 3-10 3 8 3-6 3 4 4-2', points: 6, shapes: wave(['0', 'A', 'B', 'C', 'D', 'E']) },
  { type: 'elliott-double-combo', label: 'Elliott double combo (W-X-Y)', category: 'patterns', group: 'Elliott waves', icon: 'M3 5l6 10 5-5 7 9', points: 4, shapes: wave(['0', 'W', 'X', 'Y']) },
  { type: 'elliott-triple-combo', label: 'Elliott triple combo (W-X-Y-X-Z)', category: 'patterns', group: 'Elliott waves', icon: 'M2 5l4 8 3-3 4 7 3-3 6 6', points: 6, shapes: wave(['0', 'W', 'X', 'Y', 'X', 'Z']) },
  // ---- cycles ----
  {
    type: 'cyclic-lines',
    label: 'Cyclic lines',
    category: 'patterns',
    group: 'Cycles',
    icon: 'M4 5v14M10 5v14M16 5v14M4 19h16|M2.5 19a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0 -3 0M8.5 19a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0 -3 0',
    points: 2,
    shapes: (c) => {
      const [a, b] = [c.pts[0]!, c.pts[1]!];
      const step = Math.abs(b.x - a.x);
      const out: Shape[] = [seg(a, b, { dash: 'dotted', width: 1 })];
      if (step < 3) return out;
      for (let x = Math.min(a.x, b.x); x <= c.pane.x + c.pane.w; x += step) out.push(seg({ x, y: c.pane.y }, { x, y: c.pane.y + c.pane.h }));
      return out;
    },
  },
  {
    type: 'time-cycles',
    label: 'Time cycles',
    category: 'patterns',
    group: 'Cycles',
    icon: 'M3 18a4.5 4.5 0 0 1 9 0a4.5 4.5 0 0 1 9 0M3 18h18|M1.5 18a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0 -3 0M10.5 18a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0 -3 0',
    points: 2,
    shapes: (c) => {
      const [a, b] = [c.pts[0]!, c.pts[1]!];
      const w = Math.abs(b.x - a.x);
      const out: Shape[] = [];
      if (w < 3) return [seg(a, b)];
      const h = Math.abs(b.y - a.y) || w / 2;
      for (let x = Math.min(a.x, b.x); x <= c.pane.x + c.pane.w; x += w) {
        out.push({ k: 'ellipse', c: { x: x + w / 2, y: a.y }, rx: w / 2, ry: h, color: c.d.style.color });
      }
      return out;
    },
  },
  {
    type: 'sine-line',
    label: 'Sine line',
    category: 'patterns',
    group: 'Cycles',
    icon: 'M3 12c2.5-7 5-7 7.5 0s5 7 7.5 0 2.5-3 3-3|M1.5 12a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0 -3 0',
    points: 2,
    shapes: (c) => {
      const [a, b] = [c.pts[0]!, c.pts[1]!];
      const half = b.x - a.x;
      if (Math.abs(half) < 2) return [seg(a, b)];
      const amp = (b.y - a.y) / 2;
      const mid = a.y + amp;
      const pts: P[] = [];
      for (let x = c.pane.x; x <= c.pane.x + c.pane.w; x += 2) pts.push({ x, y: mid - amp * Math.cos((Math.PI * (x - a.x)) / half) });
      return [{ k: 'path', cmds: pts.map((p, i) => (i === 0 ? ['M', p.x, p.y] : ['L', p.x, p.y])), hit: pts }];
    },
  },
];
