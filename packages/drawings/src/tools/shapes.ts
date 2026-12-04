import { dist, midpoint, sampleCubic, sampleQuad, smoothCmds } from '../geometry';
import type { P, Shape, ToolContext, ToolDefinition } from '../types';
import { alpha, label, pill, priceText, seg, userText } from './common';

const box = (a: P, b: P) => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) });

export const SHAPE_TOOLS: ToolDefinition[] = [
  {
    type: 'brush',
    sticky: true,
    label: 'Brush',
    category: 'shapes',
    group: 'Brushes',
    icon: 'M18.5 3.5l2 2-9 9-2-2zM9 13.5c-2.2 0-3.5 1.6-3.5 3.5 0 1.6-1.5 3-1.5 3s3.8.4 5.4-1.2c1-1 1.6-2.3 1.6-3.3',
    points: 'free',
    defaults: { width: 2 },
    shapes: (c) => [{ k: 'path', cmds: smoothCmds(c.pts), hit: c.pts }],
  },
  {
    type: 'highlighter',
    sticky: true,
    label: 'Highlighter',
    category: 'shapes',
    group: 'Brushes',
    icon: 'M9 15l-3 3h-3l1-4 9.5-9.5a2.1 2.1 0 0 1 3 3zM12 8l3 3M3 21h18',
    points: 'free',
    defaults: { width: 14, color: 'rgba(242,184,75,0.35)' },
    shapes: (c) => [{ k: 'path', cmds: smoothCmds(c.pts), hit: c.pts }],
  },
  {
    type: 'arrow-marker',
    label: 'Arrow marker',
    category: 'shapes',
    group: 'Arrows',
    icon: 'M4 18l9-9-1-3 8 0 0 8-3-1-9 9z',
    points: 2,
    defaults: { fill: '#5B8CFF' },
    shapes: (c) => {
      const [a, b] = [c.pts[0]!, c.pts[1]!];
      const L = dist(a, b);
      if (L < 2) return [{ k: 'circle', c: a, r: 3, fill: c.d.style.color }];
      const ux = (b.x - a.x) / L;
      const uy = (b.y - a.y) / L;
      const nx = -uy;
      const ny = ux;
      const head = Math.min(L * 0.45, 26);
      const hw = Math.max(8, Math.min(16, L * 0.18));
      const sw = hw * 0.45;
      const base = { x: b.x - ux * head, y: b.y - uy * head };
      const pts: P[] = [
        { x: a.x + nx * sw, y: a.y + ny * sw },
        { x: base.x + nx * sw, y: base.y + ny * sw },
        { x: base.x + nx * hw, y: base.y + ny * hw },
        b,
        { x: base.x - nx * hw, y: base.y - ny * hw },
        { x: base.x - nx * sw, y: base.y - ny * sw },
        { x: a.x - nx * sw, y: a.y - ny * sw },
      ];
      return [{ k: 'poly', pts, closed: true, fill: c.d.style.fill ?? c.d.style.color }, ...userText(c, a, { y: a.y + 16, baseline: 'top' })];
    },
    textEditable: true,
  },
  { type: 'arrow', label: 'Arrow', category: 'shapes', group: 'Arrows', icon: 'M4 20L20 4M12 4h8v8', points: 2, shapes: (c) => [seg(c.pts[0]!, c.pts[1]!, { arrowB: true })] },
  ...(['up', 'down'] as const).map(
    (dir): ToolDefinition => ({
      type: `arrow-mark-${dir}`,
      label: dir === 'up' ? 'Arrow mark up' : 'Arrow mark down',
      category: 'shapes',
      group: 'Arrows',
      icon: dir === 'up' ? 'M12 4l7 8h-4v8H9v-8H5z' : 'M12 20l7-8h-4V4H9v8H5z',
      points: 1,
      defaults: { color: dir === 'up' ? '#1FBF8F' : '#EF4F6B' },
      textEditable: true,
      shapes: (c) => {
        const p = c.pts[0]!;
        const s = dir === 'up' ? 1 : -1;
        // Tip at the anchor, body below (up) or above (down).
        const pts: P[] = [p, { x: p.x + 8, y: p.y + 10 * s }, { x: p.x + 3.5, y: p.y + 10 * s }, { x: p.x + 3.5, y: p.y + 22 * s }, { x: p.x - 3.5, y: p.y + 22 * s }, { x: p.x - 3.5, y: p.y + 10 * s }, { x: p.x - 8, y: p.y + 10 * s }];
        return [{ k: 'poly', pts, closed: true, fill: c.d.style.color }, ...userText(c, { x: p.x, y: p.y + 28 * s }, { baseline: dir === 'up' ? 'top' : 'bottom' })];
      },
    }),
  ),
  {
    type: 'rectangle',
    label: 'Rectangle',
    category: 'shapes',
    group: 'Shapes',
    icon: 'M4 6h16v12H4zM5.9 6a1.9 1.9 0 1 0-3.8 0a1.9 1.9 0 1 0 3.8 0M21.9 18a1.9 1.9 0 1 0-3.8 0a1.9 1.9 0 1 0 3.8 0',
    shortcut: 'Alt+Shift+R',
    points: 2,
    defaults: { fill: 'rgba(91,140,255,0.14)' },
    textEditable: true,
    shapes: (c) => {
      const r = box(c.pts[0]!, c.pts[1]!);
      return [{ k: 'rect', ...r, fill: c.d.style.fill }, ...userText(c, { x: r.x + r.w / 2, y: r.y + r.h / 2 }, { baseline: 'middle' })];
    },
  },
  {
    type: 'rotated-rectangle',
    label: 'Rotated rectangle',
    category: 'shapes',
    group: 'Shapes',
    icon: 'M7 3l14 7-4 9-14-7z',
    points: 3,
    defaults: { fill: 'rgba(91,140,255,0.14)' },
    shapes: (c) => {
      const [a, b, p] = [c.pts[0]!, c.pts[1]!, c.pts[2]!];
      const L = dist(a, b) || 1;
      const nx = -(b.y - a.y) / L;
      const ny = (b.x - a.x) / L;
      const h = (p.x - a.x) * nx + (p.y - a.y) * ny;
      return [{ k: 'poly', pts: [a, b, { x: b.x + nx * h, y: b.y + ny * h }, { x: a.x + nx * h, y: a.y + ny * h }], closed: true, fill: c.d.style.fill }];
    },
  },
  {
    type: 'path',
    label: 'Path',
    category: 'shapes',
    group: 'Shapes',
    icon: 'M4.9 18a1.9 1.9 0 1 0-3.8 0a1.9 1.9 0 1 0 3.8 0M9.9 10a1.9 1.9 0 1 0-3.8 0a1.9 1.9 0 1 0 3.8 0M14.9 15a1.9 1.9 0 1 0-3.8 0a1.9 1.9 0 1 0 3.8 0M4.01 16.39L6.99 11.61M9.34 11.34L11.66 13.66M14.4 13.6L20 7M16.5 6.5H20V10',
    points: 'multi',
    shapes: (c) => {
      const n = c.pts.length;
      if (n < 2) return [];
      return [{ k: 'poly', pts: c.pts.slice(0, -1) }, seg(c.pts[n - 2]!, c.pts[n - 1]!, { arrowB: true })];
    },
  },
  {
    type: 'circle',
    label: 'Circle',
    category: 'shapes',
    group: 'Shapes',
    icon: 'M12 12m-8 0a8 8 0 1 0 16 0a8 8 0 1 0-16 0',
    points: 2,
    defaults: { fill: 'rgba(91,140,255,0.14)' },
    shapes: (c) => [{ k: 'circle', c: c.pts[0]!, r: dist(c.pts[0]!, c.pts[1]!), fill: c.d.style.fill }],
  },
  {
    type: 'ellipse',
    label: 'Ellipse',
    category: 'shapes',
    group: 'Shapes',
    icon: 'M12 12m-9 0a9 6 0 1 0 18 0a9 6 0 1 0-18 0',
    points: 2,
    defaults: { fill: 'rgba(91,140,255,0.14)' },
    shapes: (c) => {
      const r = box(c.pts[0]!, c.pts[1]!);
      return [{ k: 'ellipse', c: { x: r.x + r.w / 2, y: r.y + r.h / 2 }, rx: r.w / 2, ry: r.h / 2, fill: c.d.style.fill }];
    },
  },
  {
    type: 'polyline',
    label: 'Polyline',
    category: 'shapes',
    group: 'Shapes',
    icon: 'M4.9 17a1.9 1.9 0 1 0-3.8 0a1.9 1.9 0 1 0 3.8 0M9.9 8a1.9 1.9 0 1 0-3.8 0a1.9 1.9 0 1 0 3.8 0M14.9 14a1.9 1.9 0 1 0-3.8 0a1.9 1.9 0 1 0 3.8 0M18.9 6a1.9 1.9 0 1 0-3.8 0a1.9 1.9 0 1 0 3.8 0M22.9 10a1.9 1.9 0 1 0-3.8 0a1.9 1.9 0 1 0 3.8 0M3.92 15.34L7.08 9.66M9.22 9.46L11.78 12.54M13.85 12.3L16.15 7.7M18.34 7.34L19.66 8.66',
    points: 'multi',
    params: { closed: false },
    paramSpecs: [{ key: 'closed', label: 'Closed shape', kind: 'boolean' }],
    shapes: (c) => [{ k: 'poly', pts: c.pts, closed: !!c.d.params['closed'], fill: c.d.params['closed'] ? c.d.style.fill : null }],
  },
  {
    type: 'triangle',
    label: 'Triangle',
    category: 'shapes',
    group: 'Shapes',
    icon: 'M13.9 4a1.9 1.9 0 1 0-3.8 0a1.9 1.9 0 1 0 3.8 0M22.9 19a1.9 1.9 0 1 0-3.8 0a1.9 1.9 0 1 0 3.8 0M4.9 19a1.9 1.9 0 1 0-3.8 0a1.9 1.9 0 1 0 3.8 0M12.98 5.63L20.02 17.37M19.1 19L4.9 19M3.98 17.37L11.02 5.63',
    points: 3,
    defaults: { fill: 'rgba(91,140,255,0.14)' },
    shapes: (c) => [{ k: 'poly', pts: c.pts.slice(0, 3), closed: true, fill: c.d.style.fill }],
  },
  {
    type: 'arc',
    label: 'Arc',
    category: 'shapes',
    group: 'Shapes',
    icon: 'M5 18a7.5 7.5 0 0 1 14 0|M3.3 18a1.7 1.7 0 1 0 3.4 0a1.7 1.7 0 1 0 -3.4 0M17.3 18a1.7 1.7 0 1 0 3.4 0a1.7 1.7 0 1 0 -3.4 0M10.6 10.5a1.4 1.4 0 1 0 2.8 0a1.4 1.4 0 1 0 -2.8 0',
    points: 3,
    shapes: (c) => {
      // Arc from p0 to p1 bulging through p2 (circle through three points).
      const [a, b, m] = [c.pts[0]!, c.pts[1]!, c.pts[2]!];
      const d = 2 * (a.x * (b.y - m.y) + b.x * (m.y - a.y) + m.x * (a.y - b.y));
      if (Math.abs(d) < 1e-6) return [seg(a, b)];
      const ux = ((a.x ** 2 + a.y ** 2) * (b.y - m.y) + (b.x ** 2 + b.y ** 2) * (m.y - a.y) + (m.x ** 2 + m.y ** 2) * (a.y - b.y)) / d;
      const uy = ((a.x ** 2 + a.y ** 2) * (m.x - b.x) + (b.x ** 2 + b.y ** 2) * (a.x - m.x) + (m.x ** 2 + m.y ** 2) * (b.x - a.x)) / d;
      const cc = { x: ux, y: uy };
      const r = dist(cc, a);
      const a0 = Math.atan2(a.y - uy, a.x - ux);
      const a1 = Math.atan2(b.y - uy, b.x - ux);
      const am = Math.atan2(m.y - uy, m.x - ux);
      const norm = (v: number): number => ((v % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
      const ccw = !(norm(am - a0) < norm(a1 - a0));
      return [{ k: 'arc', c: cc, r, a0, a1, ccw }];
    },
  },
  {
    type: 'curve',
    label: 'Curve',
    category: 'shapes',
    group: 'Shapes',
    icon: 'M5 18Q12 2 19 18|M3.3 18a1.7 1.7 0 1 0 3.4 0a1.7 1.7 0 1 0 -3.4 0M17.3 18a1.7 1.7 0 1 0 3.4 0a1.7 1.7 0 1 0 -3.4 0',
    points: 3,
    shapes: (c) => {
      const [a, b, k] = [c.pts[0]!, c.pts[1]!, c.pts[2]!];
      return [{ k: 'path', cmds: [['M', a.x, a.y], ['Q', k.x, k.y, b.x, b.y]], hit: sampleQuad(a, k, b) }];
    },
  },
  {
    type: 'double-curve',
    label: 'Double curve',
    category: 'shapes',
    group: 'Shapes',
    icon: 'M3 12C7 2 11 2 12 12s5 10 9 0',
    points: 3,
    shapes: (c) => {
      // S-curve: the control point is mirrored around the midpoint.
      const [a, b, k] = [c.pts[0]!, c.pts[1]!, c.pts[2]!];
      const m = midpoint(a, b);
      const k2 = { x: 2 * m.x - k.x, y: 2 * m.y - k.y };
      return [{ k: 'path', cmds: [['M', a.x, a.y], ['C', k.x, k.y, k2.x, k2.y, b.x, b.y]], hit: sampleCubic(a, k, k2, b) }];
    },
  },
];

// ---- annotation ------------------------------------------------------------------------

function bubble(c: ToolContext, at: P, text: string, tail?: P): Shape[] {
  const size = c.d.style.fontSize;
  const out: Shape[] = [];
  if (tail) out.push(seg(tail, at, { width: 1 }));
  out.push({ k: 'text', x: at.x, y: at.y, text: text || 'Text', align: 'center', baseline: 'middle', bg: c.d.style.fill ?? c.d.style.color, color: c.d.style.textColor, size, pad: 8, radius: 6, bold: c.d.style.bold, italic: c.d.style.italic });
  return out;
}

function pinGlyph(p: P, color: string): Shape {
  const pts: P[] = [];
  for (let k = 0; k <= 24; k++) {
    const a = Math.PI * 0.75 + (k / 24) * Math.PI * 1.5;
    pts.push({ x: p.x + Math.cos(a + Math.PI) * 7, y: p.y - 16 + Math.sin(a + Math.PI) * 7 });
  }
  pts.push(p);
  return { k: 'poly', pts, closed: true, fill: color };
}

/** Gap between a text drawing's anchor (its handle) and the first letter. */
const TEXT_GAP = 9;

export const ANNOTATION_TOOLS: ToolDefinition[] = [
  {
    type: 'text',
    editOnCreate: true,
    label: 'Text',
    category: 'annotation',
    group: 'Text and notes',
    icon: 'M5 7V4.5h14V7M12 4.5v15M9 19.5h6',
    points: 1,
    textEditable: true,
    defaults: { text: 'Text', textColor: '', fontSize: 16 },
    shapes: (c) => [{ k: 'text', x: c.pts[0]!.x + TEXT_GAP, y: c.pts[0]!.y, text: c.d.style.text || 'Text', color: c.d.style.textColor || c.theme.textStrong, size: c.d.style.fontSize, bold: c.d.style.bold, italic: c.d.style.italic, baseline: 'middle', ...(c.d.style.fill ? { bg: c.d.style.fill, pad: 5 } : {}) }],
  },
  {
    type: 'anchored-text',
    editOnCreate: true,
    label: 'Anchored text',
    category: 'annotation',
    group: 'Text and notes',
    icon: 'M4 4h4M4 4v4M7 9h10M12 9v10M10 19h4',
    points: 1,
    textEditable: true,
    defaults: { text: 'Text', textColor: '', fontSize: 16 },
    // Pinned to the screen (fraction of the pane), not to time/price: survives scrolling.
    init: (d, c) => {
      const p = c.toScreen(d.points[0]!);
      d.params['fx'] = (p.x - c.pane.x) / c.pane.w;
      d.params['fy'] = (p.y - c.pane.y) / c.pane.h;
    },
    shapes: (c) => {
      const fx = c.d.params['fx'];
      const fy = c.d.params['fy'];
      const p = typeof fx === 'number' && typeof fy === 'number' && !c.creating ? { x: c.pane.x + fx * c.pane.w, y: c.pane.y + fy * c.pane.h } : c.pts[0]!;
      return [{ k: 'text', x: p.x + TEXT_GAP, y: p.y, text: c.d.style.text || 'Text', color: c.d.style.textColor || c.theme.textStrong, size: c.d.style.fontSize, bold: c.d.style.bold, italic: c.d.style.italic, baseline: 'middle' }];
    },
  },
  {
    type: 'note',
    editOnCreate: true,
    label: 'Note',
    category: 'annotation',
    group: 'Text and notes',
    icon: 'M5 4h14v12l-4 4H5zM15 20v-4h4M8 8h8M8 12h5',
    points: 1,
    textEditable: true,
    defaults: { text: 'Note', fill: '#F2B84B', textColor: '#1B1B1B' },
    shapes: (c) => {
      const p = c.pts[0]!;
      return [{ k: 'circle', c: p, r: 5, fill: c.d.style.fill ?? c.d.style.color }, ...(c.selected || c.creating || c.d.params['open'] !== false ? bubble(c, { x: p.x + 12, y: p.y - 26 }, c.d.style.text, p) : [])];
    },
  },
  {
    type: 'price-note',
    label: 'Price note',
    category: 'annotation',
    group: 'Text and notes',
    icon: 'M4 18l8-8M12 6h8v8h-8z',
    points: 2,
    textEditable: true,
    shapes: (c) => {
      const [a, b] = [c.pts[0]!, c.pts[1]!];
      const t = `${c.d.style.text ? `${c.d.style.text} · ` : ''}${priceText(c, c.d.points[0]!.price)}`;
      return [seg(a, b, { width: 1 }), { k: 'circle', c: a, r: 3, fill: c.d.style.color }, pill(b.x, b.y, t, c.d.style.color, { noHit: false })];
    },
  },
  {
    type: 'pin',
    label: 'Pin',
    category: 'annotation',
    group: 'Text and notes',
    icon: 'M12 21s-6-6.2-6-11a6 6 0 0 1 12 0c0 4.8-6 11-6 11zM12 10h.01',
    points: 1,
    textEditable: true,
    defaults: { color: '#EF4F6B' },
    shapes: (c) => {
      const p = c.pts[0]!;
      return [pinGlyph(p, c.d.style.color), { k: 'circle', c: { x: p.x, y: p.y - 16 }, r: 2.5, fill: '#FFFFFF', noHit: true }, ...(c.selected && c.d.style.text ? bubble(c, { x: p.x, y: p.y - 44 }, c.d.style.text) : [])];
    },
  },
  {
    type: 'table',
    label: 'Table',
    category: 'annotation',
    group: 'Text and notes',
    icon: 'M4 5h16v14H4zM4 10h16M4 15h16M10 5v14',
    points: 1,
    params: { cells: 'Metric | Value\nEntry | 0\nTarget | 0' },
    paramSpecs: [{ key: 'cells', label: 'Cells (columns separated by |, rows by new lines)', kind: 'textarea' }],
    shapes: (c) => {
      const p = c.pts[0]!;
      const rows = String(c.d.params['cells'] ?? '').split('\n').map((r) => r.split('|').map((x) => x.trim()));
      const cols = Math.max(...rows.map((r) => r.length));
      const size = c.d.style.fontSize - 1;
      const cw = Array.from({ length: cols }, (_, j) => Math.max(40, ...rows.map((r) => (r[j] ?? '').length * size * 0.6 + 14)));
      const rh = size * 1.6;
      const out: Shape[] = [{ k: 'rect', x: p.x, y: p.y, w: cw.reduce((a, b) => a + b, 0), h: rh * rows.length, fill: alpha(c.theme.background, 0.92), color: c.d.style.color }];
      let y = p.y;
      rows.forEach((r, i) => {
        let x = p.x;
        r.forEach((cell, j) => {
          out.push(label(x + 7, y + rh / 2, cell, { size, bold: i === 0, color: c.theme.textStrong, noHit: true }));
          x += cw[j]!;
        });
        y += rh;
        if (i < rows.length - 1) out.push(seg({ x: p.x, y }, { x: p.x + cw.reduce((a, b) => a + b, 0), y }, { width: 1, color: alpha(c.theme.text, 0.4), noHit: true }));
      });
      return out;
    },
  },
  {
    type: 'callout',
    editOnCreate: true,
    label: 'Callout',
    category: 'annotation',
    group: 'Text and notes',
    icon: 'M4 5h16v10H10l-5 4v-4H4z',
    points: 2,
    textEditable: true,
    defaults: { text: 'Callout', fill: '#5B8CFF', textColor: '#FFFFFF' },
    shapes: (c) => bubble(c, c.pts[1]!, c.d.style.text, c.pts[0]!),
  },
  {
    type: 'comment',
    editOnCreate: true,
    label: 'Comment',
    category: 'annotation',
    group: 'Text and notes',
    icon: 'M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-7l-5 4v-4a2 2 0 0 1-2-2z',
    points: 1,
    textEditable: true,
    defaults: { text: 'Comment', fill: '#2B3344', textColor: '#F1F4F9' },
    shapes: (c) => {
      const p = c.pts[0]!;
      return [...bubble(c, { x: p.x + 40, y: p.y - 26 }, c.d.style.text), { k: 'poly', pts: [p, { x: p.x + 18, y: p.y - 16 }, { x: p.x + 30, y: p.y - 16 }], closed: true, fill: c.d.style.fill ?? c.d.style.color, noHit: true }];
    },
  },
  {
    type: 'price-label',
    label: 'Price label',
    category: 'annotation',
    group: 'Text and notes',
    icon: 'M3 12l5-6h13v12H8z',
    points: 1,
    shapes: (c) => {
      const p = c.pts[0]!;
      const t = priceText(c, c.d.points[0]!.price);
      const w = t.length * 7 + 14;
      return [{ k: 'poly', pts: [p, { x: p.x + 8, y: p.y - 10 }, { x: p.x + 8 + w, y: p.y - 10 }, { x: p.x + 8 + w, y: p.y + 10 }, { x: p.x + 8, y: p.y + 10 }], closed: true, fill: c.d.style.color }, label(p.x + 14, p.y, t, { color: '#FFFFFF', size: 12, noHit: true })];
    },
  },
  {
    type: 'signpost',
    editOnCreate: true,
    label: 'Signpost',
    category: 'annotation',
    group: 'Text and notes',
    icon: 'M12 21V3M12 5h7l2 3-2 3h-7',
    points: 1,
    textEditable: true,
    defaults: { text: 'Signpost', fill: '#5B8CFF', textColor: '#FFFFFF' },
    shapes: (c) => {
      const p = c.pts[0]!;
      const top = c.pane.y + 30;
      return [seg({ x: p.x, y: top }, p, { width: 1 }), { k: 'circle', c: p, r: 3, fill: c.d.style.color }, ...bubble(c, { x: p.x, y: top }, c.d.style.text)];
    },
  },
  {
    type: 'flag-mark',
    label: 'Flag mark',
    category: 'annotation',
    group: 'Text and notes',
    icon: 'M6 21V4M6 4h12l-3 4 3 4H6',
    points: 1,
    defaults: { color: '#F2A541' },
    shapes: (c) => {
      const p = c.pts[0]!;
      return [seg(p, { x: p.x, y: p.y - 26 }, { width: 1.5 }), { k: 'poly', pts: [{ x: p.x, y: p.y - 26 }, { x: p.x + 16, y: p.y - 26 }, { x: p.x + 11, y: p.y - 20 }, { x: p.x + 16, y: p.y - 14 }, { x: p.x, y: p.y - 14 }], closed: true, fill: c.d.style.color }];
    },
  },
  {
    type: 'image',
    label: 'Image',
    category: 'annotation',
    group: 'Content',
    icon: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15 9h.01',
    points: 2,
    params: { src: '' },
    paramSpecs: [{ key: 'src', label: 'Image (data URL or https URL)', kind: 'text' }],
    shapes: (c) => {
      const r = box(c.pts[0]!, c.pts[1]!);
      const src = String(c.d.params['src'] ?? '');
      return src ? [{ k: 'image', src, ...r }, { k: 'rect', ...r, fill: null, width: 1 }] : [{ k: 'rect', ...r, dash: 'dashed', fill: 'rgba(91,140,255,0.06)' }, label(r.x + r.w / 2, r.y + r.h / 2, 'Choose an image in settings', { align: 'center', size: 12, noHit: true })];
    },
  },
  {
    type: 'post-idea',
    editOnCreate: true,
    label: 'Post idea',
    category: 'annotation',
    group: 'Content',
    icon: 'M5 4h14v16H5zM8 8h8M8 12h8M8 16h5',
    points: 2,
    textEditable: true,
    params: { title: 'Idea', image: '' },
    paramSpecs: [
      { key: 'title', label: 'Title', kind: 'text' },
      { key: 'image', label: 'Image or chart screenshot (data URL)', kind: 'text' },
    ],
    defaults: { text: 'Describe the idea…', fill: 'rgba(16,21,29,0.92)', textColor: '#E6EAF2' },
    shapes: (c) => {
      const r = box(c.pts[0]!, c.pts[1]!);
      const img = String(c.d.params['image'] ?? '');
      const out: Shape[] = [{ k: 'rect', ...r, fill: c.d.style.fill, color: c.d.style.color }, label(r.x + 10, r.y + 16, String(c.d.params['title'] ?? 'Idea'), { size: 14, bold: true, color: c.d.style.textColor, noHit: true })];
      let y = r.y + 32;
      if (img && r.h > 120) {
        const h = Math.min(r.h * 0.5, r.w * 0.56);
        out.push({ k: 'image', src: img, x: r.x + 10, y, w: r.w - 20, h });
        y += h + 8;
      }
      out.push(label(r.x + 10, y, c.d.style.text, { size: c.d.style.fontSize - 1, color: c.d.style.textColor, baseline: 'top', noHit: true }));
      return out;
    },
  },
];

// ---- icons and stickers -------------------------------------------------------------------

export const STICKER_TOOLS: ToolDefinition[] = [
  {
    type: 'emoji',
    label: 'Emoji / sticker',
    category: 'stickers',
    icon: 'M12 20.5a8.5 8.5 0 1 1 0-17 8.5 8.5 0 0 1 0 17zM9 10h.01M15 10h.01M8.5 14a4 4 0 0 0 7 0',
    points: 1,
    params: { emoji: '🚀', size: 28 },
    paramSpecs: [
      { key: 'emoji', label: 'Emoji', kind: 'text' },
      { key: 'size', label: 'Size', kind: 'number', min: 10, max: 120 },
    ],
    shapes: (c) => {
      const p = c.pts[0]!;
      const size = Number(c.d.params['size'] ?? 28);
      return [{ k: 'text', x: p.x, y: p.y, text: String(c.d.params['emoji'] ?? '🙂'), size, align: 'center', baseline: 'middle', color: c.d.style.color }];
    },
  },
];

// ---- cursors (modes, no drawings) -------------------------------------------------------------

const mode = (type: string, label: string, icon: string, m: NonNullable<ToolDefinition['mode']>, group = 'Cursors'): ToolDefinition => ({
  type,
  label,
  category: 'cursors',
  group,
  icon,
  points: 1,
  mode: m,
  shapes: () => [],
});

export const CURSOR_TOOLS: ToolDefinition[] = [
  mode('cursor-cross', 'Cross', 'M12 3v6M12 15v6M3 12h6M15 12h6', 'cursor'),
  mode('cursor-dot', 'Dot', '|M9 12a3 3 0 1 0 6 0a3 3 0 1 0 -6 0', 'dot'),
  mode('cursor-arrow', 'Arrow', 'M6 3l12 9-6 1 3 7-2 1-3-7-4 4z', 'arrow'),
  mode('cursor-laser', 'Demonstration', 'M12 21a9 9 0 1 1 0-18 9 9 0 0 1 0 18zM10 8.5l6 3.5-6 3.5z', 'laser'),
  mode('eraser', 'Eraser', 'M4 16l9-9 6 6-6 6H8zM13 19h7', 'eraser', 'Eraser'),
];
