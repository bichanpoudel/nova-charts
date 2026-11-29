import { formatCompact, formatPercent, formatPrice } from '../util/number-format';
import { decimalsForStep, logTicks, niceStep, stepTicks } from './ticks';

export type PriceScaleMode = 'normal' | 'log' | 'percent' | 'indexed';
export type PriceFormatKind = 'price' | 'volume' | 'percent';

export interface PriceScaleOptions {
  mode: PriceScaleMode;
  inverted: boolean;
  autoScale: boolean;
  /** Fraction of the height kept free above the data (0..1). */
  marginTop: number;
  /** Fraction of the height kept free below the data (0..1). */
  marginBottom: number;
  visible: boolean;
  /** Minimum pixel distance between axis labels. */
  tickSpacing: number;
}

export const DEFAULT_PRICE_SCALE_OPTIONS: PriceScaleOptions = {
  mode: 'normal',
  inverted: false,
  autoScale: true,
  marginTop: 0.1,
  marginBottom: 0.08,
  visible: true,
  tickSpacing: 44,
};

export interface PriceTick {
  /** Pane-relative y in CSS px. */
  y: number;
  price: number;
  label: string;
}

const LOG_FLOOR = 1e-12;

/**
 * Maps prices to pane-relative y coordinates. Internally works in a transformed
 * ("internal") space so that log/percent/indexed share one linear mapping.
 */
export class PriceScale {
  readonly id: string;
  options: PriceScaleOptions;
  /** Pane-relative top/height of the drawable area. */
  top = 0;
  height = 0;
  /** Visible internal range, margins included. */
  private min = 0;
  private max = 1;
  private hasRange = false;
  /** Base price for percent/indexed modes (first visible value). */
  base = NaN;
  precision = 2;
  format: PriceFormatKind = 'price';
  private readonly onChange: () => void;

  constructor(id: string, options: Partial<PriceScaleOptions> = {}, onChange: () => void = () => {}) {
    this.id = id;
    this.options = { ...DEFAULT_PRICE_SCALE_OPTIONS, ...options };
    this.onChange = onChange;
  }

  applyOptions(options: Partial<PriceScaleOptions>): void {
    this.options = { ...this.options, ...options };
    this.onChange();
  }

  setMode(mode: PriceScaleMode): void {
    if (mode === this.options.mode) return;
    this.options = { ...this.options, mode, autoScale: true };
    this.onChange();
  }
  getMode(): PriceScaleMode {
    return this.options.mode;
  }
  setInverted(inverted: boolean): void {
    this.applyOptions({ inverted });
  }
  setAutoScale(autoScale: boolean): void {
    this.applyOptions({ autoScale });
  }
  isAutoScale(): boolean {
    return this.options.autoScale;
  }
  setMargins(top: number, bottom: number): void {
    this.applyOptions({ marginTop: top, marginBottom: bottom });
  }

  get isEmpty(): boolean {
    return !this.hasRange;
  }

  /** Internal range [min, max] including margins. */
  getInternalRange(): [number, number] {
    return [this.min, this.max];
  }
  setInternalRange(min: number, max: number): void {
    if (!(max > min)) return;
    this.min = min;
    this.max = max;
    this.hasRange = true;
  }

  toInternal(price: number): number {
    switch (this.options.mode) {
      case 'normal':
        return price;
      case 'log':
        return Math.log10(price > LOG_FLOOR ? price : LOG_FLOOR);
      case 'percent': {
        const b = this.base;
        return b ? ((price - b) / Math.abs(b)) * 100 : 0;
      }
      case 'indexed': {
        const b = this.base;
        return b ? (price / b) * 100 : 100;
      }
    }
  }

  fromInternal(v: number): number {
    switch (this.options.mode) {
      case 'normal':
        return v;
      case 'log':
        return Math.pow(10, v);
      case 'percent':
        return this.base + (v / 100) * Math.abs(this.base);
      case 'indexed':
        return (v / 100) * this.base;
    }
  }

  internalToY(v: number): number {
    const f = (v - this.min) / (this.max - this.min);
    return this.options.inverted ? this.top + f * this.height : this.top + (1 - f) * this.height;
  }

  yToInternal(y: number): number {
    let f = (y - this.top) / this.height;
    if (!this.options.inverted) f = 1 - f;
    return this.min + f * (this.max - this.min);
  }

  priceToY(price: number): number {
    return this.internalToY(this.toInternal(price));
  }

  yToPrice(y: number): number {
    return this.fromInternal(this.yToInternal(y));
  }

  /** Apply auto-scale from a price min/max (no-op when auto-scale is off and a range exists). */
  autoFit(priceMin: number, priceMax: number): void {
    if (!this.options.autoScale && this.hasRange) return;
    if (!Number.isFinite(priceMin) || !Number.isFinite(priceMax)) return;
    let lo = this.toInternal(priceMin);
    let hi = this.toInternal(priceMax);
    if (hi < lo) [lo, hi] = [hi, lo];
    if (hi - lo < 1e-12) {
      const pad = Math.abs(hi) * 0.01 || 1;
      lo -= pad;
      hi += pad;
    }
    let mt = this.options.marginTop;
    let mb = this.options.marginBottom;
    if (this.options.inverted) [mt, mb] = [mb, mt];
    const usable = Math.max(0.05, 1 - mt - mb);
    const full = (hi - lo) / usable;
    this.min = lo - full * mb;
    this.max = hi + full * mt;
    this.hasRange = true;
  }

  /** Scale the visible range around a pane-relative anchor y. factor > 1 zooms out. */
  zoom(factor: number, anchorY = this.top + this.height / 2): void {
    if (!this.hasRange) return;
    const a = this.yToInternal(anchorY);
    const nmin = a - (a - this.min) * factor;
    const nmax = a + (this.max - a) * factor;
    if (!(nmax - nmin > 1e-12) || !Number.isFinite(nmin) || !Number.isFinite(nmax)) return;
    this.min = nmin;
    this.max = nmax;
    if (this.options.autoScale) this.options = { ...this.options, autoScale: false };
    this.onChange();
  }

  /** Move the range by a pixel delta (drag down moves content down). */
  pan(dyPx: number): void {
    if (!this.hasRange || this.height <= 0) return;
    const dv = (dyPx / this.height) * (this.max - this.min) * (this.options.inverted ? -1 : 1);
    this.min += dv;
    this.max += dv;
    if (this.options.autoScale) this.options = { ...this.options, autoScale: false };
    this.onChange();
  }

  reset(): void {
    this.options = { ...this.options, autoScale: true };
    this.onChange();
  }

  /** Format a price for display on this scale (mode-aware). */
  formatValue(price: number): string {
    switch (this.options.mode) {
      case 'percent':
        return formatPercent(this.toInternal(price));
      case 'indexed':
        return this.toInternal(price).toFixed(2);
      default:
        return this.format === 'volume' ? formatCompact(price) : formatPrice(price, this.precision);
    }
  }

  /** Axis ticks for the current range. */
  ticks(): PriceTick[] {
    if (!this.hasRange || this.height <= 0) return [];
    const target = Math.max(2, this.height / this.options.tickSpacing);
    const mode = this.options.mode;
    const out: PriceTick[] = [];
    if (mode === 'log') {
      const pMin = this.fromInternal(this.min);
      const pMax = this.fromInternal(this.max);
      let values: number[];
      let decimals = -1; // -1: per-value decimals (1-2-5 sequence)
      if (pMax / pMin < 8) {
        const step = niceStep(pMax - pMin, target);
        values = stepTicks(pMin, pMax, step);
        decimals = Math.max(decimalsForStep(step), 0);
      } else {
        values = logTicks(pMin, pMax);
        // Too sparse: fill in intermediate mantissas (spacing filter below removes crowding).
        if (values.length < target / 2) values = logTicks(pMin, pMax, [1, 1.5, 2, 3, 4, 5, 6, 7, 8, 9]);
      }
      let lastY = Infinity;
      for (const p of values) {
        const y = this.priceToY(p);
        if (Math.abs(lastY - y) < this.options.tickSpacing * 0.6) continue;
        lastY = y;
        out.push({
          y,
          price: p,
          label:
            this.format === 'volume'
              ? formatCompact(p)
              : formatPrice(p, decimals >= 0 ? decimals : decimalsForStep(p)),
        });
      }
      return out;
    }
    const step = niceStep(this.max - this.min, target);
    const decimals = decimalsForStep(step);
    for (const v of stepTicks(this.min, this.max, step)) {
      const y = this.internalToY(v);
      let label: string;
      if (mode === 'percent') label = `${v > 0 ? '+' : ''}${v.toFixed(Math.min(decimals, 2))}%`;
      else if (mode === 'indexed') label = v.toFixed(Math.min(decimals, 2));
      else if (this.format === 'volume') label = formatCompact(v);
      else label = formatPrice(v, decimals);
      out.push({ y, price: this.fromInternal(v), label });
    }
    return out;
  }
}
