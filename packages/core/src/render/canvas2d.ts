import type { RectBatch } from './batch';
import type { DrawContext, Fill, LayerId, LineStyle, PathCommand, PolylineStyle, RenderBackend, TextStyle } from './types';

const LAYERS: readonly LayerId[] = ['main', 'drawings', 'overlay'];

class Canvas2DContext implements DrawContext {
  readonly canvas: HTMLCanvasElement;
  readonly ctx: CanvasRenderingContext2D;
  pixelRatio = 1;
  width = 0;
  height = 0;
  private readonly textCache = new Map<string, Map<string, number>>();

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) throw new Error('Canvas 2D context unavailable');
    this.ctx = ctx;
  }

  resize(w: number, h: number, dpr: number): void {
    this.width = w;
    this.height = h;
    this.pixelRatio = dpr;
    const dw = Math.max(1, Math.round(w * dpr));
    const dh = Math.max(1, Math.round(h * dpr));
    if (this.canvas.width !== dw) this.canvas.width = dw;
    if (this.canvas.height !== dh) this.canvas.height = dh;
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    this.resetTransform();
    this.textCache.clear();
  }

  private resetTransform(): void {
    this.ctx.setTransform(this.pixelRatio, 0, 0, this.pixelRatio, 0, 0);
  }

  private fillStyle(fill: Fill): string | CanvasGradient {
    if (typeof fill === 'string') return fill;
    const g = this.ctx.createLinearGradient(fill.x0 ?? 0, fill.y0, fill.x1 ?? 0, fill.y1);
    for (const [o, c] of fill.stops) g.addColorStop(Math.min(1, Math.max(0, o)), c);
    return g;
  }

  private applyLine(style: LineStyle, deviceSpace: boolean): void {
    const c = this.ctx;
    const k = deviceSpace ? this.pixelRatio : 1;
    c.strokeStyle = style.color;
    c.lineWidth = (style.width ?? 1) * k;
    if (style.dash && style.dash.length > 0) c.setLineDash(style.dash.map((d) => d * k));
    else c.setLineDash([]);
  }

  clear(color?: string): void {
    const c = this.ctx;
    c.save();
    c.setTransform(1, 0, 0, 1, 0, 0);
    if (color) {
      c.fillStyle = color;
      c.fillRect(0, 0, this.canvas.width, this.canvas.height);
    } else {
      c.clearRect(0, 0, this.canvas.width, this.canvas.height);
    }
    c.restore();
  }

  save(): void {
    this.ctx.save();
  }
  restore(): void {
    this.ctx.restore();
  }
  clip(x: number, y: number, w: number, h: number): void {
    const c = this.ctx;
    c.beginPath();
    c.rect(x, y, w, h);
    c.clip();
  }
  globalAlpha(alpha: number): void {
    this.ctx.globalAlpha = alpha;
  }

  fillRect(x: number, y: number, w: number, h: number, fill: Fill): void {
    this.ctx.fillStyle = this.fillStyle(fill);
    this.ctx.fillRect(x, y, w, h);
  }

  /** Device coordinate of a crisp line centre for a given CSS coordinate and device width. */
  private crisp(v: number, widthDev: number): number {
    const d = Math.round(v * this.pixelRatio);
    return widthDev % 2 === 1 ? d + 0.5 : d;
  }

  hLine(y: number, x1: number, x2: number, style: LineStyle): void {
    const c = this.ctx;
    const wd = Math.max(1, Math.round((style.width ?? 1) * this.pixelRatio));
    const yd = this.crisp(y, wd);
    c.save();
    c.setTransform(1, 0, 0, 1, 0, 0);
    this.applyLine(style, true);
    c.lineWidth = wd;
    c.beginPath();
    c.moveTo(Math.round(x1 * this.pixelRatio), yd);
    c.lineTo(Math.round(x2 * this.pixelRatio), yd);
    c.stroke();
    c.restore();
  }

  vLine(x: number, y1: number, y2: number, style: LineStyle): void {
    const c = this.ctx;
    const wd = Math.max(1, Math.round((style.width ?? 1) * this.pixelRatio));
    const xd = this.crisp(x, wd);
    c.save();
    c.setTransform(1, 0, 0, 1, 0, 0);
    this.applyLine(style, true);
    c.lineWidth = wd;
    c.beginPath();
    c.moveTo(xd, Math.round(y1 * this.pixelRatio));
    c.lineTo(xd, Math.round(y2 * this.pixelRatio));
    c.stroke();
    c.restore();
  }

  line(x1: number, y1: number, x2: number, y2: number, style: LineStyle): void {
    const c = this.ctx;
    this.applyLine(style, false);
    c.beginPath();
    c.moveTo(x1, y1);
    c.lineTo(x2, y2);
    c.stroke();
    c.setLineDash([]);
  }

  polyline(xs: ArrayLike<number>, ys: ArrayLike<number>, count: number, style: PolylineStyle): void {
    if (count < 1) return;
    const c = this.ctx;
    this.applyLine(style, false);
    c.lineJoin = style.join ?? 'round';
    c.lineCap = style.cap ?? 'round';
    c.beginPath();
    // A NaN point breaks the line (indicator gaps); the next point starts a new segment.
    let pen = false;
    for (let i = 0; i < count; i++) {
      const x = xs[i]!;
      if (Number.isNaN(x)) {
        pen = false;
        continue;
      }
      if (pen) c.lineTo(x, ys[i]!);
      else {
        c.moveTo(x, ys[i]!);
        if (i + 1 >= count || Number.isNaN(xs[i + 1]!)) c.lineTo(x + 0.01, ys[i]!);
        pen = true;
      }
    }
    c.stroke();
    c.setLineDash([]);
  }

  fillArea(xs: ArrayLike<number>, ys: ArrayLike<number>, count: number, baseY: number, fill: Fill): void {
    if (count < 1) return;
    const c = this.ctx;
    c.beginPath();
    c.moveTo(xs[0]!, baseY);
    for (let i = 0; i < count; i++) c.lineTo(xs[i]!, ys[i]!);
    c.lineTo(xs[count - 1]!, baseY);
    c.closePath();
    c.fillStyle = this.fillStyle(fill);
    c.fill();
  }

  fillBetween(xs: ArrayLike<number>, ys1: ArrayLike<number>, ys2: ArrayLike<number>, count: number, fill: Fill): void {
    if (count < 1) return;
    const c = this.ctx;
    c.beginPath();
    c.moveTo(xs[0]!, ys1[0]!);
    for (let i = 1; i < count; i++) c.lineTo(xs[i]!, ys1[i]!);
    for (let i = count - 1; i >= 0; i--) c.lineTo(xs[i]!, ys2[i]!);
    c.closePath();
    c.fillStyle = this.fillStyle(fill);
    c.fill();
  }

  fillRects(batch: RectBatch, color: string): void {
    const n = batch.count;
    if (n === 0) return;
    const c = this.ctx;
    const { x, y, w, h } = batch;
    c.save();
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = color;
    c.beginPath();
    for (let i = 0; i < n; i++) c.rect(x[i]!, y[i]!, w[i]!, h[i]!);
    c.fill();
    c.restore();
  }

  strokeRects(batch: RectBatch, color: string, widthDevicePx = 1): void {
    const n = batch.count;
    if (n === 0) return;
    const c = this.ctx;
    const { x, y, w, h } = batch;
    const half = widthDevicePx / 2;
    c.save();
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.strokeStyle = color;
    c.lineWidth = widthDevicePx;
    c.setLineDash([]);
    c.beginPath();
    for (let i = 0; i < n; i++) {
      c.rect(x[i]! + half, y[i]! + half, Math.max(0, w[i]! - widthDevicePx), Math.max(0, h[i]! - widthDevicePx));
    }
    c.stroke();
    c.restore();
  }

  circles(xs: ArrayLike<number>, ys: ArrayLike<number>, count: number, radius: number, fill: string, stroke?: LineStyle): void {
    if (count < 1) return;
    const c = this.ctx;
    c.beginPath();
    for (let i = 0; i < count; i++) {
      c.moveTo(xs[i]! + radius, ys[i]!);
      c.arc(xs[i]!, ys[i]!, radius, 0, Math.PI * 2);
    }
    c.fillStyle = fill;
    c.fill();
    if (stroke) {
      this.applyLine(stroke, false);
      c.stroke();
    }
  }

  roundRect(x: number, y: number, w: number, h: number, radius: number, fill: Fill | null, stroke?: LineStyle): void {
    const c = this.ctx;
    const r = Math.max(0, Math.min(radius, w / 2, h / 2));
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
    if (fill) {
      c.fillStyle = this.fillStyle(fill);
      c.fill();
    }
    if (stroke) {
      this.applyLine(stroke, false);
      c.stroke();
      c.setLineDash([]);
    }
  }

  path(cmds: readonly PathCommand[], stroke: LineStyle | null, fill?: Fill | null): void {
    const c = this.ctx;
    c.beginPath();
    for (const k of cmds) {
      switch (k[0]) {
        case 'M':
          c.moveTo(k[1], k[2]);
          break;
        case 'L':
          c.lineTo(k[1], k[2]);
          break;
        case 'Q':
          c.quadraticCurveTo(k[1], k[2], k[3], k[4]);
          break;
        case 'C':
          c.bezierCurveTo(k[1], k[2], k[3], k[4], k[5], k[6]);
          break;
        case 'A':
          c.arc(k[1], k[2], Math.max(0, k[3]), k[4], k[5], k[6] ?? false);
          break;
        case 'E':
          c.ellipse(k[1], k[2], Math.max(0, k[3]), Math.max(0, k[4]), k[5], k[6], k[7]);
          break;
        case 'Z':
          c.closePath();
          break;
      }
    }
    if (fill) {
      c.fillStyle = this.fillStyle(fill);
      c.fill();
    }
    if (stroke) {
      this.applyLine(stroke, false);
      c.lineJoin = 'round';
      c.lineCap = 'round';
      c.stroke();
      c.setLineDash([]);
    }
  }

  image(source: CanvasImageSource, x: number, y: number, w: number, h: number): void {
    try {
      this.ctx.drawImage(source, x, y, w, h);
    } catch {
      // Image not decoded yet / tainted: skip this frame.
    }
  }

  text(text: string, x: number, y: number, style: TextStyle): void {
    const c = this.ctx;
    c.font = style.font;
    c.fillStyle = style.color;
    c.textAlign = style.align ?? 'left';
    c.textBaseline = style.baseline ?? 'alphabetic';
    c.fillText(text, x, y);
  }

  measureText(text: string, font: string): number {
    let m = this.textCache.get(font);
    if (!m) {
      m = new Map();
      this.textCache.set(font, m);
    }
    const hit = m.get(text);
    if (hit !== undefined) return hit;
    this.ctx.font = font;
    const w = this.ctx.measureText(text).width;
    if (m.size > 2000) m.clear();
    m.set(text, w);
    return w;
  }
}

/** Layered, high-DPI Canvas 2D backend. */
export class Canvas2DBackend implements RenderBackend {
  readonly kind = 'canvas2d';
  readonly element: HTMLElement;
  pixelRatio = 1;
  private readonly contexts = new Map<LayerId, Canvas2DContext>();

  constructor(parent: HTMLElement) {
    const doc = parent.ownerDocument;
    this.element = doc.createElement('div');
    this.element.style.cssText = 'position:absolute;inset:0;overflow:hidden;';
    for (const id of LAYERS) {
      const canvas = doc.createElement('canvas');
      canvas.dataset['layer'] = id;
      canvas.setAttribute('aria-hidden', 'true');
      canvas.style.cssText = 'position:absolute;left:0;top:0;display:block;pointer-events:none;';
      this.element.appendChild(canvas);
      this.contexts.set(id, new Canvas2DContext(canvas));
    }
    parent.appendChild(this.element);
  }

  resize(widthCss: number, heightCss: number, pixelRatio: number): void {
    this.pixelRatio = pixelRatio;
    for (const c of this.contexts.values()) c.resize(widthCss, heightCss, pixelRatio);
  }

  layer(id: LayerId): DrawContext {
    const c = this.contexts.get(id);
    if (!c) throw new Error(`Unknown layer ${id}`);
    return c;
  }

  snapshot(scale = 1, background?: string): HTMLCanvasElement {
    const first = this.contexts.get('main') as Canvas2DContext;
    const out = first.canvas.ownerDocument.createElement('canvas');
    out.width = Math.round(first.canvas.width * scale);
    out.height = Math.round(first.canvas.height * scale);
    const ctx = out.getContext('2d') as CanvasRenderingContext2D;
    if (background) {
      ctx.fillStyle = background;
      ctx.fillRect(0, 0, out.width, out.height);
    }
    for (const id of LAYERS) {
      const c = this.contexts.get(id) as Canvas2DContext;
      ctx.drawImage(c.canvas, 0, 0, out.width, out.height);
    }
    return out;
  }

  destroy(): void {
    this.element.remove();
    this.contexts.clear();
  }
}
