import type { BarColumns, Chart, DrawContext, Pane, Series, SeriesType } from '@nova-charts/core';
import { getIndicator } from './registry';
import type { FillSpec, IndicatorBars, IndicatorDefinition, IndicatorInstance, IndicatorMark, IndicatorOutput, Inputs, PlotKind } from './types';

const SERIES_FOR: Record<PlotKind, SeriesType> = { line: 'line', step: 'step-line', area: 'area', histogram: 'histogram', columns: 'columns' };

interface Entry {
  inst: IndicatorInstance;
  def: IndicatorDefinition;
  key: string;
  pane: Pane | null;
  plots: Series[];
  levels: Series[];
  values: Float64Array[];
  extra: Omit<IndicatorOutput, 'plots'>;
}

/** Normalise either compute() result shape. */
export function toOutput(r: Float64Array[] | IndicatorOutput): IndicatorOutput {
  return Array.isArray(r) ? { plots: r } : r;
}

export interface IndicatorLegendRow {
  id: string;
  title: string;
  hidden: boolean;
  overlay: boolean;
  paneIndex: number;
  values: Array<{ title: string; color: string; text: string; hidden?: boolean }>;
}

export interface IndicatorManagerOptions {
  /** Minimum ms between recomputes on live updates. Default 150. */
  throttleMs?: number;
}

/** Fill missing inputs with the definition's defaults. */
export function resolveInputs(def: IndicatorDefinition, inputs: Inputs = {}): Inputs {
  const out: Inputs = {};
  for (const i of def.inputs) out[i.key] = inputs[i.key] ?? i.default;
  return out;
}

/** Legend title, e.g. "RSI 14 close". */
export function indicatorTitle(def: IndicatorDefinition, inputs: Inputs): string {
  const r = resolveInputs(def, inputs);
  const parts = def.inputs.filter((i) => i.kind !== 'bool').map((i) => String(r[i.key]));
  return parts.length ? `${def.short} ${parts.join(' ')}` : def.short;
}

/** Run an indicator on bars outside any chart (tests, servers, LLM tools). */
export function computeIndicator(type: string, bars: BarColumns, inputs: Inputs = {}, intervalMs = 60_000): Record<string, Float64Array> {
  const def = getIndicator(type);
  if (!def) throw new Error(`Unknown indicator "${type}"`);
  const out = toOutput(def.compute({ ...bars, intervalMs } as IndicatorBars, resolveInputs(def, inputs))).plots;
  return Object.fromEntries(def.plots.map((p, i) => [p.key, out[i] ?? new Float64Array(bars.length).fill(NaN)]));
}

function precisionFor(values: Float64Array[]): number {
  let mx = 0;
  for (const a of values) for (let i = 0; i < a.length; i++) if (Number.isFinite(a[i]!)) mx = Math.max(mx, Math.abs(a[i]!));
  if (mx === 0) return 2;
  if (mx >= 100_000) return 0;
  if (mx >= 1_000) return 1;
  return Math.max(2, Math.min(8, 3 - Math.floor(Math.log10(mx))));
}

/**
 * Keeps a chart's indicator series in step with a list of instances and with the
 * main series' data. Overlays go on pane 0; others get a pane each, in list order.
 */
export class IndicatorManager {
  private entries = new Map<string, Entry>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private lastRun = 0;
  private readonly throttleMs: number;
  private readonly off: () => void;
  private readonly offLayer: () => void;

  constructor(
    private readonly chart: Chart,
    options: IndicatorManagerOptions = {},
  ) {
    this.throttleMs = options.throttleMs ?? 150;
    this.off = chart.on('dataChange', (e) => {
      if (e.series !== chart.mainSeries()) return;
      if (e.kind === 'reset') this.recompute();
      else this.schedule();
    });
    this.offLayer = chart.addLayerRenderer((ctx) => this.paint(ctx));
  }

  list(): IndicatorInstance[] {
    return [...this.entries.values()].map((e) => e.inst);
  }

  /** Reconcile with `list` (diffed by id). */
  set(list: readonly IndicatorInstance[]): void {
    const keep = new Set(list.map((i) => i.id));
    for (const id of [...this.entries.keys()]) if (!keep.has(id)) this.removeEntry(id);
    for (const inst of list) {
      const def = getIndicator(inst.type);
      if (!def) continue;
      const key = JSON.stringify([inst.type, resolveInputs(def, inst.inputs), inst.colors ?? {}, inst.widths ?? {}]);
      const cur = this.entries.get(inst.id);
      if (cur && cur.key === key && cur.def === def) {
        cur.inst = inst;
        this.applyVisibility(cur);
        continue;
      }
      if (cur) this.removeEntry(inst.id);
      this.createEntry(inst, def, key);
    }
    // Pane order follows list order.
    let k = 1;
    for (const inst of list) {
      const e = this.entries.get(inst.id);
      if (!e?.pane) continue;
      const at = this.paneIndexOf(inst.id);
      if (at > 0 && at !== k) this.chart.movePane(at, k);
      k++;
    }
    if (this.maximized && !this.entries.has(this.maximized)) this.applyMaximize(null);
  }

  private maximized: string | null = null;

  /** The indicator whose pane is maximized, if any. */
  maximizedId(): string | null {
    return this.maximized;
  }

  /** Give one indicator pane (nearly) all the height, or restore the normal split. */
  toggleMaximize(id: string): void {
    this.applyMaximize(this.maximized === id ? null : id);
  }

  private applyMaximize(id: string | null): void {
    const target = id ? this.entries.get(id)?.pane : null;
    this.maximized = target ? id : null;
    for (let i = 0; i < this.chart.paneCount(); i++) {
      const p = this.chart.pane(i)!;
      p.setStretch(target ? (p === target ? 1 : 0.05) : i === 0 ? 1 : 0.3);
    }
  }

  recompute(): void {
    this.lastRun = Date.now();
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    for (const e of this.entries.values()) this.computeEntry(e);
  }

  paneIndexOf(id: string): number {
    const e = this.entries.get(id);
    if (!e || !e.pane) return 0;
    for (let i = 0; i < this.chart.paneCount(); i++) if (this.chart.pane(i) === e.pane) return i;
    return 0;
  }

  /** Values at a main-series index (the last bar when index is null) for legends. */
  legend(index: number | null): IndicatorLegendRow[] {
    const rows: IndicatorLegendRow[] = [];
    for (const e of this.entries.values()) {
      const at = index ?? (e.values[0]?.length ?? 0) - 1;
      const prec = e.plots[0]?.options.precision ?? 2;
      rows.push({
        id: e.inst.id,
        title: indicatorTitle(e.def, e.inst.inputs),
        hidden: !!e.inst.hidden,
        overlay: e.def.overlay,
        paneIndex: this.paneIndexOf(e.inst.id),
        values: e.def.plots.map((p, i) => {
          const v = e.values[i]?.[at];
          return { title: p.title, color: e.inst.colors?.[p.key] ?? p.color, text: v !== undefined && Number.isFinite(v) ? v.toFixed(prec) : '—', ...(e.inst.plotHidden?.[p.key] ? { hidden: true } : {}) };
        }),
      });
    }
    return rows;
  }

  destroy(): void {
    this.off();
    this.offLayer();
    if (this.timer) clearTimeout(this.timer);
    for (const id of [...this.entries.keys()]) this.removeEntry(id);
  }

  // ------------------------------------------------------------------

  private schedule(): void {
    if (this.timer) return;
    const wait = Math.max(0, this.throttleMs - (Date.now() - this.lastRun));
    this.timer = setTimeout(() => this.recompute(), wait);
  }

  private createEntry(inst: IndicatorInstance, def: IndicatorDefinition, key: string): void {
    const pane = def.overlay ? null : this.chart.addPane({ stretch: 0.3, minHeight: 48 });
    const entry: Entry = { inst, def, key, pane, plots: [], levels: [], values: [], extra: {} };
    this.entries.set(inst.id, entry);
    const paneIndex = this.paneIndexOf(inst.id);
    for (const p of def.plots) {
      const color = inst.colors?.[p.key] ?? p.color;
      entry.plots.push(
        this.chart.addSeries(
          SERIES_FOR[p.kind],
          {
            title: p.title,
            lineColor: color,
            lineWidth: inst.widths?.[p.key] ?? p.width ?? 1.5,
            upColor: color,
            downColor: inst.colors?.[`${p.key}:2`] ?? p.color2 ?? color,
            areaTopColor: color.startsWith('#') ? `${color}55` : color,
            areaBottomColor: 'rgba(0,0,0,0)',
            priceLineVisible: false,
            prevCloseLineVisible: false,
            countdown: false,
            legendVisible: false,
            lastValueVisible: true,
          },
          { paneIndex },
        ),
      );
    }
    for (const l of def.levels ?? []) {
      entry.levels.push(
        this.chart.addSeries('line', { title: '', lineColor: l.color ?? 'rgba(120,123,134,0.45)', lineWidth: 1, priceLineVisible: false, countdown: false, legendVisible: false, lastValueVisible: false, prevCloseLineVisible: false }, { paneIndex }),
      );
    }
    this.computeEntry(entry);
    this.applyVisibility(entry);
  }

  private removeEntry(id: string): void {
    const e = this.entries.get(id);
    if (!e) return;
    for (const s of [...e.plots, ...e.levels]) this.chart.removeSeries(s);
    if (e.pane) {
      const i = this.paneIndexOf(id);
      if (i > 0) this.chart.removePane(i);
    }
    this.entries.delete(id);
  }

  private applyVisibility(e: Entry): void {
    const vis = !e.inst.hidden;
    e.plots.forEach((s, i) => {
      const v = vis && !e.inst.plotHidden?.[e.def.plots[i]!.key];
      if (s.options.visible !== v) s.applyOptions({ visible: v });
    });
    for (const s of e.levels) if (s.options.visible !== vis) s.applyOptions({ visible: vis });
  }

  private computeEntry(e: Entry): void {
    const main = this.chart.mainSeries();
    const st = main?.store;
    if (!main || !st || st.length === 0) {
      e.values = [];
      return;
    }
    const n = st.length;
    const bars = { time: st.time, open: st.open, high: st.high, low: st.low, close: st.close, volume: st.volume, length: n, intervalMs: this.chart.timeScale().intervalMs } as IndicatorBars;
    let res: IndicatorOutput;
    try {
      res = toOutput(e.def.compute(bars, resolveInputs(e.def, e.inst.inputs)));
    } catch (err) {
      // Surface script/indicator failures to developers without breaking the chart.
      console.warn(`[indicators] ${e.def.name} failed:`, err);
      res = { plots: [] };
    }
    const out = res.plots;
    e.extra = res;
    e.values = e.def.plots.map((_, i) => out[i] ?? new Float64Array(n).fill(NaN));
    const time = st.time.slice(0, n);
    const none = new Float64Array(n).fill(NaN);
    const prec = e.def.overlay ? main.precision : precisionFor(e.values);
    const cols = (v: Float64Array): BarColumns => ({ time, open: v, high: v, low: v, close: v, volume: none, length: n });
    e.plots.forEach((s, i) => {
      if (s.options.precision !== prec) s.applyOptions({ precision: prec });
      // Plots with per-bar colours are painted by the layer; the series keeps scaling and the axis label.
      const spec = e.def.plots[i]!;
      const perBar = !!res.colors?.[i];
      const base = e.inst.colors?.[spec.key] ?? spec.color;
      const width = perBar && (spec.kind === 'line' || spec.kind === 'step') ? 0 : (e.inst.widths?.[spec.key] ?? spec.width ?? 1.5);
      const hide = perBar && spec.kind !== 'line' && spec.kind !== 'step' ? 'rgba(0,0,0,0)' : null;
      if (s.options.lineColor !== base || s.options.lineWidth !== width || hide) s.applyOptions({ lineColor: base, lineWidth: width, upColor: hide ?? base, downColor: hide ?? spec.color2 ?? base });
      s.setData(cols(e.values[i]!));
    });
    (e.def.levels ?? []).forEach((l, i) => {
      const s = e.levels[i];
      const v = res.levels?.[i] ?? l.value;
      if (s) s.setData(cols(new Float64Array(n).fill(v)));
    });
    this.chart.requestRedraw('drawings');
  }

  // ------------------------------------------------------------------
  // Layer: fills, per-bar colours, background, markers

  private paint(ctx: DrawContext): void {
    const main = this.chart.mainSeries();
    if (!main || this.entries.size === 0) return;
    const ts = this.chart.timeScale();
    const { from, to } = ts.visibleBars();
    if (to < from) return;
    const x0 = this.chart.paneLeft();
    const xOf = (i: number): number => x0 + ts.indexToX(i);
    const sp = ts.barSpacing;
    for (const e of this.entries.values()) {
      if (e.inst.hidden) continue;
      const pi = this.paneIndexOf(e.inst.id);
      const pane = this.chart.pane(pi);
      if (!pane) continue;
      const scaleId = e.plots[0]?.options.priceScaleId;
      const yOf = (v: number): number => this.chart.priceToY(v, pi, scaleId);
      const ex = e.extra;
      ctx.save();
      ctx.clip(x0, pane.top, ts.width, pane.height);
      if (ex.background) {
        for (let i = from; i <= to; i++) {
          const c = ex.background[i];
          if (c) ctx.fillRect(xOf(i) - sp / 2, pane.top, sp + 0.5, pane.height, c);
        }
      }
      const fills: FillSpec[] = [...(e.def.fills ?? []), ...(ex.fills ?? [])];
      for (const f of fills) this.paintFill(ctx, e, f, from, to, xOf, yOf);
      ex.colors?.forEach((cols, k) => {
        const v = e.values[k];
        const spec = e.def.plots[k];
        if (!cols || !v || !spec || e.inst.plotHidden?.[spec.key]) return;
        if (spec.kind === 'histogram' || spec.kind === 'columns') {
          const base = spec.kind === 'histogram' ? yOf(0) : pane.top + pane.height;
          const bw = Math.max(1, sp * 0.7);
          for (let i = from; i <= to; i++) {
            const y = yOf(v[i]!);
            if (!Number.isFinite(y)) continue;
            ctx.fillRect(xOf(i) - bw / 2, Math.min(y, base), bw, Math.max(1, Math.abs(base - y)), cols[i] ?? spec.color);
          }
          return;
        }
        const w = e.inst.widths?.[spec.key] ?? spec.width ?? 1.5;
        for (let i = Math.max(1, from); i <= to; i++) {
          const a = v[i - 1]!;
          const b = v[i]!;
          if (!Number.isFinite(a) || !Number.isFinite(b)) continue;
          ctx.line(xOf(i - 1), yOf(a), xOf(i), yOf(b), { color: cols[i] ?? spec.color, width: w });
        }
      });
      ctx.restore();
      if (ex.marks?.length) this.paintMarks(ctx, ex.marks, from, to, xOf, yOf, pane.top, pane.height, main.store, pi);
    }
  }

  private paintFill(ctx: DrawContext, e: Entry, f: FillSpec, from: number, to: number, xOf: (i: number) => number, yOf: (v: number) => number): void {
    const series = (s: string | number): ((i: number) => number) => {
      if (typeof s === 'number') return () => s;
      const arr = e.values[e.def.plots.findIndex((p) => p.key === s)];
      return arr ? (i) => arr[i]! : () => NaN;
    };
    const A = series(f.a);
    const B = series(f.b);
    let xs: number[] = [];
    let y1: number[] = [];
    let y2: number[] = [];
    let up: boolean | null = null;
    const flush = (): void => {
      if (xs.length > 1) ctx.fillBetween(xs, y1, y2, xs.length, up === false && f.colorDown ? f.colorDown : f.color);
      xs = [];
      y1 = [];
      y2 = [];
    };
    for (let i = from; i <= to; i++) {
      const a = A(i);
      const b = B(i);
      if (!Number.isFinite(a) || !Number.isFinite(b)) {
        flush();
        up = null;
        continue;
      }
      const isUp = a >= b;
      if (f.colorDown && up !== null && isUp !== up && xs.length) {
        // end the run at the crossing so the two colours meet cleanly
        const pa = A(i - 1);
        const pb = B(i - 1);
        const t = (pa - pb) / (pa - pb - (a - b));
        const xc = xOf(i - 1) + (xOf(i) - xOf(i - 1)) * t;
        const yc = yOf(pa + (a - pa) * t);
        xs.push(xc);
        y1.push(yc);
        y2.push(yc);
        flush();
        xs.push(xc);
        y1.push(yc);
        y2.push(yc);
      }
      up = isUp;
      xs.push(xOf(i));
      y1.push(yOf(a));
      y2.push(yOf(b));
    }
    flush();
  }

  private paintMarks(ctx: DrawContext, marks: IndicatorMark[], from: number, to: number, xOf: (i: number) => number, yOf: (v: number) => number, top: number, height: number, bars: BarColumns, pi: number): void {
    let lo = 0;
    let hi = marks.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (marks[mid]!.index < from) lo = mid + 1;
      else hi = mid;
    }
    const font = '11px system-ui, sans-serif';
    for (let k = lo; k < marks.length && marks[k]!.index <= to; k++) {
      const m = marks[k]!;
      const s = m.size ?? 8;
      const x = xOf(m.index);
      const onMain = pi === 0;
      let y: number;
      let dir = 0;
      if (m.at === 'above') {
        y = (onMain ? yOf(bars.high[m.index]!) : yOf(m.price ?? NaN)) - 4;
        dir = -1;
      } else if (m.at === 'below') {
        y = (onMain ? yOf(bars.low[m.index]!) : yOf(m.price ?? NaN)) + 4;
        dir = 1;
      } else if (m.at === 'top') {
        y = top + 4;
        dir = 1;
      } else if (m.at === 'bottom') {
        y = top + height - 4;
        dir = -1;
      } else y = yOf(m.price ?? NaN);
      if (!Number.isFinite(y)) continue;
      const cy = dir === 0 ? y : y + (dir * s) / 2;
      const poly = (pts: Array<[number, number]>): void =>
        ctx.path([['M', pts[0]![0], pts[0]![1]], ...pts.slice(1).map(([px, py]): ['L', number, number] => ['L', px, py]), ['Z']], null, m.color);
      switch (m.shape) {
        case 'triangleup':
        case 'arrowup':
          poly([[x, cy - s / 2], [x + s / 2, cy + s / 2], [x - s / 2, cy + s / 2]]);
          break;
        case 'triangledown':
        case 'arrowdown':
          poly([[x, cy + s / 2], [x + s / 2, cy - s / 2], [x - s / 2, cy - s / 2]]);
          break;
        case 'diamond':
          poly([[x, cy - s / 2], [x + s / 2, cy], [x, cy + s / 2], [x - s / 2, cy]]);
          break;
        case 'square':
          ctx.fillRect(x - s / 2, cy - s / 2, s, s, m.color);
          break;
        case 'cross':
          ctx.line(x - s / 2, cy, x + s / 2, cy, { color: m.color, width: 2 });
          ctx.line(x, cy - s / 2, x, cy + s / 2, { color: m.color, width: 2 });
          break;
        case 'xcross':
          ctx.line(x - s / 2, cy - s / 2, x + s / 2, cy + s / 2, { color: m.color, width: 2 });
          ctx.line(x - s / 2, cy + s / 2, x + s / 2, cy - s / 2, { color: m.color, width: 2 });
          break;
        case 'flag':
          ctx.line(x - s / 3, cy - s / 2, x - s / 3, cy + s / 2, { color: m.color, width: 1.5 });
          poly([[x - s / 3, cy - s / 2], [x + s / 2, cy - s / 4], [x - s / 3, cy]]);
          break;
        case 'char':
          ctx.text(m.char ?? '•', x, cy, { color: m.color, font: `${Math.max(10, s + 4)}px system-ui, sans-serif`, align: 'center', baseline: 'middle' });
          break;
        case 'labelup':
        case 'labeldown': {
          const t = m.text ?? '';
          const w = Math.max(s * 2, ctx.measureText(t, font) + 8);
          const h = 16;
          const yy = m.shape === 'labelup' ? cy : cy - h;
          ctx.roundRect(x - w / 2, yy, w, h, 3, m.color);
          ctx.text(t, x, yy + h / 2, { color: '#ffffff', font, align: 'center', baseline: 'middle' });
          continue;
        }
        default:
          ctx.circles([x], [cy], 1, s / 2, m.color);
      }
      if (m.text) ctx.text(m.text, x, dir < 0 ? cy - s / 2 - 2 : cy + s / 2 + 2, { color: m.color, font, align: 'center', baseline: dir < 0 ? 'bottom' : 'top' });
    }
  }
}
