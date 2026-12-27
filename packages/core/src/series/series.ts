import type { Bar, BarColumns } from '../model/bar';
import { BarStore } from '../model/bar-store';
import { decimatorFor, type Decimator } from '../model/decimation';
import { RangeMinMax } from '../model/range-minmax';
import type { ChartTheme } from '../theme/theme';
import { detectPrecision } from '../util/number-format';

export type SeriesType =
  | 'candles'
  | 'hollow-candles'
  | 'bars'
  | 'high-low'
  | 'line'
  | 'line-markers'
  | 'step-line'
  | 'area'
  | 'baseline'
  | 'columns'
  | 'volume'
  | 'volume-candles'
  | 'hlc-area'
  | 'kagi'
  | 'pnf'
  | 'histogram';

export const SERIES_TYPES: readonly SeriesType[] = [
  'candles',
  'hollow-candles',
  'bars',
  'high-low',
  'line',
  'line-markers',
  'step-line',
  'area',
  'baseline',
  'columns',
  'volume',
  'volume-candles',
  'hlc-area',
  'kagi',
  'pnf',
  'histogram',
];

export type PriceSource = 'open' | 'high' | 'low' | 'close' | 'hl2' | 'hlc3' | 'ohlc4';

export interface SeriesOptions {
  title: string;
  /** 'right' | 'left' or any overlay id (overlay scales are invisible). */
  priceScaleId: string;
  visible: boolean;
  upColor?: string;
  downColor?: string;
  wickUpColor?: string;
  wickDownColor?: string;
  borderUpColor?: string;
  borderDownColor?: string;
  borderVisible: boolean;
  lineColor?: string;
  lineWidth: number;
  areaTopColor?: string;
  areaBottomColor?: string;
  /** Baseline series: fixed base price. Defaults to the first visible value. */
  baseValue?: number;
  source: PriceSource;
  /** Label on the price axis with the last value. */
  lastValueVisible: boolean;
  /** Horizontal line at the last value. */
  priceLineVisible: boolean;
  /** Countdown to bar close under the last value label. */
  countdown: boolean;
  prevCloseLineVisible: boolean;
  /** Fixed precision. Detected from data when undefined. */
  precision?: number;
  /** Show this series in the pane legend. */
  legendVisible: boolean;
  /** Box size for Point & figure painting (price units). */
  boxSize?: number;
}

export const DEFAULT_SERIES_OPTIONS: SeriesOptions = {
  title: '',
  priceScaleId: 'right',
  visible: true,
  borderVisible: false,
  lineWidth: 2,
  source: 'close',
  lastValueVisible: true,
  priceLineVisible: true,
  countdown: true,
  prevCloseLineVisible: false,
  legendVisible: true,
};

export interface SeriesOwner {
  onSeriesChanged(series: Series, fromIndex: number, kind: 'reset' | 'append' | 'replace'): void;
  onSeriesOptionsChanged(series: Series): void;
}

export interface ResolvedColors {
  up: string;
  down: string;
  wickUp: string;
  wickDown: string;
  borderUp: string;
  borderDown: string;
  line: string;
  areaTop: string;
  areaBottom: string;
}

let nextId = 1;

/** Read a price source from columns at index j. */
export function sourceValue(st: BarColumns, j: number, src: PriceSource): number {
  switch (src) {
    case 'close':
      return st.close[j]!;
    case 'open':
      return st.open[j]!;
    case 'high':
      return st.high[j]!;
    case 'low':
      return st.low[j]!;
    case 'hl2':
      return (st.high[j]! + st.low[j]!) / 2;
    case 'hlc3':
      return (st.high[j]! + st.low[j]! + st.close[j]!) / 3;
    case 'ohlc4':
      return (st.open[j]! + st.high[j]! + st.low[j]! + st.close[j]!) / 4;
  }
}

export class Series {
  readonly id: string;
  type: SeriesType;
  options: SeriesOptions;
  readonly store: BarStore;
  /** main index -> series index, or null for identity (shared time axis). */
  map: Int32Array | null = null;
  /** What `map` was built from. */
  private mapMain: BarStore | null = null;
  private mapMainLen = 0;
  private mapOwnLen = 0;
  private mapVersions: [main: number, own: number] = [-1, -1];
  private readonly rmmLowHigh = new RangeMinMax();
  private readonly rmmClose = new RangeMinMax();
  private readonly rmmVolume = new RangeMinMax();
  private detectedPrecision = 2;
  owner: SeriesOwner | null = null;
  paneIndex = 0;

  constructor(type: SeriesType, options: Partial<SeriesOptions> = {}, store?: BarStore) {
    this.id = `s${nextId++}`;
    this.type = type;
    this.options = {
      ...DEFAULT_SERIES_OPTIONS,
      ...(type === 'volume'
        ? { priceScaleId: 'volume', priceLineVisible: false, lastValueVisible: false, countdown: false, title: 'Vol' }
        : {}),
      ...options,
    };
    this.store = store ?? new BarStore();
    this.store.onChange((from, kind) => {
      this.syncRanges(from);
      if (kind === 'reset') this.detectedPrecision = detectPrecision(this.store.close, this.store.length);
      this.owner?.onSeriesChanged(this, from, kind);
    });
    if (this.store.length > 0) {
      this.syncRanges(0);
      this.detectedPrecision = detectPrecision(this.store.close, this.store.length);
    }
  }

  private syncRanges(from: number): void {
    const st = this.store;
    // Store events promise unchanged bars before `from`, even when the arrays were swapped.
    this.rmmLowHigh.sync(st.low, st.high, st.length, from, true);
    this.rmmClose.sync(st.close, st.close, st.length, from, true);
    this.rmmVolume.sync(st.volume, st.volume, st.length, from, true);
  }

  /** Per-zoom-level min/max decimation cache (shared store data, created lazily). */
  decimator(): Decimator {
    return decimatorFor(this.store);
  }

  get precision(): number {
    return this.options.precision ?? this.detectedPrecision;
  }

  setData(data: readonly Bar[] | BarColumns): void {
    if (Array.isArray(data)) this.store.setBars(data as readonly Bar[]);
    else this.store.setColumns(data as BarColumns);
  }

  /**
   * Replace only the bars from `from` on. `cols` must hold the current bars before `from`
   * (it may be the series' own arrays, extended in place). See BarStore.setTail.
   */
  setTail(cols: BarColumns, from: number): void {
    this.store.setTail(cols, from);
  }

  update(bar: Bar): void {
    this.store.update(bar);
  }

  applyOptions(options: Partial<SeriesOptions>): void {
    this.options = { ...this.options, ...options };
    this.owner?.onSeriesOptionsChanged(this);
  }

  setType(type: SeriesType): void {
    if (type === this.type) return;
    this.type = type;
    this.owner?.onSeriesOptionsChanged(this);
  }

  /** Whether this series is drawn as OHLC (vs. a single value). */
  get isOhlc(): boolean {
    const t = this.type;
    return t === 'candles' || t === 'hollow-candles' || t === 'bars' || t === 'high-low' || t === 'volume-candles' || t === 'pnf';
  }

  /** Whether autoscale should use the high/low extent. */
  get usesHighLow(): boolean {
    return this.isOhlc || this.type === 'hlc-area' || this.type === 'kagi';
  }

  colors(theme: ChartTheme): ResolvedColors {
    const o = this.options;
    const up = o.upColor ?? theme.up;
    const down = o.downColor ?? theme.down;
    return {
      up,
      down,
      wickUp: o.wickUpColor ?? up,
      wickDown: o.wickDownColor ?? down,
      borderUp: o.borderUpColor ?? up,
      borderDown: o.borderDownColor ?? down,
      line: o.lineColor ?? theme.line,
      areaTop: o.areaTopColor ?? theme.areaTop,
      areaBottom: o.areaBottomColor ?? theme.areaBottom,
    };
  }

  /** Align to the main time axis. Identity when sharing the main store. */
  alignTo(main: BarStore): void {
    if (main === this.store) {
      this.map = null;
      return;
    }
    const st = this.store;
    const [mv, sv] = this.mapVersions;
    const known = this.map !== null && this.mapMain === main;
    if (known && mv === main.version && sv === st.version) return;
    const n = main.length;
    const a = main.time;
    const b = st.time;
    const m = st.length;
    // When only the tails moved since the last alignment, everything before both old last bars stands.
    let i0 = 0;
    if (known && main.historyVersion <= mv && this.mapMainLen >= 1) {
      const last = this.mapMainLen - 1;
      if (sv === st.version) i0 = last;
      else if (st.historyVersion <= sv && this.mapOwnLen >= 2) i0 = Math.min(last, main.lowerBound(b[this.mapOwnLen - 2]!));
    }
    this.mapMain = main;
    this.mapVersions = [main.version, st.version];
    this.mapMainLen = n;
    this.mapOwnLen = m;
    let map = this.map;
    if (!map || map.length < n) {
      map = new Int32Array(Math.max(n, 16, i0 > 0 ? Math.ceil(n * 1.1) : 0)).fill(-1);
      if (i0 > 0) map.set(this.map!.subarray(0, i0));
    } else map.fill(-1, n);
    let j = i0 > 0 ? st.lowerBound(a[i0]!) : 0;
    for (let i = i0; i < n; i++) {
      const t = a[i]!;
      while (j < m && b[j]! < t) j++;
      map[i] = j < m && b[j] === t ? j : -1;
    }
    this.map = map;
  }

  /** Series index range for an inclusive main-index range. */
  private seriesRange(main: BarStore, from: number, to: number): [number, number] {
    if (!this.map) return [from, to];
    if (from > to || main.length === 0) return [1, 0];
    const t0 = main.time[Math.max(0, from)]!;
    const t1 = main.time[Math.min(main.length - 1, to)]!;
    return [this.store.lowerBound(t0), this.store.upperBound(t1) - 1];
  }

  private readonly tmp: [number, number] = [0, 0];

  /** Price extent within the visible main-index range. */
  minMax(main: BarStore, from: number, to: number): [number, number] {
    const [a, b] = this.seriesRange(main, from, to);
    const out: [number, number] = [Infinity, -Infinity];
    if (a > b) return out;
    if (this.type === 'volume') {
      this.rmmVolume.query(a, b, this.tmp);
      out[0] = 0;
      out[1] = this.tmp[1];
      return out;
    }
    if (this.usesHighLow) {
      this.rmmLowHigh.query(a, b, out);
      return out;
    }
    if (this.options.source === 'close') {
      this.rmmClose.query(a, b, out);
      if (this.type === 'histogram') {
        out[0] = Math.min(out[0], 0);
        out[1] = Math.max(out[1], 0);
      }
      if (this.type === 'baseline' && this.options.baseValue !== undefined) {
        out[0] = Math.min(out[0], this.options.baseValue);
        out[1] = Math.max(out[1], this.options.baseValue);
      }
      return out;
    }
    let mn = Infinity;
    let mx = -Infinity;
    for (let j = a; j <= b; j++) {
      const v = sourceValue(this.store, j, this.options.source);
      if (v < mn) mn = v;
      if (v > mx) mx = v;
    }
    out[0] = mn;
    out[1] = mx;
    return out;
  }

  /** Index in this series for a main index (or -1). */
  indexFor(mainIndex: number): number {
    if (mainIndex < 0) return -1;
    if (!this.map) return mainIndex < this.store.length ? mainIndex : -1;
    return mainIndex < this.map.length ? this.map[mainIndex]! : -1;
  }

  /** First valid value at or after a main index (for percent/indexed base). */
  firstValueFrom(from: number, to: number): number {
    for (let i = Math.max(0, from); i <= to; i++) {
      const j = this.indexFor(i);
      if (j >= 0) {
        const v = this.isOhlc || this.type === 'volume' ? this.store.close[j]! : sourceValue(this.store, j, this.options.source);
        if (Number.isFinite(v)) return v;
      }
    }
    return NaN;
  }

  /** Value used for the last-price label/line. */
  lastValue(): { value: number; up: boolean; time: number } | null {
    const n = this.store.length;
    if (n === 0) return null;
    const st = this.store;
    const j = n - 1;
    const value = this.type === 'volume' ? st.volume[j]! : this.isOhlc ? st.close[j]! : sourceValue(st, j, this.options.source);
    const up = n > 1 && !this.isOhlc ? st.close[j]! >= st.close[j - 1]! : st.close[j]! >= st.open[j]!;
    return { value, up, time: st.time[j]! };
  }
}
