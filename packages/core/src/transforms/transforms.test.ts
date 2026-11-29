import { describe, expect, it } from 'vitest';
import type { BarColumns } from '../model/bar';
import { applyChartStyle, CHART_STYLES } from './chart-style';
import { averageTrueRange, heikinAshi, kagi, lineBreak, pointAndFigure, rangeBars, renko } from './transforms';

/** Bars from closes; open = previous close, high/low = max/min of open/close (+ optional wick). */
function fromCloses(closes: number[], wick = 0): BarColumns {
  const n = closes.length;
  const c: BarColumns = {
    time: new Float64Array(n),
    open: new Float64Array(n),
    high: new Float64Array(n),
    low: new Float64Array(n),
    close: new Float64Array(n),
    volume: new Float64Array(n).fill(10),
    length: n,
  };
  for (let i = 0; i < n; i++) {
    const o = i === 0 ? closes[0]! : closes[i - 1]!;
    const cl = closes[i]!;
    c.time[i] = i * 60_000;
    c.open[i] = o;
    c.close[i] = cl;
    c.high[i] = Math.max(o, cl) + wick;
    c.low[i] = Math.min(o, cl) - wick;
  }
  return c;
}

const rows = (b: BarColumns) =>
  Array.from({ length: b.length }, (_, i) => [b.open[i], b.high[i], b.low[i], b.close[i]].map((v) => Math.round(v! * 1e6) / 1e6));

describe('heikinAshi', () => {
  it('matches the textbook formula', () => {
    const src = fromCloses([10, 12, 11]);
    const ha = heikinAshi(src);
    // bar0: o=10,h=10,l=10,c=10 -> haC=10, haO=(10+10)/2=10
    // bar1: o=10,h=12,l=10,c=12 -> haC=11, haO=(10+10)/2=10, haH=12, haL=10
    // bar2: o=12,h=12,l=11,c=11 -> haC=11.5, haO=(10+11)/2=10.5, haH=12, haL=10.5
    expect(rows(ha)).toEqual([
      [10, 10, 10, 10],
      [10, 12, 10, 11],
      [10.5, 12, 10.5, 11.5],
    ]);
    expect(Array.from(ha.time)).toEqual(Array.from(src.time));
  });
});

describe('renko', () => {
  it('builds bricks and needs two boxes to reverse', () => {
    const b = renko(fromCloses([100, 101.2, 103.1, 102.5, 101.9, 100.9]), 1);
    // up: 100->101, 101->102, 102->103 ; 102.5 no ; 101.9 no (needs <=101) ; 100.9 -> reversal brick 102->101
    expect(rows(b).map((r) => [r[0], r[3]])).toEqual([
      [100, 101],
      [101, 102],
      [102, 103],
      [102, 101],
    ]);
    for (let i = 1; i < b.length; i++) expect(b.time[i]!).toBeGreaterThan(b.time[i - 1]!);
  });
});

describe('lineBreak', () => {
  it('reverses only past the extreme of the last three lines', () => {
    const b = lineBreak(fromCloses([10, 11, 12, 13, 12.5, 9.5, 14]), 3);
    // lines: 10->11 up, 11->12 up, 12->13 up; 12.5 no (needs < min low of last 3 = 10... wait low of last 3 lines is 11)
    // 9.5 < 11 -> down line 12->9.5 ; 14 > max high of last 3 lines (13) -> up line 12->14
    expect(rows(b).map((r) => [r[0], r[3]])).toEqual([
      [10, 11],
      [11, 12],
      [12, 13],
      [12, 9.5],
      [12, 14],
    ]);
  });
});

describe('kagi', () => {
  it('extends with the trend and reverses after the reversal amount', () => {
    const b = kagi(fromCloses([100, 102, 104, 103, 101, 99, 100, 102]), 2);
    // start 100; 102 -> up seg 100->102; 104 -> extend to 104; 103 no; 101 (104-101=3>=2) -> down seg 104->101; 99 extend -> 99;
    // 100 no; 102 (102-99=3>=2) -> up seg 99->102
    expect(rows(b).map((r) => [r[0], r[3]])).toEqual([
      [100, 104],
      [104, 99],
      [99, 102],
    ]);
  });
});

describe('rangeBars', () => {
  it('every completed bar spans exactly the range', () => {
    const b = rangeBars(fromCloses([100, 100.4, 101.5, 103.2, 102.1, 100.6]), 1);
    for (let i = 0; i < b.length - 1; i++) expect(b.high[i]! - b.low[i]!).toBeCloseTo(1, 9);
    expect(b.high[b.length - 1]! - b.low[b.length - 1]!).toBeLessThanOrEqual(1 + 1e-9);
    // Continuity: each bar opens at the previous close.
    for (let i = 1; i < b.length; i++) expect(b.open[i]).toBeCloseTo(b.close[i - 1]!, 9);
  });
});

describe('pointAndFigure', () => {
  it('stacks X and O columns with a 3-box reversal', () => {
    const b = pointAndFigure(fromCloses([100, 101, 103, 104, 103, 101, 100, 102, 104]), 1, 3);
    // X: 100..104 ; O after low<=101 (104-3): from 103 down to 100 ; X after high>=103 (100+3): 101..104
    expect(rows(b).map((r) => [r[0], r[3]])).toEqual([
      [100, 104],
      [103, 100],
      [101, 104],
    ]);
  });
});

describe('applyChartStyle', () => {
  it('auto-sizes boxes from ATR and maps every style', () => {
    const src = fromCloses(Array.from({ length: 300 }, (_, i) => 100 + 10 * Math.sin(i / 15) + i * 0.02), 0.3);
    const atr = averageTrueRange(src, 14);
    expect(atr).toBeGreaterThan(0);
    for (const s of CHART_STYLES) {
      const r = applyChartStyle(src, s.id, { minMove: 0.01 });
      if (s.requires) {
        expect(r).toBeNull();
        continue;
      }
      expect(r, s.id).not.toBeNull();
      expect(r!.bars.length, s.id).toBeGreaterThan(0);
      for (let i = 1; i < r!.bars.length; i++) expect(r!.bars.time[i]!).toBeGreaterThan(r!.bars.time[i - 1]!);
    }
    expect(applyChartStyle(src, 'renko', { minMove: 0.01 })!.boxSize).toBeCloseTo(Math.round(atr * 100) / 100, 9);
  });
});
