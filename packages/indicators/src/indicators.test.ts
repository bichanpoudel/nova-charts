import { describe, expect, it } from 'vitest';
import type { BarColumns } from '@nova-charts/core';
import { allIndicators, BUILT_IN_INDICATORS, computeIndicator, getIndicator, indicatorTitle, registerBuiltInIndicators, searchIndicators, ta } from './index';

registerBuiltInIndicators();

function cols(close: number[], spread = 1, t0 = Date.UTC(2026, 0, 5), step = 3_600_000): BarColumns {
  const n = close.length;
  const f = (g: (c: number, i: number) => number): Float64Array => Float64Array.from(close, g);
  return {
    time: Float64Array.from(close, (_, i) => t0 + i * step),
    open: f((c, i) => (i ? close[i - 1]! : c)),
    high: f((c, i) => Math.max(c, i ? close[i - 1]! : c) + spread),
    low: f((c, i) => Math.min(c, i ? close[i - 1]! : c) - spread),
    close: Float64Array.from(close),
    volume: f((_, i) => 1000 + ((i * 37) % 500)),
    length: n,
  };
}

function walk(n: number, seed = 7): number[] {
  let x = seed;
  let p = 100;
  return Array.from({ length: n }, () => {
    x = (x * 1103515245 + 12345) % 2147483648;
    p *= 1 + ((x / 2147483648 - 0.5) * 0.02);
    return p;
  });
}

const last = (a: Float64Array): number => a[a.length - 1]!;

describe('math primitives', () => {
  const a = Float64Array.from([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  it('sma / wma / ema warm up and match hand values', () => {
    const s = ta.sma(a, 3);
    expect(Number.isNaN(s[1]!)).toBe(true);
    expect(s[2]).toBe(2);
    expect(last(s)).toBe(9);
    expect(last(ta.wma(a, 3))).toBeCloseTo((8 + 18 + 30) / 6);
    const e = ta.ema(a, 3);
    expect(e[2]).toBe(2); // seeded with the SMA
    expect(e[3]).toBeCloseTo(2 + 0.5 * (4 - 2));
  });
  it('rolling extremes, stdev, linreg', () => {
    expect(last(ta.highest(a, 4))).toBe(10);
    expect(last(ta.lowest(a, 4))).toBe(7);
    expect(last(ta.stdev(Float64Array.from([2, 4, 4, 4, 5, 5, 7, 9]), 8))).toBeCloseTo(2);
    expect(last(ta.linreg(a, 5))).toBeCloseTo(10);
    expect(last(ta.linreg(a, 5, 'slope'))).toBeCloseTo(1);
  });
  it('rsi is 100 on a rising series and 0 on a falling one', () => {
    expect(last(ta.rsi(a, 5))).toBe(100);
    expect(last(ta.rsi(a.slice().reverse(), 5))).toBe(0);
  });
  it('ema of a series with a NaN prefix starts after it', () => {
    const x = Float64Array.from([NaN, NaN, 1, 1, 1, 1]);
    const e = ta.ema(x, 2);
    expect(Number.isNaN(e[2]!)).toBe(true);
    expect(e[3]).toBe(1);
  });
});

describe('library', () => {
  it('has at least 150 indicators with unique ids', () => {
    const ids = BUILT_IN_INDICATORS.map((d) => d.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBeGreaterThanOrEqual(150);
    expect(allIndicators().length).toBe(ids.length);
  });

  it('every indicator computes on 2,000 bars: right shapes, finite tail, no throw', () => {
    const b = cols(walk(2000));
    const empty: string[] = [];
    for (const d of BUILT_IN_INDICATORS) {
      const out = computeIndicator(d.id, b, {}, 3_600_000);
      expect(Object.keys(out), d.id).toEqual(d.plots.map((p) => p.key));
      for (const v of Object.values(out)) expect(v.length, d.id).toBe(2000);
      if (!Object.values(out).some((v) => v.slice(-50).some(Number.isFinite))) empty.push(d.id);
    }
    // Long/short-only plots may be empty at the tail, but every indicator shows something.
    expect(empty).toEqual([]);
  });

  it('also handles tiny inputs (1 and 5 bars) without throwing', () => {
    for (const n of [0, 1, 5]) for (const d of BUILT_IN_INDICATORS) expect(() => computeIndicator(d.id, cols(walk(n)))).not.toThrow();
  });

  it('known relationships hold', () => {
    const b = cols(walk(500));
    const bb = computeIndicator('bollinger', b);
    const sma = computeIndicator('sma', b, { length: 20 });
    expect(last(bb.basis!)).toBeCloseTo(last(sma.ma!));
    const macd = computeIndicator('macd', b);
    expect(last(macd.hist!)).toBeCloseTo(last(macd.macd!) - last(macd.signal!));
    const wr = computeIndicator('williams-r', b).v!;
    expect(wr.filter(Number.isFinite).every((v) => v <= 0 && v >= -100)).toBe(true);
    const st = computeIndicator('stoch', b);
    expect(st.k!.filter(Number.isFinite).every((v) => v >= 0 && v <= 100)).toBe(true);
    // constant-range bars: ATR equals the range
    const flat = cols(Array.from({ length: 100 }, () => 50), 2);
    expect(last(computeIndicator('atr', flat).v!)).toBeCloseTo(4);
    // VWAP of flat prices is the price
    expect(last(computeIndicator('vwap', flat, { source: 'close' }).vwap!)).toBeCloseTo(50);
  });

  it('SuperTrend and PSAR put exactly one side on each bar after warm-up', () => {
    const b = cols(walk(800));
    for (const id of ['supertrend', 'psar']) {
      const o = computeIndicator(id, b);
      const [u, d] = [o.up!, o.dn!];
      for (let i = 100; i < 800; i++) expect(Number.isFinite(u[i]!) !== Number.isFinite(d[i]!), `${id} @${i}`).toBe(true);
    }
  });

  it('search and titles', () => {
    expect(searchIndicators('rsi').map((d) => d.id)).toContain('stoch-rsi');
    expect(indicatorTitle(getIndicator('rsi')!, { length: 21 })).toBe('RSI 21 close 14');
  });

  it('all 150+ indicators on 20k bars stay within a CPU budget', () => {
    const b = cols(walk(20_000));
    const t = performance.now();
    for (const d of BUILT_IN_INDICATORS) computeIndicator(d.id, b);
    expect(performance.now() - t).toBeLessThan(4000);
  });
});
