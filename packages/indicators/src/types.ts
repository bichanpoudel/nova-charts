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
  /** One array per plot (same order), each `bars.length` long, NaN where undefined. */
  compute(bars: IndicatorBars, inputs: Inputs): Float64Array[];
}

/** An indicator placed on a chart. Plain data: stored in layouts. */
export interface IndicatorInstance {
  id: string;
  type: string;
  inputs: Inputs;
  hidden?: boolean;
  /** Per-plot colour overrides by plot key. */
  colors?: Record<string, string>;
  /** Script source for script-backed types (`papaya:*`), so layouts stay self-contained. */
  source?: string;
}
