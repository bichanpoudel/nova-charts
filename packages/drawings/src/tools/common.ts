import { formatPrice } from '@nova-charts/core';
import { measureText } from '../manager';
import type { Anchor, Level, P, Shape, ToolContext } from '../types';

export const FIB_COLORS = ['#8C93A3', '#F2545B', '#F2A541', '#4CC38A', '#3FB6D9', '#5B8CFF', '#8C93A3', '#A26BF2', '#F2545B', '#E26BD8', '#F2A541'];

export function levels(values: number[], colors = FIB_COLORS): Level[] {
  return values.map((value, i) => ({ value, color: colors[i % colors.length]!, visible: true }));
}

export const FIB_RETRACEMENT = levels([0, 0.236, 0.382, 0.5, 0.618, 0.786, 1, 1.618, 2.618, 3.618, 4.236]);
export const FIB_EXTENSION = levels([0, 0.382, 0.618, 1, 1.272, 1.618, 2, 2.618, 3.618]);
export const FIB_TIME = levels([0, 1, 2, 3, 5, 8, 13, 21, 34, 55, 89]);
export const FIB_CIRCLES = levels([0.236, 0.382, 0.5, 0.618, 0.786, 1, 1.618, 2.618]);
export const GANN_BOX = levels([0, 0.25, 0.382, 0.5, 0.618, 0.75, 1]);

/** rgba() from a hex colour. */
export function alpha(hex: string, a: number): string {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) return hex;
  const n = parseInt(m[1]!, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

export const visibleLevels = (c: ToolContext): Level[] => c.d.style.levels.filter((l) => l.visible);

export function seg(a: P, b: P, extra: Partial<Extract<Shape, { k: 'line' }>> = {}): Shape {
  return { k: 'line', a, b, ...extra };
}

export function label(x: number, y: number, text: string, extra: Partial<Extract<Shape, { k: 'text' }>> = {}): Shape {
  return { k: 'text', x, y, text, ...extra };
}

/** A pill label with background colour (for prices, measurements). */
export function pill(x: number, y: number, text: string, bg: string, extra: Partial<Extract<Shape, { k: 'text' }>> = {}): Shape {
  return { k: 'text', x, y, text, bg, color: '#FFFFFF', size: 11, pad: 4, align: 'center', baseline: 'middle', radius: 3, noHit: true, ...extra };
}

/** Text the user typed (style.text) next to a point. */
export function userText(c: ToolContext, p: P, extra: Partial<Extract<Shape, { k: 'text' }>> = {}): Shape[] {
  if (!c.d.style.text) return [];
  return [{ k: 'text', x: p.x, y: p.y, text: c.d.style.text, color: c.d.style.textColor, size: c.d.style.fontSize, bold: c.d.style.bold, italic: c.d.style.italic, align: 'center', baseline: 'bottom', ...extra }];
}

export function measure(c: ToolContext, a: Anchor, b: Anchor): string {
  return measureText(c.chart, a, b);
}

export function priceText(c: ToolContext, price: number): string {
  return formatPrice(price, c.data.precision);
}

/** Price at a fractional position between two anchors' prices (levels). */
export function levelPrice(a: Anchor, b: Anchor, v: number): number {
  return b.price + (a.price - b.price) * v;
}

/** Signed angle (degrees, up = positive) of a screen segment. */
export function angleDeg(a: P, b: P): number {
  return (Math.atan2(a.y - b.y, b.x - a.x) * 180) / Math.PI;
}

/** Point on the line through a (direction d) at a given x. */
export function atX(a: P, b: P, x: number): P {
  const dx = b.x - a.x;
  if (Math.abs(dx) < 1e-9) return { x, y: b.y };
  return { x, y: a.y + ((b.y - a.y) * (x - a.x)) / dx };
}
