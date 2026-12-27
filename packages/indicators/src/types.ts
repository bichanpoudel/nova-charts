import type { BarColumns } from '@nova-charts/core';

export type InputValue = number | string | boolean;
export type Inputs = Record<string, InputValue>;

export type IndicatorCategory = 'moving-averages' | 'trend' | 'oscillators' | 'momentum' | 'volatility' | 'volume' | 'bands' | 'statistics' | 'scripts' | 'other';

export const CATEGORY_LABEL: Record<IndicatorCategory, string> = {
  'moving-averages': 'Moving averages',
  trend: 'Trend',
  oscillators: 'Oscillators',
  momentum: 'Momentum',
  volatility: 'Volatility',
  volume: 'Volume',
  bands: 'Bands and channels',
  statistics: 'Statistics',
  scripts: 'Papaya scripts',
  other: 'Other',
};

export interface InputSpec {
  key: string;
  label: string;
  kind: 'int' | 'float' | 'source' | 'bool' | 'select';
  default: InputValue;
  min?: number;
  max?: number;
  step?: number;
  options?: readonly string[];
}

export type PlotKind = 'line' | 'histogram' | 'area' | 'step' | 'columns';

export interface PlotSpec {
  key: string;
  title: string;
  kind: PlotKind;
  color: string;
  /** Second colour (histogram negatives). */
  color2?: string;
  width?: number;
}

export interface LevelSpec {
  value: number;
  color?: string;
}

/** Bars handed to `compute`: the chart's columns plus the interval. */
export interface IndicatorBars extends BarColumns {
  intervalMs: number;
}

/** Shade between two plots (by key) or a plot and a constant. `colorDown` is used where a < b. */
export interface FillSpec {
  a: string | number;
  b: string | number;
  color: string;
  colorDown?: string;
}

export type MarkShape = 'triangleup' | 'triangledown' | 'arrowup' | 'arrowdown' | 'circle' | 'cross' | 'xcross' | 'diamond' | 'square' | 'flag' | 'labelup' | 'labeldown' | 'char';

/** A marker on one bar (signals, pivots, script plotshape/plotchar). */
export interface IndicatorMark {
  index: number;
  /** above/below the bar, at `price`, or pinned to the pane top/bottom. */
  at: 'above' | 'below' | 'price' | 'top' | 'bottom';
  price?: number;
  shape: MarkShape;
  color: string;
  text?: string;
  /** Glyph for shape 'char'. */
  char?: string;
  /** 'tiny' | 'small' | 'normal' | 'large' | 'huge' as px (default 8). */
  size?: number;
}

/** Rich result: plots plus per-bar colours, markers, background and extra fills. */
export interface IndicatorOutput {
  plots: Float64Array[];
  /** Per plot: a colour per bar (null = default colour), or null when the plot has one colour. */
  colors?: Array<Array<string | null> | null>;
  marks?: IndicatorMark[];
  /** Pane background colour per bar. */
  background?: Array<string | null> | null;
  fills?: FillSpec[];
  /** Level values known only after computing (script hlines). */
  levels?: number[];
}

export interface IndicatorDefinition {
  id: string;
  name: string;
  /** Legend label prefix, e.g. "RSI". */
  short: string;
  category: IndicatorCategory;
  /** Drawn on the price pane (true) or in its own pane (false). */
  overlay: boolean;
  description?: string;
  inputs: InputSpec[];
  plots: PlotSpec[];
  levels?: LevelSpec[];
  fills?: FillSpec[];
  /**
   * Live ticks may continue the previous run instead of starting over. Set it only when `compute`
   * calls the same `ta` functions in the same order on every run, does all per-bar work through
   * them (`ta.each` and `ta.scan` for custom loops), returns their arrays, keeps no state in
   * callbacks and never reads a later bar. The result must equal a full run exactly.
   */
  incremental?: boolean;
  /** One array per plot (same order), each `bars.length` long, NaN where undefined; or a rich IndicatorOutput. */
  compute(bars: IndicatorBars, inputs: Inputs): Float64Array[] | IndicatorOutput;
}

/** An indicator placed on a chart. Plain data: stored in layouts. */
export interface IndicatorInstance {
  id: string;
  type: string;
  inputs: Inputs;
  hidden?: boolean;
  /** Per-plot colour overrides by plot key. */
  colors?: Record<string, string>;
  /** Per-plot line width overrides by plot key. */
  widths?: Record<string, number>;
  /** Plots switched off in settings, by plot key (the indicator stays on). */
  plotHidden?: Record<string, boolean>;
  /** Script source for script-backed types (`papaya:*`), so layouts stay self-contained. */
  source?: string;
}
