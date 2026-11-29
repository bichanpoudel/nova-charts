import type { DrawContext, LineStyle, PathCommand } from '@nova-charts/core';
import type { LineDash, P, Shape } from './types';

export const HIT_TOLERANCE = 6;

export function dist(a: P, b: P): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/** Distance from p to segment ab. */
export function distToSegment(p: P, a: P, b: P): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return dist(p, a);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

export function pointInPolygon(p: P, pts: readonly P[]): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i]!;
    const b = pts[j]!;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y + 1e-12) + a.x) inside = !inside;
  }
  return inside;
}

/** Extend segment ab to the rectangle edges (in the requested directions). */
export function extendSegment(a: P, b: P, rect: { x: number; y: number; w: number; h: number }, extendA: boolean, extendB: boolean): [P, P] {
  if (!extendA && !extendB) return [a, b];
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if (dx === 0 && dy === 0) return [a, b];
  // Parametric p = a + t (b - a). Find t range inside the rect.
  let tMin = -Infinity;
  let tMax = Infinity;
  const clip = (p: number, q: number): void => {
    if (p === 0) return;
    const t = q / p;
    if (p < 0) tMin = Math.max(tMin, t);
    else tMax = Math.min(tMax, t);
  };
  clip(-dx, a.x - rect.x);
  clip(dx, rect.x + rect.w - a.x);
  clip(-dy, a.y - rect.y);
  clip(dy, rect.y + rect.h - a.y);
  const t0 = extendA ? Math.min(0, tMin) : 0;
  const t1 = extendB ? Math.max(1, tMax) : 1;
  return [
    { x: a.x + t0 * dx, y: a.y + t0 * dy },
    { x: a.x + t1 * dx, y: a.y + t1 * dy },
  ];
}

export function midpoint(a: P, b: P): P {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

export function lerp(a: P, b: P, t: number): P {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

/** Sample a quadratic / cubic Bezier for hit-testing. */
export function sampleQuad(a: P, c: P, b: P, n = 24): P[] {
  const out: P[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const u = 1 - t;
    out.push({ x: u * u * a.x + 2 * u * t * c.x + t * t * b.x, y: u * u * a.y + 2 * u * t * c.y + t * t * b.y });
  }
  return out;
}

export function sampleCubic(a: P, c1: P, c2: P, b: P, n = 32): P[] {
  const out: P[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const u = 1 - t;
    out.push({
      x: u * u * u * a.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * b.x,
      y: u * u * u * a.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * b.y,
    });
  }
  return out;
}

export function polylineCmds(pts: readonly P[], closed = false): PathCommand[] {
  const cmds: PathCommand[] = [];
  pts.forEach((p, i) => cmds.push(i === 0 ? ['M', p.x, p.y] : ['L', p.x, p.y]));
  if (closed) cmds.push(['Z']);
  return cmds;
}

/** Smooth a freehand stroke with quadratic midpoints. */
export function smoothCmds(pts: readonly P[]): PathCommand[] {
  if (pts.length < 3) return polylineCmds(pts);
  const cmds: PathCommand[] = [['M', pts[0]!.x, pts[0]!.y]];
  for (let i = 1; i < pts.length - 1; i++) {
    const m = midpoint(pts[i]!, pts[i + 1]!);
    cmds.push(['Q', pts[i]!.x, pts[i]!.y, m.x, m.y]);
  }
  const last = pts[pts.length - 1]!;
  cmds.push(['L', last.x, last.y]);
  return cmds;
}

export function dashArray(d: LineDash | undefined, width: number): number[] | undefined {
  if (d === 'dashed') return [6 * Math.max(1, width / 1.5), 4 * Math.max(1, width / 1.5)];
  if (d === 'dotted') return [1.2 * width, 3 * width];
  return undefined;
}

export interface RenderDefaults {
  color: string;
  width: number;
  dash: LineDash;
  textColor: string;
  fontFamily: string;
  fontSize: number;
  bold: boolean;
  italic: boolean;
  /** Pane rect for extended lines. */
  rect: { x: number; y: number; w: number; h: number };
  /** Highlight (hovered / selected). */
  emphasis: boolean;
}

const imageCache = new Map<string, HTMLImageElement>();
function getImage(src: string, onLoad: () => void): HTMLImageElement | null {
  // Only inline images: remote URLs could track viewers or taint chart snapshots.
  if (!/^(data:image\/(png|jpe?g|gif|webp);base64,|blob:)/.test(src)) return null;
  let img = imageCache.get(src);
  if (!img) {
    if (typeof Image === 'undefined') return null;
    if (imageCache.size > 64) imageCache.clear();
    img = new Image();
    img.onload = onLoad;
    img.src = src;
    imageCache.set(src, img);
  }
  return img.complete && img.naturalWidth > 0 ? img : null;
}

function strokeOf(s: { color?: string; width?: number; dash?: LineDash }, d: RenderDefaults): LineStyle {
  const width = (s.width ?? d.width) + (d.emphasis ? 0.5 : 0);
  const dash = dashArray(s.dash ?? d.dash, width);
  return { color: s.color ?? d.color, width, ...(dash ? { dash } : {}) };
}

function arrowHead(ctx: DrawContext, from: P, to: P, style: LineStyle): void {
  const ang = Math.atan2(to.y - from.y, to.x - from.x);
  const len = 8 + (style.width ?? 1) * 2;
  const a1 = ang + Math.PI - 0.45;
  const a2 = ang + Math.PI + 0.45;
  ctx.path(
    [
      ['M', to.x + Math.cos(a1) * len, to.y + Math.sin(a1) * len],
      ['L', to.x, to.y],
      ['L', to.x + Math.cos(a2) * len, to.y + Math.sin(a2) * len],
    ],
    { color: style.color, width: style.width ?? 1 },
  );
}

/** Text box metrics (for hit testing and background). */
export function textBox(ctx: DrawContext, s: Extract<Shape, { k: 'text' }>, d: RenderDefaults): { x: number; y: number; w: number; h: number; font: string } {
  const size = s.size ?? d.fontSize;
  const font = `${s.italic ?? d.italic ? 'italic ' : ''}${s.bold ?? d.bold ? '600 ' : ''}${size}px ${d.fontFamily}`;
  const lines = s.text.split('\n');
  const w = Math.max(...lines.map((l) => ctx.measureText(l, font)));
  const lh = size * 1.3;
  const h = lh * lines.length;
  const pad = s.pad ?? (s.bg ? 4 : 0);
  const align = s.align ?? 'left';
  const baseline = s.baseline ?? 'middle';
  let x = s.x;
  if (align === 'center') x -= w / 2;
  else if (align === 'right' || align === 'end') x -= w;
  let y = s.y;
  if (baseline === 'middle') y -= h / 2;
  else if (baseline === 'bottom' || baseline === 'alphabetic') y -= h;
  return { x: x - pad, y: y - pad, w: w + pad * 2, h: h + pad * 2, font };
}

export function renderShapes(ctx: DrawContext, shapes: readonly Shape[], d: RenderDefaults, requestRedraw: () => void): void {
  for (const s of shapes) {
    switch (s.k) {
      case 'line': {
        const [a, b] = extendSegment(s.a, s.b, d.rect, !!s.extendA, !!s.extendB);
        const st = strokeOf(s, d);
        ctx.line(a.x, a.y, b.x, b.y, st);
        if (s.arrowB) arrowHead(ctx, s.a, s.b, st);
        if (s.arrowA) arrowHead(ctx, s.b, s.a, st);
        break;
      }
      case 'poly':
        if (s.pts.length < 2) break;
        ctx.path(polylineCmds(s.pts, s.closed), s.stroke === false ? null : strokeOf(s, d), s.fill ?? null);
        break;
      case 'rect':
        ctx.path(
          [['M', s.x, s.y], ['L', s.x + s.w, s.y], ['L', s.x + s.w, s.y + s.h], ['L', s.x, s.y + s.h], ['Z']],
          s.stroke === false ? null : strokeOf(s, d),
          s.fill ?? null,
        );
        break;
      case 'circle':
        ctx.path([['A', s.c.x, s.c.y, s.r, 0, Math.PI * 2]], s.stroke === false ? null : strokeOf(s, d), s.fill ?? null);
        break;
      case 'ellipse':
        ctx.path([['E', s.c.x, s.c.y, s.rx, s.ry, s.rot ?? 0, 0, Math.PI * 2]], s.stroke === false ? null : strokeOf(s, d), s.fill ?? null);
        break;
      case 'arc':
        ctx.path([['A', s.c.x, s.c.y, s.r, s.a0, s.a1, s.ccw]], strokeOf(s, d));
        break;
      case 'path':
        ctx.path(s.closed ? [...s.cmds, ['Z']] : s.cmds, s.stroke === false ? null : strokeOf(s, d), s.fill ?? null);
        break;
      case 'text': {
        if (!s.text) break;
        const box = textBox(ctx, s, d);
        if (s.bg || s.border) ctx.roundRect(box.x, box.y, box.w, box.h, s.radius ?? 3, s.bg ?? null, s.border ? { color: s.border, width: 1 } : undefined);
        const size = s.size ?? d.fontSize;
        const lines = s.text.split('\n');
        const pad = s.pad ?? (s.bg ? 4 : 0);
        const align = s.align ?? 'left';
        const tx = align === 'center' ? box.x + box.w / 2 : align === 'right' || align === 'end' ? box.x + box.w - pad : box.x + pad;
        lines.forEach((line, i) => {
          ctx.text(line, tx, box.y + pad + size * 1.3 * (i + 0.5), { color: s.color ?? d.textColor, font: box.font, align, baseline: 'middle' });
        });
        break;
      }
      case 'image': {
        const img = getImage(s.src, requestRedraw);
        if (img) ctx.image(img, s.x, s.y, s.w, s.h);
        else ctx.roundRect(s.x, s.y, s.w, s.h, 4, null, { color: d.color, width: 1, dash: [4, 4] });
        break;
      }
    }
  }
}

/** True when p hits any (hit-testable) shape. */
export function hitShapes(ctx: DrawContext, shapes: readonly Shape[], p: P, d: RenderDefaults, tol = HIT_TOLERANCE): boolean {
  for (const s of shapes) {
    if ('noHit' in s && s.noHit) continue;
    switch (s.k) {
      case 'line': {
        const [a, b] = extendSegment(s.a, s.b, d.rect, !!s.extendA, !!s.extendB);
        if (distToSegment(p, a, b) <= tol) return true;
        break;
      }
      case 'poly': {
        if (s.fill && s.closed && pointInPolygon(p, s.pts)) return true;
        const n = s.pts.length;
        for (let i = 0; i < n - 1 + (s.closed ? 1 : 0); i++) if (distToSegment(p, s.pts[i]!, s.pts[(i + 1) % n]!) <= tol) return true;
        break;
      }
      case 'rect': {
        const inside = p.x >= s.x && p.x <= s.x + s.w && p.y >= s.y && p.y <= s.y + s.h;
        if (s.fill && inside) return true;
        const pts = [
          { x: s.x, y: s.y },
          { x: s.x + s.w, y: s.y },
          { x: s.x + s.w, y: s.y + s.h },
          { x: s.x, y: s.y + s.h },
        ];
        for (let i = 0; i < 4; i++) if (distToSegment(p, pts[i]!, pts[(i + 1) % 4]!) <= tol) return true;
        break;
      }
      case 'circle': {
        const r = dist(p, s.c);
        if (Math.abs(r - s.r) <= tol || (s.fill && r <= s.r)) return true;
        break;
      }
      case 'ellipse': {
        const rot = -(s.rot ?? 0);
        const dx = p.x - s.c.x;
        const dy = p.y - s.c.y;
        const x = dx * Math.cos(rot) - dy * Math.sin(rot);
        const y = dx * Math.sin(rot) + dy * Math.cos(rot);
        const v = Math.sqrt((x * x) / (s.rx * s.rx + 1e-9) + (y * y) / (s.ry * s.ry + 1e-9));
        const scale = Math.min(s.rx, s.ry) || 1;
        if (Math.abs(v - 1) * scale <= tol || (s.fill && v <= 1)) return true;
        break;
      }
      case 'arc': {
        const r = dist(p, s.c);
        if (Math.abs(r - s.r) > tol) break;
        let a = Math.atan2(p.y - s.c.y, p.x - s.c.x);
        let a0 = s.a0;
        let a1 = s.a1;
        if (s.ccw) [a0, a1] = [a1, a0];
        const norm = (v: number): number => ((v % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
        a = norm(a - a0);
        if (a <= norm(a1 - a0) + 1e-6) return true;
        break;
      }
      case 'path': {
        if (s.fill && s.closed && pointInPolygon(p, s.hit)) return true;
        for (let i = 0; i < s.hit.length - 1; i++) if (distToSegment(p, s.hit[i]!, s.hit[i + 1]!) <= tol + ((s.width ?? d.width) > 6 ? (s.width ?? d.width) / 2 : 0)) return true;
        break;
      }
      case 'text': {
        if (!s.text) break;
        const b = textBox(ctx, s, d);
        if (p.x >= b.x - 2 && p.x <= b.x + b.w + 2 && p.y >= b.y - 2 && p.y <= b.y + b.h + 2) return true;
        break;
      }
      case 'image':
        if (p.x >= s.x && p.x <= s.x + s.w && p.y >= s.y && p.y <= s.y + s.h) return true;
        break;
    }
  }
  return false;
}

/** Axis-aligned bounds of shapes (for box selection and the floating toolbar). */
export function shapesBounds(ctx: DrawContext, shapes: readonly Shape[], d: RenderDefaults): { x: number; y: number; w: number; h: number } | null {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  const add = (x: number, y: number): void => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  };
  for (const s of shapes) {
    switch (s.k) {
      case 'line':
        add(s.a.x, s.a.y);
        add(s.b.x, s.b.y);
        break;
      case 'poly':
        s.pts.forEach((p) => add(p.x, p.y));
        break;
      case 'rect':
      case 'image':
        add(s.x, s.y);
        add(s.x + s.w, s.y + s.h);
        break;
      case 'circle':
      case 'arc':
        add(s.c.x - s.r, s.c.y - s.r);
        add(s.c.x + s.r, s.c.y + s.r);
        break;
      case 'ellipse':
        add(s.c.x - s.rx, s.c.y - s.ry);
        add(s.c.x + s.rx, s.c.y + s.ry);
        break;
      case 'path':
        s.hit.forEach((p) => add(p.x, p.y));
        break;
      case 'text': {
        if (!s.text) break;
        const b = textBox(ctx, s, d);
        add(b.x, b.y);
        add(b.x + b.w, b.y + b.h);
        break;
      }
    }
  }
  return x0 <= x1 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
}

/** Angle-constrain b around a to multiples of 45° (Shift while drawing). */
export function constrainAngle(a: P, b: P): P {
  const ang = Math.atan2(b.y - a.y, b.x - a.x);
  const step = Math.PI / 4;
  const snapped = Math.round(ang / step) * step;
  const r = dist(a, b);
  return { x: a.x + Math.cos(snapped) * r, y: a.y + Math.sin(snapped) * r };
}
