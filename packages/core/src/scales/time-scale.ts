import { formatCrosshairTime, formatTickLabel, type ChartLocale, EN_LOCALE } from '../time/format';
import { computeWeights, TickWeight, WEIGHT_LEVELS } from '../time/time-weights';
import { TimeZoneResolver } from '../time/timezone';

export interface TimeScaleOptions {
  /** Default bar spacing in CSS px. */
  barSpacing: number;
  minBarSpacing: number;
  maxBarSpacing: number;
  /** Default empty space to the right of the last bar, in bars. */
  rightOffset: number;
  /** Minimum pixel distance between tick labels. */
  tickSpacing: number;
  /** Draw vertical separators at day boundaries on intraday data. */
  sessionBreaks: boolean;
  /** Keep the last bar visible when new bars arrive (if it was visible). */
  followRealtime: boolean;
  visible: boolean;
}

export const DEFAULT_TIME_SCALE_OPTIONS: TimeScaleOptions = {
  barSpacing: 8,
  minBarSpacing: 0.0005,
  maxBarSpacing: 160,
  rightOffset: 8,
  tickSpacing: 84,
  sessionBreaks: true,
  followRealtime: true,
  visible: true,
};

export interface TimeTick {
  index: number;
  /** Pane-relative x. */
  x: number;
  weight: number;
  label: string;
}

/** What stays fixed when zooming: the live (last) bar, the cursor, or the screen centre. */
export type ZoomAnchor = 'live' | 'cursor' | 'center';

export interface LogicalRange {
  from: number;
  to: number;
}

const MIN_VISIBLE_BARS = 2;

/**
 * Index-based time scale. Bars are laid out by index, so non-trading gaps
 * (nights, weekends, holidays) take no space. x = f(index) is linear.
 */
export class TimeScale {
  options: TimeScaleOptions;
  width = 0;
  barSpacing: number;
  /** Distance (in bars) between the last bar and the right edge. Negative = last bar off-screen to the right. */
  rightOffset: number;

  private times: Float64Array = new Float64Array(0);
  private count = 0;
  private weights = new Uint8Array(0);
  private weightsValid = 0;
  private tz: TimeZoneResolver;
  intervalMs = 60_000;
  locale: ChartLocale = EN_LOCALE;
  private readonly onChange: () => void;

  constructor(options: Partial<TimeScaleOptions> = {}, timeZone = 'UTC', onChange: () => void = () => {}) {
    this.options = { ...DEFAULT_TIME_SCALE_OPTIONS, ...options };
    this.barSpacing = this.options.barSpacing;
    this.rightOffset = this.options.rightOffset;
    this.tz = new TimeZoneResolver(timeZone);
    this.onChange = onChange;
  }

  applyOptions(options: Partial<TimeScaleOptions>): void {
    this.options = { ...this.options, ...options };
    this.barSpacing = this.clampSpacing(this.barSpacing);
    this.onChange();
  }

  get timeZone(): string {
    return this.tz.timeZone;
  }

  setTimeZone(tz: string): void {
    if (tz === this.tz.timeZone) return;
    this.tz = new TimeZoneResolver(tz);
    this.weightsValid = 0;
    this.onChange();
  }

  get zone(): TimeZoneResolver {
    return this.tz;
  }

  // ---- data -------------------------------------------------------------

  get barCount(): number {
    return this.count;
  }

  /** Point the scale at the main series' time column. */
  setTimes(times: Float64Array, count: number, kind: 'reset' | 'append' | 'replace', fromIndex: number): void {
    const prevCount = this.count;
    const wasFollowing = this.isLastBarVisible();
    this.times = times;
    this.count = count;
    if (this.weights.length < count) {
      const n = new Uint8Array(Math.max(count, Math.ceil(this.weights.length * 1.5) + 64));
      n.set(this.weights.subarray(0, Math.min(this.weightsValid, this.weights.length)));
      this.weights = n;
    }
    // Times before fromIndex are unchanged for every kind, so their weights stand.
    this.weightsValid = Math.min(this.weightsValid, fromIndex);
    if (kind === 'append' && prevCount > 0) {
      const added = count - prevCount;
      // Keep the view anchored on history unless we were following the live edge.
      if (!(wasFollowing && this.options.followRealtime)) this.rightOffset -= added;
    }
    this.barSpacing = this.clampSpacing(this.barSpacing);
    this.clampOffset();
  }

  private ensureWeights(): void {
    if (this.weightsValid >= this.count) return;
    computeWeights(this.times, this.count, this.tz, this.weights, this.weightsValid);
    this.weightsValid = this.count;
  }

  weightAt(index: number): number {
    this.ensureWeights();
    return index >= 0 && index < this.count ? this.weights[index]! : TickWeight.None;
  }

  /** Time for an index; extrapolates beyond the data using the interval. */
  timeAt(index: number): number {
    const n = this.count;
    if (n === 0) return NaN;
    if (index < 0) return this.times[0]! + index * this.intervalMs;
    if (index >= n) return this.times[n - 1]! + (index - (n - 1)) * this.intervalMs;
    const i = Math.floor(index);
    return this.times[i]!;
  }

  /** Index of a time (nearest bar at or before t, or extrapolated into the future). */
  timeToIndex(t: number): number {
    const n = this.count;
    if (n === 0) return 0;
    const last = this.times[n - 1]!;
    if (t > last) return n - 1 + Math.round((t - last) / this.intervalMs);
    let lo = 0;
    let hi = n;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (this.times[mid]! <= t) lo = mid + 1;
      else hi = mid;
    }
    return Math.max(0, lo - 1);
  }

  /**
   * Fractional logical index for a time: interpolated between bars (so anchors
   * inside session gaps keep their place) and extrapolated beyond the data.
   */
  timeToLogical(t: number): number {
    const n = this.count;
    if (n === 0) return 0;
    const first = this.times[0]!;
    const last = this.times[n - 1]!;
    if (t <= first) return (t - first) / this.intervalMs;
    if (t >= last) return n - 1 + (t - last) / this.intervalMs;
    let lo = 0;
    let hi = n;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (this.times[mid]! <= t) lo = mid + 1;
      else hi = mid;
    }
    const i = lo - 1;
    const t0 = this.times[i]!;
    const t1 = this.times[i + 1]!;
    return i + (t1 > t0 ? (t - t0) / (t1 - t0) : 0);
  }

  /** Inverse of timeToLogical. */
  logicalToTime(l: number): number {
    const n = this.count;
    if (n === 0) return NaN;
    if (l <= 0) return this.times[0]! + l * this.intervalMs;
    if (l >= n - 1) return this.times[n - 1]! + (l - (n - 1)) * this.intervalMs;
    const i = Math.floor(l);
    const f = l - i;
    return this.times[i]! + f * (this.times[i + 1]! - this.times[i]!);
  }

  // ---- coordinates --------------------------------------------------------

  private get baseIndex(): number {
    return Math.max(0, this.count - 1);
  }

  indexToX(index: number): number {
    return this.width - (this.baseIndex + this.rightOffset - index) * this.barSpacing - this.barSpacing * 0.5;
  }

  xToIndex(x: number): number {
    return this.baseIndex + this.rightOffset - (this.width - x - this.barSpacing * 0.5) / this.barSpacing;
  }

  xToNearestIndex(x: number): number {
    return Math.round(this.xToIndex(x));
  }

  timeToX(t: number): number {
    return this.indexToX(this.timeToIndex(t));
  }

  /** Visible logical (fractional) range. */
  getVisibleLogicalRange(): LogicalRange {
    return { from: this.xToIndex(0), to: this.xToIndex(this.width) };
  }

  /** Visible data indices, clamped to the data; `from > to` when empty. */
  visibleBars(): { from: number; to: number } {
    const r = this.getVisibleLogicalRange();
    const from = Math.max(0, Math.floor(r.from));
    const to = Math.min(this.count - 1, Math.ceil(r.to));
    return { from, to };
  }

  /** True when the last bar's centre is on screen (drives the "Go to live" button). */
  isLiveEdgeVisible(): boolean {
    if (this.count === 0) return true;
    const x = this.indexToX(this.count - 1);
    return x >= 0 && x <= this.width;
  }

  /**
   * Pane x kept fixed by live-edge zooming: the last bar when it is on screen,
   * otherwise the right edge (the newest visible history).
   */
  liveAnchorX(): number {
    if (this.count === 0) return this.width;
    const x = this.indexToX(this.count - 1);
    return x >= 0 && x <= this.width ? x : this.width;
  }

  /** Resolve an anchor mode to a pane x coordinate. */
  anchorX(mode: ZoomAnchor, cursorX?: number): number {
    if (mode === 'cursor' && cursorX !== undefined) return cursorX;
    if (mode === 'center') return this.width / 2;
    return this.liveAnchorX();
  }

  /** Zoom with an anchor mode. factor > 1 zooms in. */
  zoomAnchored(factor: number, mode: ZoomAnchor, cursorX?: number): void {
    this.zoomAt(this.anchorX(mode, cursorX), factor);
  }

  isLastBarVisible(): boolean {
    if (this.count === 0) return true;
    const x = this.indexToX(this.count - 1);
    return x <= this.width + this.barSpacing && x >= 0;
  }

  // ---- navigation -------------------------------------------------------------

  private minSpacing(): number {
    const byData = this.count > 0 && this.width > 0 ? (this.width / (this.count + this.options.rightOffset)) * 0.5 : 0;
    return Math.max(this.options.minBarSpacing, byData);
  }

  private clampSpacing(s: number): number {
    return Math.min(this.options.maxBarSpacing, Math.max(this.minSpacing(), s));
  }

  private clampOffset(): void {
    if (this.width <= 0) return;
    const maxOffset = this.width / this.barSpacing - MIN_VISIBLE_BARS;
    const minOffset = -(Math.max(0, this.count - MIN_VISIBLE_BARS));
    if (this.rightOffset > maxOffset) this.rightOffset = maxOffset;
    if (this.rightOffset < minOffset) this.rightOffset = minOffset;
  }

  setWidth(width: number): void {
    if (width === this.width) return;
    this.width = width;
    this.barSpacing = this.clampSpacing(this.barSpacing);
    this.clampOffset();
  }

  /** Move content by a pixel delta (positive = content moves right, revealing older bars). */
  scrollByPixels(dx: number): void {
    this.rightOffset -= dx / this.barSpacing;
    this.clampOffset();
    this.onChange();
  }

  /** Scroll by a number of bars (positive = toward newer bars). */
  scrollByBars(bars: number): void {
    this.rightOffset += bars;
    this.clampOffset();
    this.onChange();
  }

  /** Zoom keeping the bar under pane-relative `anchorX` fixed. factor > 1 zooms in. */
  zoomAt(anchorX: number, factor: number): void {
    const idx = this.xToIndex(anchorX);
    const next = this.clampSpacing(this.barSpacing * factor);
    if (next === this.barSpacing) return;
    this.barSpacing = next;
    this.rightOffset = idx - this.baseIndex + (this.width - anchorX - next * 0.5) / next;
    this.clampOffset();
    this.onChange();
  }

  /** Zoom keeping the live (last) bar fixed. */
  zoom(factor: number): void {
    this.zoomAt(this.liveAnchorX(), factor);
  }

  setBarSpacing(spacing: number): void {
    this.barSpacing = this.clampSpacing(spacing);
    this.clampOffset();
    this.onChange();
  }

  setRightOffset(offset: number): void {
    this.rightOffset = offset;
    this.clampOffset();
    this.onChange();
  }

  scrollToRealtime(): void {
    this.rightOffset = this.options.rightOffset;
    this.clampOffset();
    this.onChange();
  }

  /** Reset spacing and offset to defaults. */
  reset(): void {
    this.barSpacing = this.clampSpacing(this.options.barSpacing);
    this.scrollToRealtime();
  }

  fitContent(): void {
    if (this.count === 0 || this.width <= 0) return;
    const off = Math.min(this.options.rightOffset, Math.max(1, this.count * 0.05));
    this.barSpacing = this.clampSpacing(this.width / (this.count + off));
    this.rightOffset = off;
    this.clampOffset();
    this.onChange();
  }

  setVisibleLogicalRange(range: LogicalRange): void {
    if (this.width <= 0) return;
    const bars = Math.max(MIN_VISIBLE_BARS, range.to - range.from + 1);
    this.barSpacing = this.clampSpacing(this.width / bars);
    // Choose rightOffset so that index `to` sits at the right edge (bar center half a bar in).
    this.rightOffset = range.to - this.baseIndex;
    this.clampOffset();
    this.onChange();
  }

  getVisibleTimeRange(): { from: number; to: number } | null {
    if (this.count === 0) return null;
    const r = this.visibleBars();
    if (r.from > r.to) return null;
    return { from: this.times[r.from]!, to: this.times[r.to]! };
  }

  setVisibleTimeRange(from: number, to: number): void {
    this.setVisibleLogicalRange({ from: this.timeToIndex(from), to: this.timeToIndex(to) });
  }

  /** Center the view on a time keeping the current zoom. */
  scrollToTime(t: number): void {
    const idx = this.timeToIndex(t);
    const half = this.width / this.barSpacing / 2;
    this.rightOffset = idx + half - this.baseIndex;
    this.clampOffset();
    this.onChange();
  }

  // ---- ticks ---------------------------------------------------------------------

  private hist = new Int32Array(128);
  private candidates = new Int32Array(1024);

  /**
   * Tick marks for the visible range. Greedy by calendar weight: heavier
   * boundaries (years, months, days...) are placed first, lighter ones fill
   * the gaps while keeping at least `tickSpacing` px between labels.
   */
  ticks(out: TimeTick[] = []): TimeTick[] {
    out.length = 0;
    const { from, to } = this.visibleBars();
    if (from > to || this.width <= 0) return out;
    this.ensureWeights();
    const w = this.weights;
    const maxLabels = Math.max(1, Math.floor(this.width / this.options.tickSpacing));
    const hist = this.hist;
    hist.fill(0);
    for (let i = from; i <= to; i++) hist[w[i]!]!++;
    // Lightest level worth considering: stop once candidates far exceed what fits.
    const limit = maxLabels * 6;
    let minLevel = -1;
    let cum = 0;
    for (const level of WEIGHT_LEVELS) {
      const c = hist[level]!;
      if (c === 0) continue;
      if (minLevel !== -1 && cum + c > limit) break;
      cum += c;
      minLevel = level;
    }
    if (minLevel === -1) return out;
    // Collect candidates in one pass.
    if (this.candidates.length < cum) this.candidates = new Int32Array(cum * 2);
    const cand = this.candidates;
    let nc = 0;
    for (let i = from; i <= to; i++) if (w[i]! >= minLevel) cand[nc++] = i;
    const minBars = this.options.tickSpacing / this.barSpacing;
    const accepted: number[] = [];
    for (const level of WEIGHT_LEVELS) {
      if (level < minLevel) break;
      if (hist[level] === 0) continue;
      for (let k = 0; k < nc; k++) {
        const i = cand[k]!;
        if (w[i] !== level) continue;
        // Binary search the insertion point among accepted indices.
        let lo = 0;
        let hi = accepted.length;
        while (lo < hi) {
          const mid = (lo + hi) >>> 1;
          if (accepted[mid]! < i) lo = mid + 1;
          else hi = mid;
        }
        if (lo > 0 && i - accepted[lo - 1]! < minBars) continue;
        if (lo < accepted.length && accepted[lo]! - i < minBars) continue;
        accepted.splice(lo, 0, i);
      }
    }
    for (const i of accepted) {
      const wi = w[i]!;
      out.push({ index: i, x: this.indexToX(i), weight: wi, label: formatTickLabel(this.tz.toLocal(this.times[i]!), wi, this.locale) });
    }
    return out;
  }

  /** Indices in the visible range where a new trading day starts (intraday only). */
  sessionBreaks(out: number[] = []): number[] {
    out.length = 0;
    if (!this.options.sessionBreaks || this.intervalMs >= 86_400_000) return out;
    const { from, to } = this.visibleBars();
    if (from > to) return out;
    // Avoid clutter: only when days are reasonably wide.
    const barsPerDay = 86_400_000 / this.intervalMs;
    if (barsPerDay * this.barSpacing < 24 && this.count > 0) {
      // estimate using actual data density
      let breaks = 0;
      this.ensureWeights();
      for (let i = from; i <= to; i++) if (this.weights[i]! >= TickWeight.Day) breaks++;
      if (breaks * 24 > this.width) return out;
    }
    this.ensureWeights();
    for (let i = Math.max(1, from); i <= to; i++) if (this.weights[i]! >= TickWeight.Day) out.push(i);
    return out;
  }

  formatCrosshairTime(index: number): string {
    const t = this.timeAt(index);
    if (!Number.isFinite(t)) return '';
    return formatCrosshairTime(this.tz.toLocal(t), this.intervalMs, this.locale);
  }
}
