import { SMART_TOOLS } from '@nova-charts/drawings';
import { chartRegistry, drawingRegistry } from '../chart/registry';
import { activeChart, type TerminalApi } from '../state/store';

/** One line of help per smart analysis, shown in the Chart Analyzer. */
export const SMART_HELP: Record<(typeof SMART_TOOLS)[number]['id'], string> = {
  'auto-trendlines': 'Trendlines drawn through swing pivots in the visible range.',
  'sr-zones': 'Support and resistance bands where price reacted several times.',
  'supply-demand': 'Zones where price left sharply: likely supply and demand.',
  'order-blocks': 'The last opposite candle before a strong impulse move.',
  fvg: 'Gaps between candles that price has not filled yet.',
  structure: 'Break of structure and change of character markers.',
  'equal-highs-lows': 'Equal highs and lows where liquidity tends to rest.',
  'liquidity-sweeps': 'Wicks that take out a prior high or low and close back.',
  'session-boxes': 'High/low boxes for the Asia, London and New York sessions.',
  'harmonic-detect': 'Gartley, Bat, Butterfly and Crab patterns from pivots.',
};

export interface AnalyzerToggle {
  /** Indicator type, or a chart style id when `style` is set. */
  id: string;
  label: string;
  help: string;
  style?: boolean;
}

/** Overlays and panes the analyzer can switch on and off. Only things that exist in the engine. */
export const ANALYZER_OVERLAYS: readonly AnalyzerToggle[] = [
  { id: 'chandelier', label: 'Chandelier Exit', help: 'ATR-based trailing exit lines on the price chart.' },
  { id: 'supertrend', label: 'SuperTrend', help: 'ATR trend line that flips colour with the trend.' },
  { id: 'ichimoku', label: 'Ichimoku Cloud', help: 'Tenkan, Kijun, leading spans and the lagging span.' },
  { id: 'psar', label: 'Parabolic SAR', help: 'Trailing dots that show stop-and-reverse levels.' },
  { id: 'zigzag', label: 'ZigZag', help: 'Swing highs and lows joined by straight lines.' },
  { id: 'vwap', label: 'VWAP', help: 'Volume-weighted average price for the session.' },
  { id: 'hma', label: 'Hull moving average', help: 'A fast, smooth moving average with little lag.' },
];

export const ANALYZER_PANES: readonly AnalyzerToggle[] = [
  { id: 'dmi', label: 'ADX with DI+ and DI-', help: 'Trend strength with the two directional lines, in its own pane.' },
  { id: 'bull-bear-power', label: 'Bull Bear Power', help: 'Buying versus selling pressure histogram in its own pane.' },
  { id: 'macd', label: 'MACD', help: 'Histogram, MACD and signal lines in their own pane.' },
  { id: 'williams-r', label: 'Williams %R', help: 'Overbought and oversold oscillator in its own pane.' },
  { id: 'elder-ray', label: 'Elder Ray', help: 'Bull and bear power around a moving average.' },
];

export const ANALYZER_STYLES: readonly AnalyzerToggle[] = [
  { id: 'renko', label: 'Renko bricks', help: 'Draw the main series as Renko bricks (ATR brick size).', style: true },
  { id: 'pnf', label: 'Point and Figure', help: 'Draw the main series as X and O columns.', style: true },
  { id: 'heikin-ashi', label: 'Heikin Ashi', help: 'Smoothed candles that make trends easier to read.', style: true },
];

/** Drawings made by an analysis share this group id, so it can be switched off again. */
export const analysisGroup = (id: string): string => `analysis:${id}`;

/** Remove what an analysis drew on the active chart. */
export function clearSmartTool(api: TerminalApi, id: string): void {
  const mgr = drawingRegistry.get(activeChart(api.getState()).id);
  if (!mgr) return;
  const group = analysisGroup(id);
  mgr.remove(mgr.getDrawings().filter((d) => d.group === group).map((d) => d.id));
}

/** Run one smart analysis on the visible range of the active chart. */
export function runSmartTool(api: TerminalApi, id: (typeof SMART_TOOLS)[number]['id']): void {
  const s = api.getState();
  const slot = activeChart(s);
  const chart = chartRegistry.get(slot.id);
  const mgr = drawingRegistry.get(slot.id);
  const main = chart?.mainSeries();
  if (!chart || !mgr || !main || main.store.length < 10) {
    s.notify('Not enough data on this chart yet', 'error');
    return;
  }
  const { from, to } = chart.timeScale().visibleBars();
  const tool = SMART_TOOLS.find((t) => t.id === id)!;
  const list = tool.run({ bars: main.store, from: Math.max(0, from), to: Math.min(main.store.length - 1, to), intervalMs: chart.timeScale().intervalMs });
  if (list.length === 0) {
    s.notify(`${tool.label}: nothing found in the visible range`, 'info');
    return;
  }
  const group = analysisGroup(id);
  mgr.remove(mgr.getDrawings().filter((d) => d.group === group).map((d) => d.id));
  mgr.add(list.map((d) => ({ ...d, group })));
  s.notify(`${tool.label}: added ${list.length} drawing${list.length > 1 ? 's' : ''}`, 'success');
}
