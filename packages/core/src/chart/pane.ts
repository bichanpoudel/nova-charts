import { PriceScale, type PriceScaleOptions } from '../scales/price-scale';
import type { Series } from '../series/series';

export interface PaneOptions {
  /** Relative height. */
  stretch: number;
  minHeight: number;
}

let paneSeq = 1;

/** A horizontal strip of the chart with its own price scales and series. */
export class Pane {
  readonly id: string;
  options: PaneOptions;
  /** Chart-relative top and height (CSS px), set by layout. */
  top = 0;
  height = 0;
  readonly series: Series[] = [];
  readonly scales = new Map<string, PriceScale>();
  collapsed = false;
  private readonly onChange: () => void;

  constructor(options: Partial<PaneOptions>, onChange: () => void, right?: Partial<PriceScaleOptions>, left?: Partial<PriceScaleOptions>) {
    this.id = `p${paneSeq++}`;
    this.options = { stretch: 1, minHeight: 32, ...options };
    this.onChange = onChange;
    this.scales.set('right', new PriceScale('right', { ...right }, onChange));
    this.scales.set('left', new PriceScale('left', { visible: false, ...left }, onChange));
  }

  scale(id: string): PriceScale {
    let s = this.scales.get(id);
    if (!s) {
      const overlay: Partial<PriceScaleOptions> =
        id === 'volume' ? { marginTop: 0.78, marginBottom: 0, visible: false } : { visible: false };
      s = new PriceScale(id, overlay, this.onChange);
      if (id === 'volume') s.format = 'volume';
      this.scales.set(id, s);
    }
    return s;
  }

  get rightScale(): PriceScale {
    return this.scales.get('right') as PriceScale;
  }

  get leftScale(): PriceScale {
    return this.scales.get('left') as PriceScale;
  }

  /** Visible axes have their own column; overlays share the pane. */
  isScaleVisible(id: string): boolean {
    if (id !== 'left' && id !== 'right') return false;
    const s = this.scales.get(id) as PriceScale;
    if (id === 'right') return s.options.visible;
    return s.options.visible || this.series.some((x) => x.options.priceScaleId === 'left');
  }

  /** Scale used for horizontal grid lines. */
  gridScale(): PriceScale {
    if (this.series.some((s) => s.options.priceScaleId === 'right')) return this.rightScale;
    if (this.series.some((s) => s.options.priceScaleId === 'left')) return this.leftScale;
    return this.rightScale;
  }

  setStretch(stretch: number): void {
    this.options = { ...this.options, stretch: Math.max(0.05, stretch) };
    this.onChange();
  }
}
