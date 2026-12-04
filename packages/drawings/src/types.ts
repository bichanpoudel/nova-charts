import type { BarStore, Chart, ChartTheme, DrawContext, PathCommand } from '@nova-charts/core';

/** A point in chart space: UTC ms time (may lie between bars or in the future) and price. */
export interface Anchor {
  time: number;
  price: number;
}

export type LineDash = 'solid' | 'dashed' | 'dotted';

export interface Level {
  value: number;
  color: string;
  visible: boolean;
}

export interface DrawingStyle {
  color: string;
  width: number;
  dash: LineDash;
  /** Fill colour (CSS, usually with alpha) or null for none. */
  fill: string | null;
  text: string;
  /** Text colour; empty string follows the active theme. */
  textColor: string;
  fontSize: number;
  bold: boolean;
  italic: boolean;
  extendLeft: boolean;
  extendRight: boolean;
  /** Show price / percent / value labels where the tool supports them. */
  showLabels: boolean;
  /** Fibonacci / Gann / pitchfork levels. */
  levels: Level[];
}

export type ParamValue = number | string | boolean;

/** Which interval units a drawing is visible on. */
export type IntervalUnitKey = 'ticks' | 'seconds' | 'minutes' | 'hours' | 'days' | 'weeks' | 'months';

export interface Drawing {
  id: string;
  type: string;
  points: Anchor[];
  style: DrawingStyle;
  /** Tool-specific parameters (e.g. stop/target, emoji, table cells, image data). */
  params: Record<string, ParamValue>;
  locked: boolean;
  hidden: boolean;
  /** Display name in the object tree. */
  name?: string;
  /** Stacking order; higher draws on top. */
  z: number;
  /** Group id (object tree folders, move together). */
  group?: string;
  /** Interval units the drawing is shown on; undefined = all. */
  visibleOn?: IntervalUnitKey[];
  paneIndex: number;
  createdAt: number;
}

/** Screen point (chart CSS px). */
export interface P {
  x: number;
  y: number;
}

interface StrokeProps {
  color?: string;
  width?: number;
  dash?: LineDash;
  /** Excluded from hit testing (decorations). */
  noHit?: boolean;
}

/** Declarative geometry. The framework draws and hit-tests these. */
export type Shape =
  | ({ k: 'line'; a: P; b: P; extendA?: boolean; extendB?: boolean; arrowB?: boolean; arrowA?: boolean } & StrokeProps)
  | ({ k: 'poly'; pts: P[]; closed?: boolean; fill?: string | null; stroke?: boolean } & StrokeProps)
  | ({ k: 'rect'; x: number; y: number; w: number; h: number; fill?: string | null; stroke?: boolean } & StrokeProps)
  | ({ k: 'circle'; c: P; r: number; fill?: string | null; stroke?: boolean } & StrokeProps)
  | ({ k: 'ellipse'; c: P; rx: number; ry: number; rot?: number; fill?: string | null; stroke?: boolean } & StrokeProps)
  | ({ k: 'arc'; c: P; r: number; a0: number; a1: number; ccw?: boolean } & StrokeProps)
  | ({ k: 'path'; cmds: PathCommand[]; hit: P[]; fill?: string | null; stroke?: boolean; closed?: boolean } & StrokeProps)
  | {
      k: 'text';
      x: number;
      y: number;
      text: string;
      align?: CanvasTextAlign;
      baseline?: CanvasTextBaseline;
      color?: string;
      bg?: string | null;
      border?: string | null;
      size?: number;
      bold?: boolean;
      italic?: boolean;
      pad?: number;
      noHit?: boolean;
      /** Rounded radius of the background. */
      radius?: number;
    }
  | { k: 'image'; src: string; x: number; y: number; w: number; h: number };

/** Read access to the main series bars for data-aware tools (regression, VWAP, profiles). */
export interface BarData {
  store: BarStore | null;
  /** First index with time >= t (clamped). */
  indexAtOrAfter(t: number): number;
  /** Last index with time <= t (clamped). */
  indexAtOrBefore(t: number): number;
  /** Current interval in ms. */
  intervalMs: number;
  precision: number;
}

export interface ToolContext {
  d: Drawing;
  /** Screen points of the anchors (missing anchors during creation duplicate the last). */
  pts: P[];
  /** Pane rectangle (chart CSS px). */
  pane: { x: number; y: number; w: number; h: number };
  chart: Chart;
  theme: ChartTheme;
  data: BarData;
  selected: boolean;
  /** True while the drawing is being created. */
  creating: boolean;
  toScreen(a: Anchor): P;
  toAnchor(p: P): Anchor;
  formatPrice(price: number): string;
}

export type ToolCategoryId =
  | 'cursors'
  | 'lines'
  | 'fib'
  | 'patterns'
  | 'forecast'
  | 'measure'
  | 'shapes'
  | 'annotation'
  | 'stickers'
  | 'smart';

export interface ParamSpec {
  key: string;
  label: string;
  kind: 'number' | 'text' | 'boolean' | 'select' | 'textarea' | 'color';
  options?: Array<{ value: string; label: string }>;
  min?: number;
  max?: number;
  step?: number;
}

export interface ToolDefinition {
  type: string;
  label: string;
  category: ToolCategoryId;
  /** Sub-heading inside the category fly-out. */
  group?: string;
  /**
   * Icon on a 24px grid: SVG path data for the outline, optionally followed by `|` and path data
   * drawn filled (anchor dots, candle bodies), and `|` and path data drawn as a soft tint (zones).
   */
  icon: string;
  shortcut?: string;
  /** Names of the anchors in the settings dialog (default "Point 1", "Point 2"…). */
  pointLabels?: string[];
  /** Anchors to place: a count, 'free' (freehand stroke) or 'multi' (until double-click / Enter). */
  points: number | 'free' | 'multi';
  /** Default style and params. */
  defaults?: Partial<DrawingStyle>;
  params?: Record<string, ParamValue>;
  paramSpecs?: ParamSpec[];
  /** Stays armed after each drawing and leaves it unselected (brushes: draw several strokes in a row). */
  sticky?: boolean;
  /** Double-click edits `style.text`. */
  textEditable?: boolean;
  /** Open the text editor right after creation (text, notes, callouts…). */
  editOnCreate?: boolean;
  /** Fix anchors during creation (e.g. square boxes, horizontal-only). */
  constrain?(points: Anchor[], index: number, ctx: Pick<ToolContext, 'toScreen' | 'toAnchor'>): void;
  /** Fill params at creation (e.g. default stop/target). */
  init?(d: Drawing, ctx: ToolContext): void;
  /** Geometry to draw and hit-test. */
  shapes(ctx: ToolContext): Shape[];
  /**
   * Custom edit handles (default: one per anchor). Each returns its screen position and how
   * dragging it to `to` changes the anchors (given the anchors at drag start).
   */
  handles?(d: Drawing, toScreen: (a: Anchor) => P): ToolHandle[];
  /** Mode tools (cursors, eraser) create no drawings. */
  mode?: 'cursor' | 'eraser' | 'laser' | 'dot' | 'arrow';
}

export interface ToolHandle {
  p: P;
  drag(orig: Anchor[], to: Anchor): Anchor[];
  shape?: 'circle' | 'square';
  /** CSS cursor on hover and while dragging (e.g. 'ns-resize' for a handle that only moves a price). */
  cursor?: string;
}

export interface ToolCategory {
  id: ToolCategoryId;
  label: string;
  icon: string;
}

export const CATEGORIES: readonly ToolCategory[] = [
  { id: 'cursors', label: 'Cursors', icon: 'M12 3v6M12 15v6M3 12h6M15 12h6M12 12h.01' },
  { id: 'lines', label: 'Trend line tools', icon: 'M7 18a2 2 0 1 1-4 0a2 2 0 1 1 4 0M21 6a2 2 0 1 1-4 0a2 2 0 1 1 4 0M6.6 16.8L17.4 7.2' },
  { id: 'fib', label: 'Fibonacci and Gann', icon: 'M4 5h16M4 9.5h16M4 14h16M4 19h16M6 19L18 5' },
  { id: 'patterns', label: 'Patterns', icon: 'M3 17l4-9 4 6 4-9 6 11' },
  { id: 'forecast', label: 'Forecasting and measurement', icon: 'M4 5h16v14H4zM4 12.5h16M12 10.2V6.8M10 8.6 12 6.8l2 1.8||M4 5h16v7.5H4z' },
  { id: 'shapes', label: 'Brushes, arrows and shapes', icon: 'M18.5 3.5l2 2-9 9-2-2zM9 13.5c-2.2 0-3.5 1.6-3.5 3.5 0 1.6-1.5 3-1.5 3s3.8.4 5.4-1.2c1-1 1.6-2.3 1.6-3.3' },
  { id: 'annotation', label: 'Text and notes', icon: 'M5 7V4.5h14V7M12 4.5v15M9 19.5h6' },
  { id: 'stickers', label: 'Icons and stickers', icon: 'M12 20.5a8.5 8.5 0 1 1 0-17 8.5 8.5 0 0 1 0 17zM9 10h.01M15 10h.01M8.5 14a4 4 0 0 0 7 0' },
  { id: 'smart', label: 'Risk and reward calculators', icon: 'M12 3l1.8 4.7L18.5 9l-4.7 1.8L12 15.5l-1.8-4.7L5.5 9l4.7-1.3zM18 15l.9 2.1L21 18l-2.1.9L18 21l-.9-2.1L15 18l2.1-.9z' },
];

export const DEFAULT_STYLE: DrawingStyle = {
  color: '#8B7CFF',
  width: 1.5,
  dash: 'solid',
  fill: null,
  text: '',
  textColor: '', // empty = follow the theme (textStrong)
  fontSize: 14,
  bold: false,
  italic: false,
  extendLeft: false,
  extendRight: false,
  showLabels: true,
  levels: [],
};

export type DrawContextLike = DrawContext;
