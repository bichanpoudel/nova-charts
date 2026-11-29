import type { RectBatch } from './batch';

export interface LineStyle {
  color: string;
  /** CSS px. Default 1. */
  width?: number;
  /** Dash pattern in CSS px. */
  dash?: readonly number[];
}

export interface PolylineStyle extends LineStyle {
  join?: CanvasLineJoin;
  cap?: CanvasLineCap;
}

export interface TextStyle {
  color: string;
  font: string;
  align?: CanvasTextAlign;
  baseline?: CanvasTextBaseline;
}

export interface LinearGradientFill {
  type: 'linear';
  x0?: number;
  y0: number;
  x1?: number;
  y1: number;
  stops: ReadonlyArray<readonly [offset: number, color: string]>;
}

export type Fill = string | LinearGradientFill;

/**
 * Backend-agnostic drawing surface for one layer. All coordinates are CSS px
 * unless stated otherwise; RectBatch coordinates are device px.
 */
export interface DrawContext {
  readonly pixelRatio: number;
  /** CSS px. */
  readonly width: number;
  readonly height: number;
  /** Clear to transparent, or fill with a colour. */
  clear(color?: string): void;
  save(): void;
  restore(): void;
  clip(x: number, y: number, w: number, h: number): void;
  globalAlpha(alpha: number): void;
  fillRect(x: number, y: number, w: number, h: number, fill: Fill): void;
  /** Crisp horizontal line. */
  hLine(y: number, x1: number, x2: number, style: LineStyle): void;
  /** Crisp vertical line. */
  vLine(x: number, y1: number, y2: number, style: LineStyle): void;
  line(x1: number, y1: number, x2: number, y2: number, style: LineStyle): void;
  polyline(xs: ArrayLike<number>, ys: ArrayLike<number>, count: number, style: PolylineStyle): void;
  /** Fill the polygon formed by the polyline and a horizontal baseline. */
  fillArea(xs: ArrayLike<number>, ys: ArrayLike<number>, count: number, baseY: number, fill: Fill): void;
  /** Fill the band between two polylines sharing x coordinates. */
  fillBetween(xs: ArrayLike<number>, ys1: ArrayLike<number>, ys2: ArrayLike<number>, count: number, fill: Fill): void;
  /** Fill a batch of device-pixel rectangles with one colour. */
  fillRects(batch: RectBatch, color: string): void;
  /** Outline a batch of device-pixel rectangles (1 device px, inside). */
  strokeRects(batch: RectBatch, color: string, widthDevicePx?: number): void;
  circles(xs: ArrayLike<number>, ys: ArrayLike<number>, count: number, radius: number, fill: string, stroke?: LineStyle): void;
  roundRect(x: number, y: number, w: number, h: number, radius: number, fill: Fill | null, stroke?: LineStyle): void;
  /** Stroke and/or fill an arbitrary path. */
  path(cmds: readonly PathCommand[], stroke: LineStyle | null, fill?: Fill | null): void;
  /** Draw an image (e.g. an image annotation). */
  image(source: CanvasImageSource, x: number, y: number, w: number, h: number): void;
  text(text: string, x: number, y: number, style: TextStyle): void;
  measureText(text: string, font: string): number;
}

export type LayerId = 'main' | 'drawings' | 'overlay';

/** Path commands for free-form shapes (CSS px). */
export type PathCommand =
  | ['M', number, number]
  | ['L', number, number]
  | ['Q', number, number, number, number]
  | ['C', number, number, number, number, number, number]
  /** Arc: centre, radius, start and end angle (radians), anticlockwise. */
  | ['A', number, number, number, number, number, boolean?]
  /** Ellipse: centre, radii, rotation, start, end. */
  | ['E', number, number, number, number, number, number, number]
  | ['Z'];

/**
 * A rendering backend owns the layered surfaces. Canvas2DBackend is the
 * default; a WebGL backend can implement the same interface.
 */
export interface RenderBackend {
  readonly kind: string;
  /** Element containing the stacked layer surfaces. */
  readonly element: HTMLElement;
  readonly pixelRatio: number;
  resize(widthCss: number, heightCss: number, pixelRatio: number): void;
  /** Begin drawing on a layer. */
  layer(id: LayerId): DrawContext;
  /** Composite all layers into one canvas at device resolution (optionally upscaled). */
  snapshot(scale?: number, background?: string): HTMLCanvasElement;
  destroy(): void;
}
