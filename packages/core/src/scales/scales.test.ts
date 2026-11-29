import { describe, expect, it } from 'vitest';
import { PriceScale } from './price-scale';
import { decimalsForStep, logTicks, niceStep, stepTicks } from './ticks';
import { TimeScale } from './time-scale';
import { TickWeight } from '../time/time-weights';

describe('ticks', () => {
  it('picks nice steps', () => {
    expect(niceStep(100, 10)).toBe(10);
    expect(niceStep(100, 4)).toBe(25);
    expect(niceStep(1, 5)).toBe(0.2);
    expect(niceStep(0.003, 6)).toBeCloseTo(0.0005);
    expect(niceStep(7, 3)).toBe(2.5);
  });
  it('generates clean multiples', () => {
    expect(stepTicks(0.05, 0.71, 0.1)).toEqual([0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7]);
    expect(stepTicks(-3, 3, 2.5)).toEqual([-2.5, 0, 2.5]);
  });
  it('counts decimals', () => {
    expect(decimalsForStep(0.25)).toBe(2);
    expect(decimalsForStep(5)).toBe(0);
    expect(decimalsForStep(0.0005)).toBe(4);
  });
  it('builds 1-2-5 log ticks', () => {
    expect(logTicks(1, 100)).toEqual([1, 2, 5, 10, 20, 50, 100]);
  });
});

function scale(mode: 'normal' | 'log' | 'percent' | 'indexed', inverted = false): PriceScale {
  const s = new PriceScale('right', { mode, inverted, marginTop: 0, marginBottom: 0 });
  s.top = 0;
  s.height = 500;
  return s;
}

describe('PriceScale', () => {
  it('maps normal prices linearly and round-trips', () => {
    const s = scale('normal');
    s.autoFit(100, 200);
    expect(s.priceToY(200)).toBeCloseTo(0);
    expect(s.priceToY(100)).toBeCloseTo(500);
    expect(s.priceToY(150)).toBeCloseTo(250);
    for (const p of [101.5, 133.3, 199.9]) expect(s.yToPrice(s.priceToY(p))).toBeCloseTo(p, 9);
  });

  it('inverts', () => {
    const s = scale('normal', true);
    s.autoFit(100, 200);
    expect(s.priceToY(200)).toBeCloseTo(500);
    expect(s.priceToY(100)).toBeCloseTo(0);
  });

  it('log mode: equal ratios get equal distances', () => {
    const s = scale('log');
    s.autoFit(10, 1000);
    expect(s.priceToY(100)).toBeCloseTo(250);
    expect(s.priceToY(10) - s.priceToY(100)).toBeCloseTo(s.priceToY(100) - s.priceToY(1000));
    expect(s.yToPrice(s.priceToY(314.15))).toBeCloseTo(314.15, 6);
  });

  it('percent mode is relative to the base value', () => {
    const s = scale('percent');
    s.base = 200;
    expect(s.toInternal(220)).toBeCloseTo(10);
    expect(s.toInternal(150)).toBeCloseTo(-25);
    expect(s.formatValue(220)).toBe('+10.00%');
    s.autoFit(150, 250);
    expect(s.yToPrice(s.priceToY(222))).toBeCloseTo(222, 9);
  });

  it('indexed-to-100 mode', () => {
    const s = scale('indexed');
    s.base = 50;
    expect(s.toInternal(75)).toBeCloseTo(150);
    expect(s.fromInternal(150)).toBeCloseTo(75);
  });

  it('applies margins', () => {
    const s = new PriceScale('right', { marginTop: 0.1, marginBottom: 0.1 });
    s.height = 1000;
    s.autoFit(0, 80);
    expect(s.priceToY(80)).toBeCloseTo(100);
    expect(s.priceToY(0)).toBeCloseTo(900);
  });

  it('zoom keeps the anchor fixed and disables auto-scale', () => {
    const s = scale('normal');
    s.autoFit(100, 200);
    const anchorY = 100;
    const before = s.yToPrice(anchorY);
    s.zoom(1.5, anchorY);
    expect(s.yToPrice(anchorY)).toBeCloseTo(before, 9);
    expect(s.isAutoScale()).toBe(false);
    // Auto-fit no longer applies until reset.
    s.autoFit(0, 1);
    expect(s.yToPrice(anchorY)).toBeCloseTo(before, 9);
    s.reset();
    s.autoFit(0, 1);
    expect(s.priceToY(1)).toBeCloseTo(0);
  });

  it('pan moves content with the pointer', () => {
    const s = scale('normal');
    s.autoFit(100, 200);
    const y = s.priceToY(150);
    s.pan(50);
    expect(s.priceToY(150)).toBeCloseTo(y + 50);
  });

  it('produces evenly spaced, nicely formatted ticks', () => {
    const s = scale('normal');
    s.precision = 2;
    s.autoFit(100, 200);
    const t = s.ticks();
    expect(t.length).toBeGreaterThan(4);
    const steps = t.slice(1).map((x, i) => x.price - t[i]!.price);
    for (const st of steps) expect(st).toBeCloseTo(steps[0]!, 9);
    expect(t.every((x) => /^\d+$/.test(x.label) || /^\d+\.\d+$/.test(x.label))).toBe(true);
  });
});

function timeScaleWith(count: number, intervalMs: number, start = Date.UTC(2024, 0, 1)): TimeScale {
  const ts = new TimeScale({ rightOffset: 5, barSpacing: 10 });
  const times = new Float64Array(count);
  for (let i = 0; i < count; i++) times[i] = start + i * intervalMs;
  ts.intervalMs = intervalMs;
  ts.setWidth(1000);
  ts.setTimes(times, count, 'reset', 0);
  return ts;
}

describe('TimeScale', () => {
  it('index <-> x round-trips and puts the last bar at rightOffset', () => {
    const ts = timeScaleWith(1000, 60_000);
    for (const i of [0, 10.5, 500, 999]) expect(ts.xToIndex(ts.indexToX(i))).toBeCloseTo(i, 9);
    // last bar center = width - rightOffset*spacing - spacing/2
    expect(ts.indexToX(999)).toBeCloseTo(1000 - 5 * 10 - 5);
  });

  it('zoomAt keeps the anchored bar under the cursor', () => {
    const ts = timeScaleWith(1000, 60_000);
    const x = 400;
    const idx = ts.xToIndex(x);
    ts.zoomAt(x, 1.7);
    expect(ts.barSpacing).toBeCloseTo(17);
    expect(ts.xToIndex(x)).toBeCloseTo(idx, 9);
    ts.zoomAt(x, 0.2);
    expect(ts.xToIndex(x)).toBeCloseTo(idx, 9);
  });

  it('live-edge zoom keeps the last bar fixed (zoom in and out, many steps)', () => {
    const ts = timeScaleWith(5000, 60_000);
    const x0 = ts.indexToX(4999);
    for (const f of [1.1, 1.3, 0.5, 0.8, 2, 0.25, 0.9, 1.07]) {
      ts.zoomAnchored(f, 'live');
      expect(ts.indexToX(4999)).toBeCloseTo(x0, 6);
    }
  });

  it('live-edge zoom falls back to the right edge when viewing history', () => {
    const ts = timeScaleWith(5000, 60_000);
    ts.scrollByPixels(3000);
    expect(ts.isLiveEdgeVisible()).toBe(false);
    const idx = ts.xToIndex(ts.width);
    ts.zoomAnchored(1.5, 'live');
    expect(ts.xToIndex(ts.width)).toBeCloseTo(idx, 6);
  });

  it('cursor and centre anchors keep their point fixed', () => {
    const ts = timeScaleWith(5000, 60_000);
    const i = ts.xToIndex(250);
    ts.zoomAnchored(1.4, 'cursor', 250);
    expect(ts.xToIndex(250)).toBeCloseTo(i, 6);
    const c = ts.xToIndex(500);
    ts.zoomAnchored(0.6, 'center');
    expect(ts.xToIndex(500)).toBeCloseTo(c, 6);
  });

  it('scrolls by pixels (drag right reveals history)', () => {
    const ts = timeScaleWith(1000, 60_000);
    const x = ts.indexToX(900);
    ts.scrollByPixels(100);
    expect(ts.indexToX(900)).toBeCloseTo(x + 100);
  });

  it('clamps scrolling so some bars stay visible', () => {
    const ts = timeScaleWith(1000, 60_000);
    ts.scrollByPixels(1e9);
    const v = ts.visibleBars();
    expect(v.to - v.from).toBeGreaterThanOrEqual(1);
    expect(v.from).toBe(0);
    ts.scrollByPixels(-1e9);
    expect(ts.visibleBars().to).toBe(999);
  });

  it('fitContent shows every bar', () => {
    const ts = timeScaleWith(100_000, 60_000);
    ts.fitContent();
    const v = ts.visibleBars();
    expect(v.from).toBe(0);
    expect(v.to).toBe(99_999);
  });

  it('follows the live edge on append, keeps history view otherwise', () => {
    const ts = timeScaleWith(100, 60_000);
    const times = new Float64Array(200);
    for (let i = 0; i < 200; i++) times[i] = Date.UTC(2024, 0, 1) + i * 60_000;
    ts.setTimes(times, 101, 'append', 100);
    expect(ts.isLastBarVisible()).toBe(true);
    ts.scrollByPixels(600); // look at history
    const x = ts.indexToX(20);
    ts.setTimes(times, 102, 'append', 101);
    expect(ts.indexToX(20)).toBeCloseTo(x);
  });

  it('extrapolates time beyond the data', () => {
    const ts = timeScaleWith(10, 60_000);
    expect(ts.timeAt(12)).toBe(Date.UTC(2024, 0, 1) + 12 * 60_000);
    expect(ts.timeToIndex(Date.UTC(2024, 0, 1) + 15 * 60_000)).toBe(15);
  });

  it('time ticks never overlap and prefer calendar boundaries', () => {
    const ts = timeScaleWith(3 * 365, 86_400_000, Date.UTC(2022, 0, 1));
    ts.fitContent();
    const ticks = ts.ticks();
    expect(ticks.length).toBeGreaterThan(3);
    for (let i = 1; i < ticks.length; i++) expect(ticks[i]!.x - ticks[i - 1]!.x).toBeGreaterThanOrEqual(ts.options.tickSpacing - 1e-6);
    expect(ticks.some((t) => t.label === '2023' && t.weight === TickWeight.Year)).toBe(true);
    expect(ticks.every((t) => t.weight >= TickWeight.Month)).toBe(true);
  });

  it('intraday ticks show hours, days bold-weighted', () => {
    const ts = timeScaleWith(3 * 24 * 60, 60_000);
    ts.setBarSpacing(0.6);
    const ticks = ts.ticks();
    expect(ticks.some((t) => /^\d{2}:\d{2}$/.test(t.label))).toBe(true);
    expect(ticks.some((t) => t.weight === TickWeight.Day)).toBe(true);
  });
});
