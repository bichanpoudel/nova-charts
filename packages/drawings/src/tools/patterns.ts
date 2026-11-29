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
  return label(m.x, m.y, value.toFixed(3), { align: 'center', size: 10, bg: alpha('#10151D', 0.8), color: '#E6EAF2', pad: 3, noHit: true });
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
    if (c.d.params['name']) out.push(label(c.pts[4]?.x ?? 0, (c.pts[4]?.y ?? 0) + 26, String(c.d.params['name']), { align: 'center', size: 11, noHit: true }));
    return out;
  };
}

function wave(names: readonly string[]): (c: ToolContext) => Shape[] {
  return (c) => [{ k: 'poly', pts: c.pts }, ...pointLabels(c, names)];
}

export const PATTERN_TOOLS: ToolDefinition[] = [
  { type: 'xabcd', label: 'XABCD pattern', category: 'patterns', group: 'Chart patterns', icon: 'M3 17l4-11 4 8 4-9 6 13M3 17l8-3M11 14l10 4', points: 5, shapes: harmonic(['X', 'A', 'B', 'C', 'D']) },
  { type: 'cypher', label: 'Cypher pattern', category: 'patterns', group: 'Chart patterns', icon: 'M3 17l4-11 4 7 4-10 6 15', points: 5, shapes: harmonic(['X', 'A', 'B', 'C', 'D']) },
  {
    type: 'head-shoulders',
    label: 'Head and shoulders',
    category: 'patterns',
    group: 'Chart patterns',
    icon: 'M2 18l3-7 3 4 4-10 4 10 3-4 3 7M5 15h14',
    points: 7,
    shapes: (c) => {
      const out: Shape[] = [{ k: 'poly', pts: c.pts }];
      const [, , l, , r] = c.pts;
      if (l && r) out.push(seg(l, r, { extendA: true, extendB: true, dash: 'dashed', noHit: true }));
      if (c.pts.length >= 7) {
        out.push(label(c.pts[1]!.x, c.pts[1]!.y - 12, 'Left shoulder', { align: 'center', size: 11, noHit: true }));
        out.push(label(c.pts[3]!.x, c.pts[3]!.y - 12, 'Head', { align: 'center', size: 11, noHit: true }));
        out.push(label(c.pts[5]!.x, c.pts[5]!.y - 12, 'Right shoulder', { align: 'center', size: 11, noHit: true }));
      }
      return out;
    },
  },
  {
    type: 'abcd',
    label: 'ABCD pattern',
    category: 'patterns',
    group: 'Chart patterns',
    icon: 'M3 18L9 6l5 7 7-9',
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
    icon: 'M3 5l6 13 4-9 4 6 4-3M3 5l18 7M9 18l12-6',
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
  { type: 'elliott-impulse', label: 'Elliott impulse wave (1-2-3-4-5)', category: 'patterns', group: 'Elliott waves', icon: 'M2 19l4-8 3 4 5-11 3 6 5-6', points: 6, shapes: wave(['0', '1', '2', '3', '4', '5']) },
  { type: 'elliott-correction', label: 'Elliott correction wave (A-B-C)', category: 'patterns', group: 'Elliott waves', icon: 'M3 5l6 10 4-5 8 9', points: 4, shapes: wave(['0', 'A', 'B', 'C']) },
  { type: 'elliott-triangle', label: 'Elliott triangle wave (A-B-C-D-E)', category: 'patterns', group: 'Elliott waves', icon: 'M2 5l4 13 3-10 3 8 3-6 3 4 4-2', points: 6, shapes: wave(['0', 'A', 'B', 'C', 'D', 'E']) },
  { type: 'elliott-double-combo', label: 'Elliott double combo (W-X-Y)', category: 'patterns', group: 'Elliott waves', icon: 'M3 5l6 10 5-5 7 9', points: 4, shapes: wave(['0', 'W', 'X', 'Y']) },
  { type: 'elliott-triple-combo', label: 'Elliott triple combo (W-X-Y-X-Z)', category: 'patterns', group: 'Elliott waves', icon: 'M2 5l4 8 3-3 4 7 3-3 6 6', points: 6, shapes: wave(['0', 'W', 'X', 'Y', 'X', 'Z']) },
  // ---- cycles ----
  {
    type: 'cyclic-lines',
    label: 'Cyclic lines',
    category: 'patterns',
    group: 'Cycles',
    icon: 'M4 4v16M9 4v16M14 4v16M19 4v16',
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
    icon: 'M2 18a5 5 0 0 1 10 0M12 18a5 5 0 0 1 10 0M2 18h20',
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
    icon: 'M2 12c2.5-6 5-6 7.5 0s5 6 7.5 0 3-3 5-2',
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
