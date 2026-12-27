import { describe, expect, it, vi } from 'vitest';
import { BarStore, Series, type Bar, type BarColumns, type Chart, type SeriesOptions, type SeriesType } from '@nova-charts/core';
import { BUILT_IN_INDICATORS, computeIndicator, IndicatorManager, registerBuiltInIndicators, registerIndicator, ta, unregisterIndicator, type IndicatorDefinition, type Inputs } from './index';
import { resolveInputs, toOutput } from './manager';
import { SharedColumns, Tail } from './tail';

registerBuiltInIndicators();

const HOUR = 3_600_000;
const T0 = Date.UTC(2026, 0, 5);
let seed = 11;
const rnd = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;

function nextBar(prev: Bar | undefined, time: number): Bar {
  const open = prev?.close ?? 100;
  // Flat bars, repeated closes and missing volume hit the special cases.
  const close = rnd() < 0.1 ? open : open * (1 + (rnd() - 0.5) * 0.04);
  const spread = rnd() < 0.1 ? 0 : rnd();
  return { time, open, close, high: Math.max(open, close) + spread, low: Math.min(open, close) - spread, volume: rnd() < 0.1 ? NaN : Math.round(rnd() * 1000) };
}
function bars(n: number, from = 0): Bar[] {
  const out: Bar[] = [];
  for (let i = 0; i < n; i++) out.push(nextBar(out[i - 1], T0 + (from + i) * HOUR));
  return out;
}
/** One live event: the last bar changes, or a new one starts. */
function tick(last: Bar, append: boolean): Bar {
  if (append) return nextBar(last, last.time + HOUR);
  const close = last.close * (1 + (rnd() - 0.5) * 0.02);
  return { ...last, close, high: Math.max(last.high, close), low: Math.min(last.low, close), volume: (last.volume || 0) + 5 };
}

/** Bit-for-bit comparison (toEqual on every array would be slow and hides the position). */
function firstDiff(a: ArrayLike<number>, b: ArrayLike<number>, n = b.length): number {
  for (let i = 0; i < n; i++) if (!Object.is(a[i], b[i])) return i;
  return -1;
}

const incremental = BUILT_IN_INDICATORS.filter((d) => d.incremental);

/** Defaults, plus short windows with each option of the select inputs. */
function variants(d: IndicatorDefinition): Inputs[] {
  const out: Inputs[] = [{}];
  const short = Object.fromEntries(d.inputs.filter((i) => i.kind === 'int').map((i, k) => [i.key, 2 + k]));
  if (Object.keys(short).length) out.push(short);
  for (const i of d.inputs) if (i.kind === 'select') for (const o of i.options ?? []) out.push({ ...short, [i.key]: o });
  return out;
}

describe('tail updates of indicators', () => {
  it('covers the library, except the two that read or rewrite settled bars', () => {
    expect(BUILT_IN_INDICATORS.filter((d) => !d.incremental).map((d) => d.id).sort()).toEqual(['ichimoku', 'zigzag']);
  });

  it('every incremental indicator continues to exactly the full result', () => {
    for (const start of [1, 130]) {
      const st = new BarStore();
      st.setBars(bars(start));
      const shared = new SharedColumns();
      const runs = incremental.flatMap((d) => variants(d).map((v) => ({ d, inputs: resolveInputs(d, v), tail: new Tail(shared) })));
      const view = (): BarColumns & { intervalMs: number } => ({ ...st.toColumnsCopy(), intervalMs: HOUR });
      const first = view();
      for (const r of runs) r.tail.run(first, st.version, false, () => r.d.compute(first, r.inputs));
      for (let step = 0; step < 60; step++) {
        // Between two runs: a few changes of the last bar, new bars, or several of both.
        const events = 1 + Math.floor(rnd() * 3);
        for (let k = 0; k < events; k++) st.update(tick(st.last()!, rnd() < 0.6));
        const b = view();
        for (const r of runs) {
          const got = toOutput(r.tail.run(b, st.version, true, () => r.d.compute(b, r.inputs))).plots;
          // Compare against a full run now and then, and always at the end.
          if (step % 6 !== 5) continue;
          const want = toOutput(r.d.compute(b, r.inputs)).plots;
          want.forEach((w, i) => {
            expect(got[i]!.length, r.d.id).toBe(b.length);
            expect(firstDiff(got[i]!, w), `${r.d.id} ${JSON.stringify(r.inputs)} plot ${i} at ${b.length} bars`).toBe(-1);
          });
        }
      }
    }
  }, 60_000);
});

// ---------------------------------------------------------------------------------------

/** The parts of Chart the manager uses, with real series and no canvas. */
function stubChart() {
  const all: Series[] = [];
  const panes = [{ setStretch: () => undefined }];
  let handler: (e: { series: Series; kind: string; from: number }) => void = () => undefined;
  const scale = { intervalMs: HOUR };
  const chart = {
    on: (_: string, h: typeof handler) => ((handler = h), () => undefined),
    addLayerRenderer: () => () => undefined,
    mainSeries: () => all[0] ?? null,
    timeScale: () => scale,
    requestRedraw: () => undefined,
    addPane: () => (panes.push({ setStretch: () => undefined }), panes[panes.length - 1]),
    removePane: (i: number) => void panes.splice(i, 1),
    movePane: () => undefined,
    pane: (i: number) => panes[i],
    paneCount: () => panes.length,
    addSeries: (type: SeriesType, o: Partial<SeriesOptions>) => {
      const s = new Series(type, o);
      s.owner = { onSeriesChanged: (series, from, kind) => handler({ series, kind, from }), onSeriesOptionsChanged: () => undefined };
      all.push(s);
      return s;
    },
    removeSeries: (s: Series) => void all.splice(all.indexOf(s), 1),
  };
  const main = chart.addSeries('candles', {});
  return { chart: chart as unknown as Chart, main, all, scale };
}

describe('IndicatorManager live updates', () => {
  const IDS = ['sma', 'rsi', 'macd', 'bollinger', 'atr', 'obv', 'vwap', 'supertrend', 'psar', 'pivots-standard', 'atr-bands', 'volume', 'zigzag', 'ichimoku'];
  const instances = (hidden: string[] = []) => IDS.map((id) => ({ id, type: id, inputs: {}, ...(hidden.includes(id) ? { hidden: true } : {}) }));

  /** Every plot and level series equals a full computation on the main series' bars. */
  function check(c: ReturnType<typeof stubChart>, note: string, skip: string[] = []): void {
    const b = c.main.store.toColumnsCopy();
    let k = 1;
    for (const id of IDS) {
      const d = BUILT_IN_INDICATORS.find((x) => x.id === id)!;
      const want = computeIndicator(id, b, {}, c.scale.intervalMs);
      const wantAll = [...d.plots.map((p) => want[p.key]!), ...(d.levels ?? []).map((l) => new Float64Array(b.length).fill(l.value))];
      wantAll.forEach((w, i) => {
        const s = c.all[k++]!;
        if (skip.includes(id)) return;
        expect(s.store.length, `${note}: ${id}`).toBe(b.length);
        expect(firstDiff(s.store.close, w), `${note}: ${id} series ${i}`).toBe(-1);
        expect(firstDiff(s.store.time, b.time), `${note}: ${id} time`).toBe(-1);
        // Range cache and alignment follow the tail.
        const brute = [...w].filter(Number.isFinite);
        s.alignTo(c.main.store);
        const [lo, hi] = s.minMax(c.main.store, 0, b.length - 1);
        if (brute.length && s.type !== 'histogram') expect([lo, hi], `${note}: ${id} range`).toEqual([Math.min(...brute), Math.max(...brute)]);
        expect([s.indexFor(0), s.indexFor(b.length - 1)]).toEqual([0, b.length - 1]);
      });
    }
  }

  it('matches a full recompute through ticks, new bars, prepended history and new data', () => {
    vi.useFakeTimers();
    try {
      const c = stubChart();
      c.main.setData(bars(200, 1000));
      const mgr = new IndicatorManager(c.chart);
      mgr.set(instances());
      check(c, 'added');
      const live = (steps: number): void => {
        for (let i = 0; i < steps; i++) {
          c.main.update(tick(c.main.store.last()!, rnd() < 0.5));
          if (rnd() < 0.5) vi.advanceTimersByTime(2000);
        }
        vi.advanceTimersByTime(2000);
      };
      live(200); // outgrows the spare capacity
      check(c, 'live');
      const older = bars(300, 700);
      c.main.setData([...older, ...c.main.store.toArray()]);
      check(c, 'history prepended');
      live(20);
      check(c, 'live after prepending');
      const cur = c.main.store.toColumnsCopy();
      cur.close[50] = cur.close[50]! * 1.01;
      c.main.setData(cur);
      check(c, 'an old bar corrected');
      c.main.setData(bars(80, 5000));
      check(c, 'other data');
      live(20);
      check(c, 'live on other data');
      c.scale.intervalMs = 24 * HOUR;
      c.main.update(tick(c.main.store.last()!, false));
      vi.advanceTimersByTime(2000);
      check(c, 'other interval');
      mgr.destroy();
    } finally {
      vi.useRealTimers();
    }
  });

  it('continues when known bars are delivered again with a new tail (transformed styles)', () => {
    vi.useFakeTimers();
    try {
      const c = stubChart();
      const raw = new BarStore();
      raw.setBars(bars(150));
      c.main.setData(raw.toColumnsCopy());
      const mgr = new IndicatorManager(c.chart);
      mgr.set(instances());
      for (let i = 0; i < 60; i++) {
        raw.update(tick(raw.last()!, rnd() < 0.5));
        c.main.setData(raw.toColumnsCopy());
      }
      // Incremental ones are already there; the others follow within the throttle.
      check(c, 're-delivered', ['zigzag', 'ichimoku']);
      vi.advanceTimersByTime(2000);
      check(c, 're-delivered, settled');
      mgr.destroy();
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not starve slow indicators when known bars are re-delivered faster than the throttle', () => {
    vi.useFakeTimers();
    try {
      const c = stubChart();
      const raw = new BarStore();
      raw.setBars(bars(50));
      c.main.setData(raw.toColumnsCopy());
      const compute = vi.fn((b: BarColumns) => [b.close.slice(0, b.length)]);
      registerIndicator({ id: 'test-slow', name: 'x', short: 'x', category: 'other', overlay: true, inputs: [], plots: [{ key: 'v', title: 'v', kind: 'line', color: 'red' }], compute });
      const mgr = new IndicatorManager(c.chart);
      mgr.set([{ id: 'a', type: 'test-slow', inputs: {} }]);
      for (let i = 0; i < 100; i++) {
        raw.update(tick(raw.last()!, false));
        c.main.setData(raw.toColumnsCopy());
        vi.advanceTimersByTime(16);
      }
      expect(compute.mock.calls.length).toBeGreaterThan(5);
      expect(compute.mock.calls.length).toBeLessThan(15);
      mgr.destroy();
    } finally {
      vi.useRealTimers();
      unregisterIndicator('test-slow');
    }
  });

  it('computes nothing while hidden, shows no old value, and is current when shown', () => {
    vi.useFakeTimers();
    try {
      const c = stubChart();
      c.main.setData(bars(200));
      const mgr = new IndicatorManager(c.chart);
      mgr.set(instances());
      const hidden = ['sma', 'macd', 'atr-bands', 'zigzag'];
      mgr.set(instances(hidden));
      const before = c.all[1]!.store.version;
      for (let i = 0; i < 150; i++) {
        c.main.update(tick(c.main.store.last()!, rnd() < 0.7));
        vi.advanceTimersByTime(200);
      }
      expect(c.all[1]!.store.version).toBe(before);
      check(c, 'others', hidden);
      const row = mgr.legend(null).find((r) => r.id === 'sma')!;
      expect(row.values.map((v) => v.text)).toEqual(['—']);
      mgr.set(instances());
      check(c, 'shown again');
      expect(mgr.legend(null).find((r) => r.id === 'sma')!.values[0]!.text).not.toBe('—');
      mgr.set(instances(hidden));
      c.main.setData(bars(90, 9000));
      mgr.set(instances());
      check(c, 'shown after other data');
      // Added while hidden: nothing to draw until it is shown.
      mgr.set([]);
      mgr.set([{ id: 'sma', type: 'sma', inputs: {}, hidden: true }]);
      expect(c.all[1]!.store.length).toBe(0);
      mgr.set([{ id: 'sma', type: 'sma', inputs: {} }]);
      expect(c.all[1]!.store.length).toBe(90);
      mgr.destroy();
    } finally {
      vi.useRealTimers();
    }
  });

  it('works on settled bars only once, and recovers from failures and wrong flags', () => {
    vi.useFakeTimers();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      let reads = 0;
      let fail = false;
      let shape = 0;
      const plot = { key: 'v', title: 'v', kind: 'line', color: 'red' } as const;
      const base = { name: 'x', short: 'x', category: 'other', overlay: true, incremental: true, inputs: [], plots: [plot] } as const;
      registerIndicator({ ...base, id: 'test-count', inputs: [], plots: [plot], compute: (b) => {
        if (fail) throw new Error('boom');
        return [ta.each(b.length, (i) => (reads++, b.close[i]! * 2))];
      } });
      // Claims to be incremental but changes its calls from run to run.
      registerIndicator({ ...base, id: 'test-shape', inputs: [], plots: [plot], compute: (b) => {
        const a = ta.source(b, 'close');
        return [shape++ % 2 ? ta.sma(ta.ema(a, 3), 3) : ta.sma(a, 3)];
      } });
      const c = stubChart();
      c.main.setData(bars(500));
      const mgr = new IndicatorManager(c.chart);
      mgr.set([{ id: 'a', type: 'test-count', inputs: {} }, { id: 'b', type: 'test-shape', inputs: {} }]);
      const step = (append: boolean): void => {
        c.main.update(tick(c.main.store.last()!, append));
        vi.advanceTimersByTime(2000);
      };
      const right = (): void => expect(firstDiff(c.all[1]!.store.close, c.main.store.toColumnsCopy().close.map((v) => v * 2))).toBe(-1);
      reads = 0;
      step(false);
      expect(reads).toBe(1);
      step(true);
      expect(reads).toBe(3); // the closed bar and the new one
      right();
      const b = c.main.store.toColumnsCopy();
      expect([ta.sma(b.close, 3), ta.sma(ta.ema(b.close, 3), 3)].some((w) => firstDiff(c.all[2]!.store.close, w) === -1)).toBe(true);
      fail = true;
      step(true);
      expect(c.all[1]!.store.close.subarray(0, c.all[1]!.store.length).every(Number.isNaN)).toBe(true);
      fail = false;
      step(true);
      right();
      mgr.destroy();
    } finally {
      warn.mockRestore();
      vi.useRealTimers();
      unregisterIndicator('test-count');
      unregisterIndicator('test-shape');
    }
  });

  it('hands indicators exactly the loaded bars, not the spare capacity behind them', () => {
    const st = new BarStore();
    st.setBars(bars(60));
    for (let i = 0; i < 5; i++) st.update(tick(st.last()!, true));
    expect(st.close.length).toBeGreaterThan(st.length);
    // Donchian and Keltner read the columns directly: the last value used to come from beyond the data.
    for (const id of ['donchian', 'keltner']) for (const v of Object.values(computeIndicator(id, st))) expect(v.length, id).toBe(65);
  });
});
