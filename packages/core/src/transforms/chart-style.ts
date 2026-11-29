import type { BarColumns } from '../model/bar';
import type { SeriesType } from '../series/series';
import { averageTrueRange, heikinAshi, kagi, lineBreak, niceBoxSize, pointAndFigure, rangeBars, renko } from './transforms';

/** Every chart type the UI offers. Some are transforms of the source bars. */
export type ChartStyle =
  | 'bars'
  | 'candles'
  | 'hollow-candles'
  | 'volume-candles'
  | 'line'
  | 'line-markers'
  | 'step-line'
  | 'area'
  | 'hlc-area'
  | 'baseline'
  | 'columns'
  | 'high-low'
  | 'heikin-ashi'
  | 'renko'
  | 'kagi'
  | 'line-break'
  | 'range'
  | 'pnf'
  | 'footprint'
  | 'session-volume-profile'
  | 'tpo';

export interface ChartStyleInfo {
  id: ChartStyle;
  label: string;
  /** Series painter used to draw the (possibly transformed) bars. */
  seriesType: SeriesType;
  /** Not time-based: the time axis shows completion times. */
  nonTimeBased?: boolean;
  /** Needs data the adapter may not provide (trades / order flow). */
  requires?: 'trades';
}

export const CHART_STYLES: readonly ChartStyleInfo[] = [
  { id: 'bars', label: 'Bars', seriesType: 'bars' },
  { id: 'candles', label: 'Candles', seriesType: 'candles' },
  { id: 'hollow-candles', label: 'Hollow candles', seriesType: 'hollow-candles' },
  { id: 'volume-candles', label: 'Volume candles', seriesType: 'volume-candles' },
  { id: 'line', label: 'Line', seriesType: 'line' },
  { id: 'line-markers', label: 'Line with markers', seriesType: 'line-markers' },
  { id: 'step-line', label: 'Step line', seriesType: 'step-line' },
  { id: 'area', label: 'Area', seriesType: 'area' },
  { id: 'hlc-area', label: 'HLC area', seriesType: 'hlc-area' },
  { id: 'baseline', label: 'Baseline', seriesType: 'baseline' },
  { id: 'columns', label: 'Columns', seriesType: 'columns' },
  { id: 'high-low', label: 'High-low', seriesType: 'high-low' },
  { id: 'heikin-ashi', label: 'Heikin Ashi', seriesType: 'candles' },
  { id: 'renko', label: 'Renko', seriesType: 'candles', nonTimeBased: true },
  { id: 'kagi', label: 'Kagi', seriesType: 'kagi', nonTimeBased: true },
  { id: 'line-break', label: 'Line break', seriesType: 'candles', nonTimeBased: true },
  { id: 'range', label: 'Range', seriesType: 'candles', nonTimeBased: true },
  { id: 'pnf', label: 'Point & figure', seriesType: 'pnf', nonTimeBased: true },
  { id: 'footprint', label: 'Footprint', seriesType: 'candles', requires: 'trades' },
  { id: 'session-volume-profile', label: 'Session volume profile', seriesType: 'candles', requires: 'trades' },
  { id: 'tpo', label: 'TPO', seriesType: 'candles', requires: 'trades' },
];

export function chartStyleInfo(style: ChartStyle): ChartStyleInfo {
  return CHART_STYLES.find((s) => s.id === style) ?? (CHART_STYLES[1] as ChartStyleInfo);
}

export interface ChartStyleParams {
  /** Instrument tick size, used to round auto box sizes. */
  minMove: number;
  /** Box/brick size; `undefined` = auto (ATR 14 of the source). */
  boxSize?: number;
  lineBreakLines?: number;
  pnfReversal?: number;
}

export interface StyledBars {
  bars: BarColumns;
  seriesType: SeriesType;
  /** Box size actually used (Renko, Kagi reversal, Range, P&F). */
  boxSize?: number;
}

/**
 * Turn source bars into the bars for a chart style.
 * Returns `null` for styles that need data the source does not have.
 */
export function applyChartStyle(src: BarColumns, style: ChartStyle, params: ChartStyleParams): StyledBars | null {
  const info = chartStyleInfo(style);
  if (info.requires) return null;
  const autoBox = (): number => params.boxSize ?? niceBoxSize(averageTrueRange(src, 14), params.minMove);
  switch (style) {
    case 'heikin-ashi':
      return { bars: heikinAshi(src), seriesType: 'candles' };
    case 'renko': {
      const box = autoBox();
      return { bars: renko(src, box), seriesType: 'candles', boxSize: box };
    }
    case 'line-break':
      return { bars: lineBreak(src, params.lineBreakLines ?? 3), seriesType: 'candles' };
    case 'kagi': {
      const box = autoBox();
      return { bars: kagi(src, box), seriesType: 'kagi', boxSize: box };
    }
    case 'range': {
      const box = autoBox();
      return { bars: rangeBars(src, box), seriesType: 'candles', boxSize: box };
    }
    case 'pnf': {
      const box = autoBox();
      return { bars: pointAndFigure(src, box, params.pnfReversal ?? 3), seriesType: 'pnf', boxSize: box };
    }
    default:
      return { bars: src, seriesType: info.seriesType };
  }
}
