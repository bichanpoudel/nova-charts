import { BRAND } from '../brand';
import type { Bar } from '../model/bar';
import type { BarStore } from '../model/bar-store';
import { Canvas2DBackend } from '../render/canvas2d';
import type { DrawContext, RenderBackend } from '../render/types';
import type { PriceScale, PriceScaleOptions } from '../scales/price-scale';
import { TimeScale, type TimeScaleOptions, type TimeTick, type LogicalRange, type ZoomAnchor } from '../scales/time-scale';
import { PAINTERS } from '../series/painters';
import { Series, sourceValue, type SeriesOptions, type SeriesType } from '../series/series';
import { resolveTheme, type ChartTheme, type ThemeMode } from '../theme/theme';
import { EN_LOCALE, formatCountdown, type ChartLocale } from '../time/format';
import { intervalToMs } from '../time/interval';
import { TickWeight } from '../time/time-weights';
import { Emitter } from '../util/emitter';
import { formatCompact, formatPercent, formatPrice } from '../util/number-format';
import { InteractionController, type ChartInputHandler, type HitRegion, type InteractionHost } from './interaction';

/** Renders into the drawings layer (between series and crosshair). */
export type LayerRenderer = (ctx: DrawContext, chart: Chart) => void;
import { Pane, type PaneOptions } from './pane';

export type CrosshairMode = 'magnet' | 'free' | 'hidden';

export interface CrosshairOptions {
  mode: CrosshairMode;
}

export interface GridOptions {
  vertical: boolean;
  horizontal: boolean;
}

export interface ZoomOptions {
  /** What stays fixed on wheel/keyboard zoom. Ctrl/Cmd + wheel always anchors at the cursor. */
  anchor: ZoomAnchor;
  /** Momentum after a fling: touch only (default), always, or never. */
  inertia: 'touch' | 'always' | 'off';
  /** Show a built-in "Go to live" button when the last bar is off-screen. */
  goToLiveButton: boolean;
}

export interface LegendOptions {
  visible: boolean;
  /** Main title (e.g. the symbol). */
  title: string;
  /** Secondary text after the title (e.g. interval and exchange). */
  subtitle: string;
}

export interface ChartOptions {
  theme: ChartTheme | ThemeMode;
  /** IANA zone, 'UTC' or 'local'. */
  timeZone: string;
  /** Interval string like '1m', '1D'. Inferred from data when omitted. */
  interval?: string;
  crosshair: CrosshairOptions;
  grid: GridOptions;
  timeScale: Partial<TimeScaleOptions>;
  rightPriceScale: Partial<PriceScaleOptions>;
  leftPriceScale: Partial<PriceScaleOptions>;
  legend: LegendOptions;
  zoom: ZoomOptions;
  /** Track the container size with a ResizeObserver. */
  autoSize: boolean;
  width?: number;
  height?: number;
  /** Override devicePixelRatio. */
  pixelRatio?: number;
  ariaLabel: string;
  locale: ChartLocale;
}

export type ChartOptionsInput = Partial<Omit<ChartOptions, 'crosshair' | 'grid' | 'legend' | 'zoom'>> & {
  zoom?: Partial<ZoomOptions>;
  crosshair?: Partial<CrosshairOptions>;
  grid?: Partial<GridOptions>;
  legend?: Partial<LegendOptions>;
};

export const DEFAULT_CHART_OPTIONS: ChartOptions = {
  theme: 'dark',
  timeZone: 'UTC',
  // Price follows the pointer; time snaps to the nearest bar.
  crosshair: { mode: 'free' },
  grid: { vertical: true, horizontal: true },
  timeScale: {},
  rightPriceScale: {},
  leftPriceScale: { visible: false },
  legend: { visible: true, title: '', subtitle: '' },
  zoom: { anchor: 'live', inertia: 'touch', goToLiveButton: true },
  autoSize: true,
  ariaLabel: `${BRAND.name} price chart`,
  locale: EN_LOCALE,
};

export interface CrosshairMoveEvent {
  /** UTC ms, or null when hidden. */
  time: number | null;
  index: number | null;
  price: number | null;
  paneIndex: number;
  point: { x: number; y: number } | null;
  /** Main series bar under the crosshair. */
  bar: Bar | null;
  source: 'pointer' | 'api';
}

export interface ChartClickEvent {
  x: number;
  y: number;
  time: number;
  index: number;
  price: number;
  paneIndex: number;
}

export interface ChartEvents {
  crosshairMove: CrosshairMoveEvent;
  click: ChartClickEvent;
  visibleRangeChange: LogicalRange;
  resize: { width: number; height: number };
  dataChange: { series: Series; kind: 'reset' | 'append' | 'replace' };
  /** Pane positions or sizes changed (after layout). */
  layout: { panes: Array<{ top: number; height: number }> };
  /** Double-click on a pane's plot area (not on an axis or a drawing). */
  doubleClick: { paneIndex: number; x: number; y: number };
  /** Fired when the last bar scrolls on or off screen. */
  liveEdgeChange: { visible: boolean };
  /** A price scale's mode, range or auto-scale state changed. */
  priceScaleChange: { paneIndex: number };
}

export interface RenderStats {
  /** Duration of the last frame (main + overlay), ms. */
  lastFrameMs: number;
  /** Duration of the last main-layer repaint, ms. */
  lastMainMs: number;
  /** Exponential moving average of frame time, ms. */
  avgFrameMs: number;
  frames: number;
  mainFrames: number;
  visibleBars: number;
}

export interface AddSeriesParams {
  paneIndex?: number;
  /** Share the data store of another series (no copy, identity alignment). */
  shareDataWith?: Series;
}

export interface ScreenshotOptions {
  /** Output pixel ratio (defaults to the current device pixel ratio). */
  pixelRatio?: number;
}

const INV_OVERLAY = 1;
const INV_MAIN = 2;
const INV_DRAWINGS = 4;
const SEP = 1;
const TIME_AXIS_H = 28;
const LABEL_H = 20;

type CrosshairInput =
  | { source: 'none' }
  | { source: 'pointer'; x: number; y: number }
  | { source: 'api'; time: number; price: number | null; paneIndex: number };

interface CrosshairState {
  visible: boolean;
  paneIndex: number;
  index: number;
  x: number;
  y: number;
  price: number;
}

/** The chart widget. Create with `createChart(container, options)`. */
export class Chart implements InteractionHost {
  readonly root: HTMLElement;
  readonly ts: TimeScale;
  private readonly backend: RenderBackend;
  private options: ChartOptions;
  private theme: ChartTheme;
  private readonly panes: Pane[] = [];
  private main: Series | null = null;
  private readonly emitter = new Emitter<ChartEvents>();
  private readonly interaction: InteractionController;
  private dirty = INV_MAIN | INV_OVERLAY;
  private raf = 0;
  private width = 0;
  private height = 0;
  private dpr = 1;
  private leftW = 0;
  private rightW = 0;
  private axisW = { left: 56, right: 56 };
  private timeAxisH = TIME_AXIS_H;
  private crossInput: CrosshairInput = { source: 'none' };
  private cross: CrosshairState = { visible: false, paneIndex: -1, index: 0, x: 0, y: NaN, price: NaN };
  private hoverSeparator = -1;
  private ro: ResizeObserver | null = null;
  private countdownTimer: ReturnType<typeof setInterval> | null = null;
  private lastRange: LogicalRange = { from: NaN, to: NaN };
  private readonly timeTicks: TimeTick[] = [];
  private readonly breaks: number[] = [];
  private destroyed = false;
  private liveVisible = true;
  private input: ChartInputHandler | null = null;
  private readonly layerRenderers: LayerRenderer[] = [];
  private shadePredicate: ((time: number) => boolean) | null = null;
  private shadeColor: string | null = null;
  /** Per main-index cache: 0 unknown, 1 plain, 2 shaded. */
  private shadeCache = new Uint8Array(0);
  private scaleLock = false;
  private lockSpacing = 0;
  private liveButton: HTMLButtonElement | null = null;
  private readonly stats: RenderStats = {
    lastFrameMs: 0,
    lastMainMs: 0,
    avgFrameMs: 0,
    frames: 0,
    mainFrames: 0,
    visibleBars: 0,
  };

  constructor(container: HTMLElement, options: ChartOptionsInput = {}) {
    this.options = mergeOptions(DEFAULT_CHART_OPTIONS, options);
    this.theme = resolveTheme(this.options.theme);

    const doc = container.ownerDocument;
    const view = doc.defaultView;
    if (view && view.getComputedStyle(container).position === 'static') container.style.position = 'relative';
    this.root = doc.createElement('div');
    this.root.className = `${BRAND.cssPrefix}-chart`;
    this.root.style.cssText =
      'position:absolute;inset:0;overflow:hidden;outline:none;touch-action:none;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent;cursor:crosshair;';
    this.root.tabIndex = 0;
    this.root.setAttribute('role', 'img');
    this.root.setAttribute('aria-roledescription', 'interactive chart');
    this.root.setAttribute('aria-label', this.options.ariaLabel);
    container.appendChild(this.root);

    this.backend = new Canvas2DBackend(this.root);
    this.ts = new TimeScale(this.options.timeScale, this.options.timeZone, () => this.invalidate(INV_MAIN));
    this.ts.locale = this.options.locale;
    if (this.options.interval) this.ts.intervalMs = intervalToMs(this.options.interval);
    this.addPane();
    this.interaction = new InteractionController(this);

    const w = this.options.width ?? container.clientWidth;
    const h = this.options.height ?? container.clientHeight;
    this.resize(w, h);
    if (this.options.autoSize && typeof ResizeObserver !== 'undefined') {
      this.ro = new ResizeObserver((entries) => {
        const r = entries[0]?.contentRect;
        if (r) this.resize(this.options.width ?? r.width, this.options.height ?? r.height);
      });
      this.ro.observe(container);
    }
    this.countdownTimer = setInterval(() => this.onCountdownTick(), 1000);
    this.liveButton = this.createLiveButton();
  }

  private createLiveButton(): HTMLButtonElement {
    const doc = this.root.ownerDocument;
    const b = doc.createElement('button');
    b.type = 'button';
    b.className = `${BRAND.cssPrefix}-go-live`;
    b.setAttribute('aria-label', 'Go to live (End)');
    b.title = 'Go to live (End)';
    // Own icon: two right chevrons into a bar, 1.5px stroke.
    b.innerHTML =
      '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 7l5 5-5 5M11 7l5 5-5 5M19.5 6v12"/></svg>';
    b.style.cssText =
      'position:absolute;display:none;align-items:center;justify-content:center;width:30px;height:30px;padding:0;border-radius:999px;cursor:pointer;z-index:2;transition:opacity 160ms;';
    b.addEventListener('pointerdown', (e) => e.stopPropagation());
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      this.ts.scrollToRealtime();
      this.root.focus();
    });
    this.root.appendChild(b);
    return b;
  }

  private updateLiveButton(): void {
    const visible = this.ts.isLiveEdgeVisible();
    if (visible !== this.liveVisible) {
      this.liveVisible = visible;
      this.emitter.emit('liveEdgeChange', { visible });
    }
    const b = this.liveButton;
    if (!b) return;
    const show = !visible && this.options.zoom.goToLiveButton;
    b.style.display = show ? 'flex' : 'none';
    if (!show) return;
    const th = this.theme;
    const main = this.panes[0];
    b.style.background = th.crosshairLabelBg;
    b.style.color = th.crosshairLabelText;
    b.style.border = `1px solid ${th.axisBorder}`;
    b.style.left = `${this.leftW + this.ts.width - 30 - 12}px`;
    b.style.top = `${(main ? main.top + main.height : this.height - this.timeAxisH) - 30 - 12}px`;
  }

  /** Reset the time scale (spacing and live edge) and every price scale to auto. */
  resetScales(): void {
    this.ts.reset();
    for (const p of this.panes) for (const sc of p.scales.values()) sc.reset();
  }

  /**
   * Shade the background of bars for which `predicate(time)` is true (e.g. extended
   * hours). Evaluated lazily once per bar. Pass null to clear.
   */
  setBarShading(predicate: ((time: number) => boolean) | null, color?: string): void {
    this.shadePredicate = predicate;
    this.shadeColor = color ?? null;
    this.shadeCache = new Uint8Array(0);
    this.invalidate(INV_MAIN);
  }

  /**
   * Lock the price-to-bar ratio: zooming time scales price by the same factor.
   * Auto-scale is suspended while locked; resetting the price scale unlocks.
   */
  setPriceScaleLock(locked: boolean): void {
    this.scaleLock = locked;
    this.lockSpacing = this.ts.barSpacing;
    if (locked) for (const p of this.panes) p.gridScale().setAutoScale(false);
    this.invalidate(INV_MAIN);
  }

  isPriceScaleLocked(): boolean {
    return this.scaleLock;
  }

  private isShaded(index: number): boolean {
    const pred = this.shadePredicate;
    const m = this.main;
    if (!pred || !m || index < 0 || index >= m.store.length) return false;
    if (this.shadeCache.length < m.store.length) {
      const n = new Uint8Array(Math.max(m.store.length, Math.ceil(this.shadeCache.length * 1.5) + 64));
      n.set(this.shadeCache);
      this.shadeCache = n;
    }
    let v = this.shadeCache[index]!;
    if (v === 0) {
      v = pred(m.store.time[index]!) ? 2 : 1;
      this.shadeCache[index] = v;
    }
    return v === 2;
  }

  private drawShading(ctx: DrawContext, pane: Pane, from: number, to: number): void {
    if (!this.shadePredicate) return;
    const sp = this.ts.barSpacing;
    // Skip when bars are sub-pixel and the run count could explode; shading then reads as noise anyway.
    if (to - from > this.ts.width * 4) return;
    const color = this.shadeColor ?? this.theme.sessionShade;
    let runStart = -1;
    for (let i = from; i <= to + 1; i++) {
      const s = i <= to && this.isShaded(i);
      if (s && runStart < 0) runStart = i;
      else if (!s && runStart >= 0) {
        const x1 = this.leftW + this.ts.indexToX(runStart) - sp / 2;
        const x2 = this.leftW + this.ts.indexToX(i - 1) + sp / 2;
        ctx.fillRect(x1, pane.top, x2 - x1, pane.height, color);
        runStart = -1;
      }
    }
  }

  /** Install a handler that receives pointer/keyboard input before navigation. */
  setInputHandler(handler: ChartInputHandler | null): void {
    this.input = handler;
  }

  inputHandler(): ChartInputHandler | null {
    return this.input;
  }

  /** Add a renderer for the drawings layer. Returns a disposer. */
  addLayerRenderer(renderer: LayerRenderer): () => void {
    this.layerRenderers.push(renderer);
    this.invalidate(INV_DRAWINGS);
    return () => {
      const i = this.layerRenderers.indexOf(renderer);
      if (i >= 0) this.layerRenderers.splice(i, 1);
      this.invalidate(INV_DRAWINGS);
    };
  }

  /** Request a repaint of one layer without touching the others. */
  requestRedraw(layer: 'main' | 'drawings' | 'overlay' = 'main'): void {
    this.invalidate(layer === 'main' ? INV_MAIN : layer === 'drawings' ? INV_DRAWINGS : INV_OVERLAY);
  }

  /** Chart-space y (CSS px) of a price on a pane's scale. */
  priceToY(price: number, paneIndex = 0, scaleId?: string): number {
    const p = this.panes[paneIndex];
    if (!p) return NaN;
    return p.top + (scaleId ? p.scale(scaleId) : p.gridScale()).priceToY(price);
  }

  /** Price at a chart-space y on a pane's scale. */
  yToPrice(y: number, paneIndex = 0, scaleId?: string): number {
    const p = this.panes[paneIndex];
    if (!p) return NaN;
    return (scaleId ? p.scale(scaleId) : p.gridScale()).yToPrice(y - p.top);
  }

  /** Chart-space x of a time (interpolated between bars, extrapolated beyond). */
  timeToX(time: number): number {
    return this.leftW + this.ts.indexToX(this.ts.timeToLogical(time));
  }

  /** Time at a chart-space x. */
  xToTime(x: number): number {
    return this.ts.logicalToTime(this.ts.xToIndex(x - this.leftW));
  }

  /** Whether the last bar is currently on screen. */
  isLiveEdgeVisible(): boolean {
    return this.ts.isLiveEdgeVisible();
  }

  // ======================================================================
  // Public API
  // ======================================================================

  on<K extends keyof ChartEvents>(event: K, handler: (e: ChartEvents[K]) => void): () => void {
    return this.emitter.on(event, handler);
  }

  off<K extends keyof ChartEvents>(event: K, handler: (e: ChartEvents[K]) => void): void {
    this.emitter.off(event, handler);
  }

  timeScale(): TimeScale {
    return this.ts;
  }

  priceScale(id = 'right', paneIndex = 0): PriceScale {
    const pane = this.panes[paneIndex];
    if (!pane) throw new Error(`No pane ${paneIndex}`);
    return pane.scale(id);
  }

  getOptions(): Readonly<ChartOptions> {
    return this.options;
  }

  applyOptions(input: ChartOptionsInput): void {
    const prev = this.options;
    this.options = mergeOptions(prev, input);
    if (input.theme !== undefined) this.theme = resolveTheme(this.options.theme);
    if (input.timeZone !== undefined) this.ts.setTimeZone(this.options.timeZone);
    if (input.interval !== undefined && this.options.interval) this.ts.intervalMs = intervalToMs(this.options.interval);
    if (input.timeScale) this.ts.applyOptions(input.timeScale);
    if (input.locale) this.ts.locale = input.locale;
    if (input.rightPriceScale) for (const p of this.panes) p.rightScale.applyOptions(input.rightPriceScale);
    if (input.leftPriceScale) for (const p of this.panes) p.leftScale.applyOptions(input.leftPriceScale);
    if (input.ariaLabel) this.root.setAttribute('aria-label', input.ariaLabel);
    if (input.width !== undefined || input.height !== undefined) {
      this.resize(this.options.width ?? this.width, this.options.height ?? this.height);
    }
    if (input.crosshair) this.resolveCrosshair();
    this.invalidate(INV_MAIN | INV_OVERLAY);
  }

  setTheme(theme: ChartTheme | ThemeMode): void {
    this.applyOptions({ theme });
  }

  getTheme(): ChartTheme {
    return this.theme;
  }

  /** Add a series. The first series added drives the time axis. */
  addSeries(type: SeriesType, options: Partial<SeriesOptions> = {}, params: AddSeriesParams = {}): Series {
    const paneIndex = params.paneIndex ?? 0;
    while (this.panes.length <= paneIndex) this.addPane();
    const series = new Series(type, options, params.shareDataWith?.store);
    series.paneIndex = paneIndex;
    series.owner = {
      onSeriesChanged: (s, from, kind) => this.onSeriesChanged(s, from, kind),
      onSeriesOptionsChanged: () => this.invalidate(INV_MAIN | INV_OVERLAY),
    };
    (this.panes[paneIndex] as Pane).series.push(series);
    if (!this.main) {
      this.main = series;
      this.syncMainTimes('reset', 0);
    }
    this.invalidate(INV_MAIN | INV_OVERLAY);
    return series;
  }

  removeSeries(series: Series): void {
    for (const p of this.panes) {
      const i = p.series.indexOf(series);
      if (i >= 0) p.series.splice(i, 1);
    }
    series.owner = null;
    if (this.main === series) {
      this.main = this.panes.flatMap((p) => p.series)[0] ?? null;
      this.syncMainTimes('reset', 0);
    }
    this.invalidate(INV_MAIN | INV_OVERLAY);
  }

  mainSeries(): Series | null {
    return this.main;
  }

  series(): Series[] {
    return this.panes.flatMap((p) => p.series);
  }

  addPane(options: Partial<PaneOptions> = {}): Pane {
    const index = this.panes.length;
    const pane = new Pane(
      options,
      () => {
        this.invalidate(INV_MAIN | INV_OVERLAY);
        this.emitter.emit('priceScaleChange', { paneIndex: index });
      },
      this.options.rightPriceScale,
      this.options.leftPriceScale,
    );
    this.panes.push(pane);
    this.invalidate(INV_MAIN | INV_OVERLAY);
    return pane;
  }

  removePane(index: number): void {
    if (index <= 0 || index >= this.panes.length) return; // the main pane stays
    const [pane] = this.panes.splice(index, 1);
    for (const s of pane?.series ?? []) s.owner = null;
    this.panes.forEach((p, i) => p.series.forEach((s) => (s.paneIndex = i)));
    this.invalidate(INV_MAIN | INV_OVERLAY);
  }

  /** Move a pane to another position (the price pane, index 0, stays first). */
  movePane(from: number, to: number): void {
    if (from <= 0 || to <= 0 || from >= this.panes.length || to >= this.panes.length || from === to) return;
    const [p] = this.panes.splice(from, 1);
    this.panes.splice(to, 0, p as Pane);
    this.panes.forEach((q, i) => q.series.forEach((s) => (s.paneIndex = i)));
    this.invalidate(INV_MAIN | INV_OVERLAY | INV_DRAWINGS);
    this.emitter.emit('priceScaleChange', { paneIndex: to });
  }

  pane(index: number): Pane | undefined {
    return this.panes[index];
  }

  paneCount(): number {
    return this.panes.length;
  }

  /** Position the crosshair programmatically (used for multi-chart sync). */
  setCrosshairPosition(time: number, price: number | null = null, paneIndex = 0): void {
    this.crossInput = { source: 'api', time, price, paneIndex };
    this.resolveCrosshair();
    this.invalidate(INV_OVERLAY);
  }

  clearCrosshairPosition(): void {
    this.crossInput = { source: 'none' };
    this.resolveCrosshair();
    this.invalidate(INV_OVERLAY);
  }

  resize(width: number, height: number): void {
    const w = Math.max(0, Math.floor(width));
    const h = Math.max(0, Math.floor(height));
    const dpr = this.options.pixelRatio ?? (typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);
    if (w === this.width && h === this.height && dpr === this.dpr) return;
    this.width = w;
    this.height = h;
    this.dpr = dpr;
    this.backend.resize(w, h, dpr);
    this.invalidate(INV_MAIN | INV_OVERLAY);
    this.emitter.emit('resize', { width: w, height: h });
  }

  /** Render synchronously now (normally rendering is batched per animation frame). */
  forceRender(): void {
    this.dirty |= INV_MAIN | INV_OVERLAY;
    if (this.raf) {
      cancelAnimationFrame(this.raf);
      this.raf = 0;
    }
    this.renderFrame();
  }

  takeScreenshot(opts: ScreenshotOptions = {}): HTMLCanvasElement {
    const target = opts.pixelRatio;
    if (target && target !== this.dpr) {
      const prev = this.dpr;
      this.backend.resize(this.width, this.height, target);
      this.dpr = target;
      this.forceRender();
      const shot = this.backend.snapshot(1, this.theme.background);
      this.backend.resize(this.width, this.height, prev);
      this.dpr = prev;
      this.forceRender();
      return shot;
    }
    this.forceRender();
    return this.backend.snapshot(1, this.theme.background);
  }

  getStats(): Readonly<RenderStats> {
    return this.stats;
  }

  size(): { width: number; height: number } {
    return { width: this.width, height: this.height };
  }

  /** Pane drawing rectangle in chart CSS px. */
  paneRect(index: number): { x: number; y: number; width: number; height: number } | null {
    const p = this.panes[index];
    if (!p) return null;
    return { x: this.leftW, y: p.top, width: this.ts.width, height: p.height };
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    if (this.raf) cancelAnimationFrame(this.raf);
    if (this.countdownTimer) clearInterval(this.countdownTimer);
    this.ro?.disconnect();
    this.interaction.destroy();
    this.backend.destroy();
    this.root.remove();
    this.emitter.clear();
    for (const s of this.series()) s.owner = null;
  }

  // ======================================================================
  // InteractionHost
  // ======================================================================

  hitRegion(x: number, y: number): HitRegion {
    const W = this.width;
    const H = this.height;
    if (x < 0 || y < 0 || x > W || y > H) return { kind: 'none', paneIndex: -1 };
    const timeTop = H - this.timeAxisH;
    if (y >= timeTop) {
      return x >= this.leftW && x <= W - this.rightW ? { kind: 'time-axis', paneIndex: -1 } : { kind: 'none', paneIndex: -1 };
    }
    for (let i = 0; i < this.panes.length; i++) {
      const p = this.panes[i] as Pane;
      if (i > 0 && Math.abs(y - (p.top - SEP / 2)) <= 4) return { kind: 'separator', paneIndex: i, separator: i - 1 };
      if (y >= p.top && y < p.top + p.height) {
        if (x < this.leftW) return { kind: 'price-axis', paneIndex: i, side: 'left' };
        if (x >= W - this.rightW) return { kind: 'price-axis', paneIndex: i, side: 'right' };
        return { kind: 'pane', paneIndex: i };
      }
    }
    return { kind: 'none', paneIndex: -1 };
  }

  paneLeft(): number {
    return this.leftW;
  }

  paneTop(paneIndex: number): number {
    return this.panes[paneIndex]?.top ?? 0;
  }

  paneScale(paneIndex: number, side: 'left' | 'right'): PriceScale {
    return (this.panes[paneIndex] as Pane).scale(side);
  }

  panePrimaryScale(paneIndex: number): PriceScale {
    return (this.panes[paneIndex] as Pane).gridScale();
  }

  setPointer(x: number, y: number): void {
    this.crossInput = { source: 'pointer', x, y };
    this.resolveCrosshair();
    this.invalidate(INV_OVERLAY);
  }

  clearPointer(): void {
    if (this.crossInput.source !== 'pointer') return;
    this.clearCrosshairPosition();
  }

  resizeSeparator(index: number, dy: number): void {
    const a = this.panes[index];
    const b = this.panes[index + 1];
    if (!a || !b) return;
    const ha = Math.max(a.options.minHeight, a.height + dy);
    const hb = Math.max(b.options.minHeight, a.height + b.height - ha);
    const total = a.options.stretch + b.options.stretch;
    const sa = (total * ha) / (ha + hb);
    a.options = { ...a.options, stretch: sa };
    b.options = { ...b.options, stretch: total - sa };
    this.invalidate(INV_MAIN | INV_OVERLAY);
  }

  setHoverSeparator(index: number): void {
    if (index === this.hoverSeparator) return;
    this.hoverSeparator = index;
    this.invalidate(INV_MAIN);
  }

  onClick(x: number, y: number): void {
    const r = this.hitRegion(x, y);
    if (r.kind !== 'pane') return;
    const p = this.panes[r.paneIndex] as Pane;
    const index = this.ts.xToNearestIndex(x - this.leftW);
    this.emitter.emit('click', {
      x,
      y,
      index,
      time: this.ts.timeAt(index),
      price: p.gridScale().yToPrice(y - p.top),
      paneIndex: r.paneIndex,
    });
  }

  onDoubleClick(region: HitRegion, x = NaN, y = NaN): void {
    if (region.kind === 'price-axis') this.paneScale(region.paneIndex, region.side ?? 'right').reset();
    else if (region.kind === 'time-axis') this.ts.reset();
    else if (region.kind === 'pane') this.emitter.emit('doubleClick', { paneIndex: region.paneIndex, x, y });
  }

  inertiaEnabled(pointerType: string): boolean {
    const m = this.options.zoom.inertia;
    return m === 'always' || (m === 'touch' && pointerType !== 'mouse');
  }

  zoomAnchor(): ZoomAnchor {
    return this.options.zoom.anchor;
  }

  invalidateMain(): void {
    this.invalidate(INV_MAIN);
  }

  // ======================================================================
  // Data
  // ======================================================================

  private onSeriesChanged(series: Series, from: number, kind: 'reset' | 'append' | 'replace'): void {
    if (series === this.main) this.syncMainTimes(kind, from);
    if (this.crossInput.source !== 'none') this.resolveCrosshair();
    this.invalidate(INV_MAIN | INV_OVERLAY);
    this.emitter.emit('dataChange', { series, kind });
  }

  private syncMainTimes(kind: 'reset' | 'append' | 'replace', from: number): void {
    const m = this.main;
    if (!m) {
      this.ts.setTimes(new Float64Array(0), 0, 'reset', 0);
      return;
    }
    const st = m.store;
    if (kind === 'reset') this.shadeCache = new Uint8Array(0);
    if (kind === 'reset' && !this.options.interval) this.ts.intervalMs = inferInterval(st);
    const wasEmpty = this.ts.barCount === 0;
    this.ts.setTimes(st.time, st.length, kind, from);
    if (kind === 'reset' && wasEmpty && st.length > 0) {
      this.ts.reset();
    }
  }

  // ======================================================================
  // Rendering
  // ======================================================================

  private invalidate(level: number): void {
    if (this.destroyed) return;
    this.dirty |= level;
    if (!this.raf && typeof requestAnimationFrame !== 'undefined') {
      this.raf = requestAnimationFrame(() => {
        this.raf = 0;
        this.renderFrame();
      });
    }
  }

  private onCountdownTick(): void {
    const m = this.main;
    if (!m || !m.options.countdown || !m.options.lastValueVisible) return;
    if (this.ts.intervalMs >= 86_400_000) return;
    const lv = m.lastValue();
    if (!lv) return;
    const remaining = lv.time + this.ts.intervalMs - Date.now();
    if (remaining > 0 && remaining <= this.ts.intervalMs) this.invalidate(INV_MAIN);
  }

  private renderFrame(): void {
    if (this.destroyed || this.width <= 0 || this.height <= 0) {
      this.dirty = 0;
      return;
    }
    const t0 = performance.now();
    const level = this.dirty;
    this.dirty = 0;
    if (level & INV_MAIN) {
      this.renderMain();
      this.stats.lastMainMs = performance.now() - t0;
      this.stats.mainFrames++;
      // Crosshair depends on scales that may have just changed.
      if (this.crossInput.source !== 'none') this.resolveCrosshair(false);
    }
    if (level & (INV_MAIN | INV_DRAWINGS)) this.renderDrawings();
    this.renderOverlay();
    const dt = performance.now() - t0;
    this.stats.lastFrameMs = dt;
    this.stats.frames++;
    this.stats.avgFrameMs = this.stats.frames === 1 ? dt : this.stats.avgFrameMs * 0.9 + dt * 0.1;
    if (level & INV_MAIN) {
      this.updateLiveButton();
      const r = this.ts.getVisibleLogicalRange();
      if (r.from !== this.lastRange.from || r.to !== this.lastRange.to) {
        this.lastRange = r;
        this.emitter.emit('visibleRangeChange', r);
      }
    }
  }

  private lastLayoutKey = '';

  private layout(): void {
    const W = this.width;
    const H = this.height;
    const anyRight = this.panes.some((p) => p.isScaleVisible('right'));
    const anyLeft = this.panes.some((p) => p.isScaleVisible('left'));
    this.rightW = anyRight ? this.axisW.right : 0;
    this.leftW = anyLeft ? this.axisW.left : 0;
    this.timeAxisH = this.ts.options.visible ? TIME_AXIS_H : 0;
    this.ts.setWidth(Math.max(0, W - this.leftW - this.rightW));
    const n = this.panes.length;
    const avail = Math.max(0, H - this.timeAxisH - SEP * (n - 1));
    const total = this.panes.reduce((acc, p) => acc + p.options.stretch, 0) || 1;
    let y = 0;
    for (let i = 0; i < n; i++) {
      const p = this.panes[i] as Pane;
      const h = i === n - 1 ? Math.max(0, avail - y + SEP * i) : Math.round((avail * p.options.stretch) / total);
      p.top = y;
      p.height = Math.max(0, h);
      y += p.height + SEP;
      for (const s of p.scales.values()) {
        s.top = 0;
        s.height = p.height;
      }
    }
    // Tell the UI when pane geometry changes (legends and controls are positioned from it).
    const key = this.panes.map((p) => `${p.top}:${p.height}`).join('|') + `|${this.leftW}`;
    if (key !== this.lastLayoutKey) {
      this.lastLayoutKey = key;
      if (this.emitter.hasListeners('layout')) queueMicrotask(() => this.emitter.emit('layout', { panes: this.panes.map((p) => ({ top: p.top, height: p.height })) }));
    }
  }

  private autoscale(): void {
    const m = this.main;
    if (!m) return;
    const { from, to } = this.ts.visibleBars();
    this.stats.visibleBars = Math.max(0, to - from + 1);
    for (const pane of this.panes) {
      for (const s of pane.series) {
        s.alignTo(m.store);
        pane.scale(s.options.priceScaleId); // make sure overlay scales exist before fitting
      }
      for (const [id, scale] of pane.scales) {
        let first: Series | null = null;
        let mn = Infinity;
        let mx = -Infinity;
        for (const s of pane.series) {
          if (!s.options.visible || s.options.priceScaleId !== id) continue;
          if (!first) first = s;
          const r = s.minMax(m.store, from, to);
          if (r[0] < mn) mn = r[0];
          if (r[1] > mx) mx = r[1];
        }
        if (!first) continue;
        scale.precision = first.precision;
        scale.format = first.type === 'volume' ? 'volume' : 'price';
        const mode = scale.options.mode;
        if (mode === 'percent' || mode === 'indexed') scale.base = first.firstValueFrom(from, to);
        if (mn <= mx) scale.autoFit(mn, mx);
        else if (scale.isEmpty) scale.autoFit(0, 1);
      }
    }
  }

  private axisFont(): string {
    return `${this.theme.fontSize}px ${this.theme.fontFamily}`;
  }

  private measureAxis(ctx: DrawContext, side: 'left' | 'right'): number {
    const font = this.axisFont();
    let maxW = 0;
    for (const pane of this.panes) {
      if (!pane.isScaleVisible(side)) continue;
      const scale = pane.scale(side);
      for (const t of scale.ticks()) maxW = Math.max(maxW, ctx.measureText(t.label, font));
      for (const s of pane.series) {
        if (s.options.priceScaleId !== side || !s.options.lastValueVisible) continue;
        const lv = s.lastValue();
        if (lv) maxW = Math.max(maxW, ctx.measureText(scale.formatValue(lv.value), font));
      }
      if (this.cross.visible && Number.isFinite(this.cross.price)) {
        maxW = Math.max(maxW, ctx.measureText(scale.formatValue(this.cross.price), font));
      }
    }
    return Math.min(220, Math.max(48, Math.ceil(maxW) + 18));
  }

  private renderMain(): void {
    const ctx = this.backend.layer('main');
    this.layout();
    if (this.scaleLock) {
      if (this.panes.some((p) => p.gridScale().isAutoScale())) this.scaleLock = false;
      else if (this.lockSpacing > 0 && this.ts.barSpacing !== this.lockSpacing) {
        const f = this.lockSpacing / this.ts.barSpacing;
        for (const p of this.panes) p.gridScale().zoom(f);
      }
      this.lockSpacing = this.ts.barSpacing;
    }
    this.autoscale();
    // Axis widths depend on labels, which depend on the range: settle in one extra pass.
    const r = this.measureAxis(ctx, 'right');
    const l = this.measureAxis(ctx, 'left');
    let changed = false;
    if (r > this.axisW.right || r < this.axisW.right - 8) {
      this.axisW.right = r;
      changed = true;
    }
    if (l > this.axisW.left || l < this.axisW.left - 8) {
      this.axisW.left = l;
      changed = true;
    }
    if (changed) {
      this.layout();
      this.autoscale();
    }
    this.drawMain(ctx);
  }

  private drawMain(ctx: DrawContext): void {
    const th = this.theme;
    const W = this.width;
    const px = this.leftW;
    const pw = this.ts.width;
    ctx.clear(th.background);
    const ticks = this.ts.ticks(this.timeTicks);
    const breaks = this.ts.sessionBreaks(this.breaks);
    const m = this.main;
    const { from, to } = this.ts.visibleBars();
    // Paint one bar beyond each edge so partially visible bars are drawn.
    const pFrom = Math.max(0, from - 1);
    const pTo = Math.min(this.ts.barCount - 1, to + 1);

    for (let pi = 0; pi < this.panes.length; pi++) {
      const pane = this.panes[pi] as Pane;
      if (pane.height <= 0) continue;
      ctx.save();
      ctx.clip(px, pane.top, pw, pane.height);
      if (this.options.grid.vertical) {
        for (const t of ticks) ctx.vLine(px + t.x, pane.top, pane.top + pane.height, { color: th.grid });
      }
      if (this.options.grid.horizontal) {
        for (const t of pane.gridScale().ticks()) ctx.hLine(pane.top + t.y, px, px + pw, { color: th.grid });
      }
      const sp = this.ts.barSpacing;
      this.drawShading(ctx, pane, pFrom, pTo);
      for (const b of breaks) {
        ctx.vLine(px + this.ts.indexToX(b) - sp / 2, pane.top, pane.top + pane.height, { color: th.sessionBreak, dash: [4, 4] });
      }
      if (m && pTo >= pFrom) {
        // Volume / overlay-scale series first so they sit behind price.
        const ordered = [...pane.series].sort((a, b) => overlayRank(a) - overlayRank(b));
        for (const s of ordered) {
          if (!s.options.visible) continue;
          const ps = pane.scale(s.options.priceScaleId);
          if (ps.isEmpty) continue;
          PAINTERS[s.type]({
            ctx,
            x0: px,
            y0: pane.top,
            width: pw,
            height: pane.height,
            ts: this.ts,
            ps,
            series: s,
            main: m.store,
            from: pFrom,
            to: pTo,
            visibleFrom: from,
            theme: th,
          });
        }
        this.drawPriceLines(ctx, pane);
      }
      ctx.restore();
      if (pi > 0) {
        const hover = this.hoverSeparator === pi - 1;
        ctx.hLine(pane.top - SEP / 2 - 0.5, 0, W, { color: hover ? th.paneSeparatorHover : th.paneSeparator, width: hover ? 2 : 1 });
      }
    }
    this.drawPriceAxes(ctx);
    this.drawTimeAxis(ctx, ticks);
  }

  private drawPriceLines(ctx: DrawContext, pane: Pane): void {
    const th = this.theme;
    const px = this.leftW;
    const pw = this.ts.width;
    for (const s of pane.series) {
      if (!s.options.visible) continue;
      const ps = pane.scale(s.options.priceScaleId);
      if (s.options.priceLineVisible) {
        const lv = s.lastValue();
        if (lv) {
          const y = pane.top + ps.priceToY(lv.value);
          ctx.hLine(y, px, px + pw, { color: this.valueColor(s, lv.up), dash: [1, 2] });
        }
      }
      if (s.options.prevCloseLineVisible && s === this.main) {
        const pc = this.previousClose(s.store);
        if (Number.isFinite(pc)) {
          ctx.hLine(pane.top + ps.priceToY(pc), px, px + pw, { color: th.prevClose, dash: [6, 4] });
        }
      }
    }
  }

  private previousClose(st: BarStore): number {
    if (this.ts.intervalMs >= 86_400_000) return st.length > 1 ? st.close[st.length - 2]! : NaN;
    for (let i = st.length - 1; i > 0; i--) {
      if (this.ts.weightAt(i) >= TickWeight.Day) return st.close[i - 1]!;
    }
    return NaN;
  }

  private valueColor(s: Series, up: boolean): string {
    const c = s.colors(this.theme);
    if (s.isOhlc || s.type === 'columns' || s.type === 'baseline') return up ? c.up : c.down;
    return c.line;
  }

  private drawPriceAxes(ctx: DrawContext): void {
    const th = this.theme;
    const font = this.axisFont();
    const smallFont = `${th.fontSize - 1}px ${th.fontFamily}`;
    for (const side of ['left', 'right'] as const) {
      const axisW = side === 'left' ? this.leftW : this.rightW;
      if (axisW <= 0) continue;
      const ax = side === 'left' ? 0 : this.width - this.rightW;
      const borderX = side === 'left' ? this.leftW : ax;
      for (const pane of this.panes) {
        if (pane.height <= 0) continue;
        ctx.vLine(borderX, pane.top, pane.top + pane.height, { color: th.axisBorder });
        if (!pane.isScaleVisible(side)) continue;
        const scale = pane.scale(side);
        ctx.save();
        ctx.clip(ax, pane.top, axisW, pane.height);
        const textX = side === 'left' ? ax + axisW - 8 : ax + 8;
        const align = side === 'left' ? 'right' : 'left';
        // Last-value labels win over tick labels they would overlap.
        const taken: number[] = [];
        for (const s of pane.series) {
          if (!s.options.visible || !s.options.lastValueVisible || s.options.priceScaleId !== side) continue;
          const lv = s.lastValue();
          if (lv) taken.push(pane.top + scale.priceToY(lv.value));
        }
        for (const t of scale.ticks()) {
          const y = pane.top + t.y;
          if (y < pane.top + 6 || y > pane.top + pane.height - 6) continue;
          if (taken.some((ty) => Math.abs(ty - y) < LABEL_H / 2 + 6)) continue;
          ctx.text(t.label, textX, y, { color: th.text, font, align, baseline: 'middle' });
        }
        // Collect labels, then spread overlapping ones apart (sorted by price, stacked downwards,
        // shifted back inside the pane). The main series is drawn last so it stays on top.
        const labels: Array<{ s: Series; lv: NonNullable<ReturnType<Series['lastValue']>>; y: number; h: number; countdown: string | null }> = [];
        for (const s of pane.series) {
          if (!s.options.visible || !s.options.lastValueVisible || s.options.priceScaleId !== side) continue;
          const lv = s.lastValue();
          if (!lv || !Number.isFinite(lv.value)) continue;
          const countdown = this.countdownText(s);
          labels.push({ s, lv, y: pane.top + scale.priceToY(lv.value), h: countdown ? LABEL_H + 14 : LABEL_H, countdown });
        }
        labels.sort((p, q) => p.y - q.y);
        for (let i = 1; i < labels.length; i++) {
          const prev = labels[i - 1]!;
          const minY = prev.y - LABEL_H / 2 + prev.h + LABEL_H / 2 + 1;
          if (labels[i]!.y < minY) labels[i]!.y = minY;
        }
        const lastL = labels[labels.length - 1];
        if (lastL) {
          const over = lastL.y - LABEL_H / 2 + lastL.h - (pane.top + pane.height);
          if (over > 0) for (const l of labels) l.y -= over;
        }
        labels.sort((p, q) => (p.s === this.main ? 1 : 0) - (q.s === this.main ? 1 : 0));
        for (const { s, lv, h, countdown, y: ly } of labels) {
          const y = Math.min(pane.top + pane.height - h + LABEL_H / 2, Math.max(pane.top + LABEL_H / 2, ly));
          const bg = this.valueColor(s, lv.up);
          ctx.roundRect(ax + 1, y - LABEL_H / 2, axisW - 2, h, th.radius, bg);
          ctx.text(scale.formatValue(lv.value), textX, y + 0.5, { color: th.labelText, font, align, baseline: 'middle' });
          if (countdown) ctx.text(countdown, textX, y + LABEL_H / 2 + 6, { color: th.labelText, font: smallFont, align, baseline: 'middle' });
        }
        ctx.restore();
      }
    }
  }

  private countdownText(s: Series): string | null {
    if (s !== this.main || !s.options.countdown) return null;
    const iv = this.ts.intervalMs;
    if (iv >= 86_400_000 || iv < 1000) return null;
    const lv = s.lastValue();
    if (!lv) return null;
    const remaining = lv.time + iv - Date.now();
    if (remaining <= 0 || remaining > iv) return null;
    return formatCountdown(remaining);
  }

  private drawTimeAxis(ctx: DrawContext, ticks: TimeTick[]): void {
    if (this.timeAxisH <= 0) return;
    const th = this.theme;
    const top = this.height - this.timeAxisH;
    ctx.hLine(top, 0, this.width, { color: th.axisBorder });
    const px = this.leftW;
    const pw = this.ts.width;
    ctx.save();
    ctx.clip(px, top, pw, this.timeAxisH);
    const font = this.axisFont();
    const strong = `600 ${th.fontSize}px ${th.fontFamily}`;
    for (const t of ticks) {
      const heavy = t.weight >= TickWeight.Day && this.ts.intervalMs < 86_400_000 ? true : t.weight >= TickWeight.Year;
      ctx.text(t.label, px + t.x, top + this.timeAxisH / 2 + 0.5, {
        color: heavy ? th.textStrong : th.text,
        font: heavy ? strong : font,
        align: 'center',
        baseline: 'middle',
      });
    }
    ctx.restore();
  }

  // ---- crosshair + overlay -------------------------------------------------------

  private resolveCrosshair(emit = true): void {
    const prevVisible = this.cross.visible;
    const prevIndex = this.cross.index;
    const prevY = this.cross.y;
    const c = this.cross;
    const input = this.crossInput;
    c.visible = false;
    if (input.source !== 'none' && this.options.crosshair.mode !== 'hidden' && this.main && this.ts.barCount > 0) {
      if (input.source === 'pointer') {
        const r = this.hitRegion(input.x, input.y);
        if (r.kind === 'pane') {
          const pane = this.panes[r.paneIndex] as Pane;
          c.paneIndex = r.paneIndex;
          c.index = this.ts.xToNearestIndex(input.x - this.leftW);
          c.x = this.leftW + this.ts.indexToX(c.index);
          c.y = input.y;
          if (this.options.crosshair.mode === 'magnet') {
            const snapped = this.magnetY(pane, c.index, input.y);
            if (snapped !== null) c.y = snapped;
          }
          c.price = pane.gridScale().yToPrice(c.y - pane.top);
          c.visible = true;
        }
      } else {
        const pane = this.panes[input.paneIndex] ?? (this.panes[0] as Pane);
        c.paneIndex = this.panes.indexOf(pane);
        c.index = this.ts.timeToIndex(input.time);
        c.x = this.leftW + this.ts.indexToX(c.index);
        c.price = input.price ?? NaN;
        c.y = input.price !== null ? pane.top + pane.gridScale().priceToY(input.price) : NaN;
        c.visible = c.x >= this.leftW && c.x <= this.leftW + this.ts.width;
      }
    }
    const changed = c.visible !== prevVisible || c.index !== prevIndex || c.y !== prevY;
    if (emit && changed && this.emitter.hasListeners('crosshairMove')) {
      const bar = c.visible && this.main ? (this.main.store.at(this.main.indexFor(c.index)) ?? null) : null;
      this.emitter.emit('crosshairMove', {
        time: c.visible ? this.ts.timeAt(c.index) : null,
        index: c.visible ? c.index : null,
        price: c.visible && Number.isFinite(c.price) ? c.price : null,
        paneIndex: c.visible ? c.paneIndex : -1,
        point: c.visible ? { x: c.x, y: c.y } : null,
        bar,
        source: input.source === 'api' ? 'api' : 'pointer',
      });
    }
  }

  /** Snap y to the nearest OHLC (or value) of the bar under the cursor. */
  private magnetY(pane: Pane, index: number, y: number): number | null {
    let best: number | null = null;
    let bestD = Infinity;
    for (const s of pane.series) {
      if (!s.options.visible || s.type === 'volume') continue;
      const j = s.indexFor(index);
      if (j < 0) continue;
      const ps = pane.scale(s.options.priceScaleId);
      const st = s.store;
      const consider = (v: number): void => {
        const yy = pane.top + ps.priceToY(v);
        const d = Math.abs(yy - y);
        if (d < bestD) {
          bestD = d;
          best = yy;
        }
      };
      if (s.isOhlc) {
        consider(st.open[j]!);
        consider(st.high[j]!);
        consider(st.low[j]!);
        consider(st.close[j]!);
      } else consider(sourceValue(st, j, s.options.source));
    }
    return best;
  }

  private renderDrawings(): void {
    const ctx = this.backend.layer('drawings');
    ctx.clear();
    if (this.layerRenderers.length === 0) return;
    ctx.save();
    ctx.clip(0, 0, this.width, this.height - this.timeAxisH);
    for (const r of this.layerRenderers) r(ctx, this);
    ctx.restore();
  }

  private renderOverlay(): void {
    const ctx = this.backend.layer('overlay');
    ctx.clear();
    const th = this.theme;
    const c = this.cross;
    if (c.visible) {
      const style = { color: th.crosshair, dash: [4, 4] as const };
      for (const pane of this.panes) {
        if (pane.height > 0) ctx.vLine(c.x, pane.top, pane.top + pane.height, style);
      }
      const pane = this.panes[c.paneIndex];
      if (pane && Number.isFinite(c.y) && c.y >= pane.top && c.y <= pane.top + pane.height) {
        ctx.hLine(c.y, this.leftW, this.leftW + this.ts.width, style);
        this.drawCrosshairPriceLabels(ctx, pane, c.y);
      }
      this.drawCrosshairTimeLabel(ctx, c.x, c.index);
    }
    if (this.options.legend.visible) this.drawLegend(ctx);
  }

  private drawCrosshairPriceLabels(ctx: DrawContext, pane: Pane, y: number): void {
    const th = this.theme;
    const font = this.axisFont();
    for (const side of ['left', 'right'] as const) {
      const w = side === 'left' ? this.leftW : this.rightW;
      if (w <= 0 || !pane.isScaleVisible(side)) continue;
      const scale = pane.scale(side);
      if (scale.isEmpty) continue;
      const x = side === 'left' ? 0 : this.width - this.rightW;
      const label = scale.formatValue(scale.yToPrice(y - pane.top));
      ctx.roundRect(x + 1, y - LABEL_H / 2, w - 2, LABEL_H, th.radius, th.crosshairLabelBg);
      ctx.text(label, side === 'left' ? x + w - 8 : x + 8, y + 0.5, {
        color: th.crosshairLabelText,
        font,
        align: side === 'left' ? 'right' : 'left',
        baseline: 'middle',
      });
    }
  }

  private drawCrosshairTimeLabel(ctx: DrawContext, x: number, index: number): void {
    if (this.timeAxisH <= 0) return;
    const th = this.theme;
    const font = this.axisFont();
    const label = this.ts.formatCrosshairTime(index);
    if (!label) return;
    const w = Math.ceil(ctx.measureText(label, font)) + 16;
    const left = Math.min(this.leftW + this.ts.width - w, Math.max(this.leftW, x - w / 2));
    const top = this.height - this.timeAxisH + 3;
    ctx.roundRect(left, top, w, LABEL_H + 2, th.radius, th.crosshairLabelBg);
    ctx.text(label, left + w / 2, top + (LABEL_H + 2) / 2 + 0.5, { color: th.crosshairLabelText, font, align: 'center', baseline: 'middle' });
  }

  private drawLegend(ctx: DrawContext): void {
    const th = this.theme;
    const m = this.main;
    if (!m) return;
    const fs = th.legendFontSize;
    const font = `${fs}px ${th.fontFamily}`;
    const bold = `600 ${fs + 1}px ${th.fontFamily}`;
    const idx = this.cross.visible ? this.cross.index : this.ts.barCount - 1;
    for (let pi = 0; pi < this.panes.length; pi++) {
      const pane = this.panes[pi] as Pane;
      if (pane.height < 24) continue;
      let y = pane.top + 16;
      const x0 = this.leftW + 10;
      ctx.save();
      ctx.clip(this.leftW, pane.top, this.ts.width, pane.height);
      if (pi === 0) {
        let x = x0;
        const { title, subtitle } = this.options.legend;
        if (title) {
          ctx.text(title, x, y, { color: th.textStrong, font: bold, baseline: 'middle' });
          x += ctx.measureText(title, bold) + 8;
        }
        if (subtitle) {
          ctx.text(subtitle, x, y, { color: th.text, font, baseline: 'middle' });
          x += ctx.measureText(subtitle, font) + 12;
        }
        const j = m.indexFor(idx);
        if (j >= 0) {
          const st = m.store;
          const fmt = (v: number): string => formatPrice(v, m.precision);
          const up = st.close[j]! >= st.open[j]!;
          const col = up ? th.up : th.down;
          if (m.isOhlc) {
            for (const [k, v] of [
              ['O', st.open[j]!],
              ['H', st.high[j]!],
              ['L', st.low[j]!],
              ['C', st.close[j]!],
            ] as const) {
              ctx.text(k, x, y, { color: th.text, font, baseline: 'middle' });
              x += ctx.measureText(k, font) + 3;
              const s = fmt(v);
              ctx.text(s, x, y, { color: col, font, baseline: 'middle' });
              x += ctx.measureText(s, font) + 9;
            }
          } else {
            const s = fmt(sourceValue(st, j, m.options.source));
            const upVsPrev = j === 0 || st.close[j]! >= st.close[j - 1]!;
            ctx.text(s, x, y, { color: this.valueColor(m, upVsPrev), font, baseline: 'middle' });
            x += ctx.measureText(s, font) + 9;
          }
          if (j > 0) {
            const prev = st.close[j - 1]!;
            const ch = st.close[j]! - prev;
            const s = `${ch >= 0 ? '+' : ''}${fmt(ch)} (${formatPercent((ch / prev) * 100)})`;
            ctx.text(s, x, y, { color: ch >= 0 ? th.up : th.down, font, baseline: 'middle' });
          }
        }
        y += 20;
      }
      for (const s of pane.series) {
        if (s === m || !s.options.visible || !s.options.legendVisible) continue;
        const j = s.indexFor(idx);
        if (j < 0) continue;
        const st = s.store;
        let x = x0;
        const title = s.options.title || s.type;
        ctx.text(title, x, y, { color: th.text, font, baseline: 'middle' });
        x += ctx.measureText(title, font) + 6;
        const v = s.type === 'volume' ? st.volume[j]! : s.isOhlc ? st.close[j]! : sourceValue(st, j, s.options.source);
        const text = s.type === 'volume' ? formatCompact(v) : formatPrice(v, s.precision);
        const up = st.close[j]! >= st.open[j]!;
        const color = s.type === 'volume' ? (up ? th.up : th.down) : this.valueColor(s, up);
        ctx.text(text, x, y, { color, font, baseline: 'middle' });
        y += 18;
      }
      ctx.restore();
    }
  }
}

function overlayRank(s: Series): number {
  const id = s.options.priceScaleId;
  return id === 'right' || id === 'left' ? 1 : 0;
}

function inferInterval(st: BarStore): number {
  const n = st.length;
  if (n < 2) return 60_000;
  const diffs: number[] = [];
  for (let i = Math.max(1, n - 200); i < n; i++) diffs.push(st.time[i]! - st.time[i - 1]!);
  diffs.sort((a, b) => a - b);
  return diffs[Math.floor(diffs.length / 2)] || 60_000;
}

function mergeOptions(base: ChartOptions, input: ChartOptionsInput): ChartOptions {
  return {
    ...base,
    ...input,
    crosshair: { ...base.crosshair, ...(input.crosshair ?? {}) },
    grid: { ...base.grid, ...(input.grid ?? {}) },
    legend: { ...base.legend, ...(input.legend ?? {}) },
    zoom: { ...base.zoom, ...(input.zoom ?? {}) },
    timeScale: { ...base.timeScale, ...(input.timeScale ?? {}) },
    rightPriceScale: { ...base.rightPriceScale, ...(input.rightPriceScale ?? {}) },
    leftPriceScale: { ...base.leftPriceScale, ...(input.leftPriceScale ?? {}) },
  } as ChartOptions;
}

/** Create a chart inside `container`. */
export function createChart(container: HTMLElement, options: ChartOptionsInput = {}): Chart {
  return new Chart(container, options);
}
