import type { BarColumns, Chart, Pane, Series, SeriesType } from '@nova-charts/core';
import { getIndicator } from './registry';
import type { IndicatorBars, IndicatorDefinition, IndicatorInstance, Inputs, PlotKind } from './types';

const SERIES_FOR: Record<PlotKind, SeriesType> = { line: 'line', step: 'step-line', area: 'area', histogram: 'histogram', columns: 'columns' };

interface Entry {
  inst: IndicatorInstance;
  def: IndicatorDefinition;
  key: string;
  pane: Pane | null;
  plots: Series[];
  levels: Series[];
  values: Float64Array[];
}

export interface IndicatorLegendRow {
  id: string;
  title: string;
  hidden: boolean;
  overlay: boolean;
  paneIndex: number;
  values: Array<{ title: string; color: string; text: string }>;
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
  const out = def.compute({ ...bars, intervalMs } as IndicatorBars, resolveInputs(def, inputs));
  return Object.fromEntries(def.plots.map((p, i) => [p.key, out[i] ?? new Float64Array(bars.length).fill(NaN)]));
}

function precisionFor(values: Float64Array[]): number {
  let mx = 0;
  for (const a of values) for (let i = 0; i < a.length; i++) if (Number.isFinite(a[i]!)) mx = Math.max(mx, Math.abs(a[i]!));
  if (mx === 0) return 2;
  return Math.max(mx >= 1000 ? 0 : 2, Math.min(8, 3 - Math.floor(Math.log10(mx))));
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
      const key = JSON.stringify([inst.type, resolveInputs(def, inst.inputs), inst.colors ?? {}]);
      const cur = this.entries.get(inst.id);
      if (cur && cur.key === key && cur.def === def) {
        cur.inst = inst;
        this.applyVisibility(cur);
        continue;
      }
      if (cur) this.removeEntry(inst.id);
      this.createEntry(inst, def, key);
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
          return { title: p.title, color: e.inst.colors?.[p.key] ?? p.color, text: v !== undefined && Number.isFinite(v) ? v.toFixed(prec) : '—' };
        }),
      });
    }
    return rows;
  }

  destroy(): void {
    this.off();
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
    const entry: Entry = { inst, def, key, pane, plots: [], levels: [], values: [] };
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
            lineWidth: p.width ?? 1.5,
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
    for (const s of [...e.plots, ...e.levels]) if (s.options.visible !== vis) s.applyOptions({ visible: vis });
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
    let out: Float64Array[];
    try {
      out = e.def.compute(bars, resolveInputs(e.def, e.inst.inputs));
    } catch {
      out = [];
    }
    e.values = e.def.plots.map((_, i) => out[i] ?? new Float64Array(n).fill(NaN));
    const time = st.time.slice(0, n);
    const none = new Float64Array(n).fill(NaN);
    const prec = e.def.overlay ? main.precision : precisionFor(e.values);
    const cols = (v: Float64Array): BarColumns => ({ time, open: v, high: v, low: v, close: v, volume: none, length: n });
    e.plots.forEach((s, i) => {
      if (s.options.precision !== prec) s.applyOptions({ precision: prec });
      s.setData(cols(e.values[i]!));
    });
    (e.def.levels ?? []).forEach((l, i) => {
      const s = e.levels[i];
      if (s) s.setData(cols(new Float64Array(n).fill(l.value)));
    });
  }
}
