export { BRAND, type Brand } from './brand';

export {
  Chart,
  createChart,
  DEFAULT_CHART_OPTIONS,
  type ChartOptions,
  type ChartOptionsInput,
  type ChartEvents,
  type ChartClickEvent,
  type CrosshairMoveEvent,
  type CrosshairMode,
  type CrosshairOptions,
  type ZoomOptions,
  type GridOptions,
  type LegendOptions,
  type RenderStats,
  type AddSeriesParams,
  type ScreenshotOptions,
  type LayerRenderer,
} from './chart/chart';
export { Pane, type PaneOptions } from './chart/pane';
export type { HitRegion, HitRegionKind, ChartPointer, ChartInputHandler } from './chart/interaction';

export type { Bar, BarColumns, UpdateResult } from './model/bar';
export { BarStore } from './model/bar-store';
export { RangeMinMax } from './model/range-minmax';
export { Decimator, decimatorFor, bucketSize, type Buckets } from './model/decimation';

export { TimeScale, DEFAULT_TIME_SCALE_OPTIONS, type TimeScaleOptions, type TimeTick, type LogicalRange, type ZoomAnchor } from './scales/time-scale';
export {
  PriceScale,
  DEFAULT_PRICE_SCALE_OPTIONS,
  type PriceScaleMode,
  type PriceScaleOptions,
  type PriceTick,
  type PriceFormatKind,
} from './scales/price-scale';
export { niceStep, stepTicks, logTicks, decimalsForStep } from './scales/ticks';

export {
  Series,
  SERIES_TYPES,
  DEFAULT_SERIES_OPTIONS,
  sourceValue,
  type SeriesType,
  type SeriesOptions,
  type PriceSource,
} from './series/series';
export { PAINTERS, type PaintArgs, type SeriesPainter } from './series/painters';

export { RectBatch, PointBuffer } from './render/batch';
export { Canvas2DBackend } from './render/canvas2d';
export type { DrawContext, RenderBackend, LayerId, LineStyle, PolylineStyle, TextStyle, Fill, LinearGradientFill, PathCommand } from './render/types';

export {
  darkTheme,
  lightTheme,
  createTheme,
  resolveTheme,
  designTokens,
  type ChartTheme,
  type ThemeMode,
  type DesignTokens,
  type UiPalette,
} from './theme/theme';

export { TimeZoneResolver, isValidTimeZone, COMMON_TIME_ZONES } from './time/timezone';
export { parseInterval, intervalToMs, formatIntervalLabel, type ParsedInterval, type IntervalUnit } from './time/interval';
export { TickWeight, computeWeights, weightBetween } from './time/time-weights';
export { formatTickLabel, formatCrosshairTime, formatDateTime, formatCountdown, EN_LOCALE, type ChartLocale } from './time/format';
export { formatPrice, formatCompact, formatPercent, detectPrecision } from './util/number-format';
export { Emitter } from './util/emitter';

export { defineChartElement } from './web-component';

export {
  CHART_STYLES,
  chartStyleInfo,
  applyChartStyle,
  type ChartStyle,
  type ChartStyleInfo,
  type ChartStyleParams,
  type StyledBars,
} from './transforms/chart-style';
export { heikinAshi, renko, lineBreak, kagi, rangeBars, pointAndFigure, averageTrueRange, niceBoxSize } from './transforms/transforms';
