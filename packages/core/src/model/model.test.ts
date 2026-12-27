import { describe, expect, it } from 'vitest';
import { BarStore } from './bar-store';
import { RangeMinMax } from './range-minmax';

const bar = (time: number, close: number) => ({ time, open: close, high: close + 1, low: close - 1, close, volume: 10 });

describe('BarStore', () => {
  it('sets bars, dedupes equal times and drops out-of-order bars', () => {
    const s = new BarStore();
    s.setBars([bar(1, 10), bar(2, 11), bar(2, 12), bar(1, 99), bar(3, 13)]);
    expect(s.length).toBe(3);
    expect(Array.from(s.close.subarray(0, 3))).toEqual([10, 12, 13]);
  });

  it('appends, replaces and ignores updates', () => {
    const s = new BarStore();
    s.setBars([bar(1, 10)]);
    expect(s.update(bar(1, 11))).toBe('replace');
    expect(s.update(bar(2, 12))).toBe('append');
    expect(s.update(bar(0, 9))).toBe('ignored');
    expect(s.length).toBe(2);
    expect(s.last()?.close).toBe(12);
  });

  it('grows capacity across many appends', () => {
    const s = new BarStore();
    for (let i = 0; i < 5000; i++) s.update(bar(i, i));
    expect(s.length).toBe(5000);
    expect(s.close[4999]).toBe(4999);
  });

  it('binary searches by time', () => {
    const s = new BarStore();
    s.setBars([bar(10, 1), bar(20, 2), bar(30, 3)]);
    expect(s.lowerBound(20)).toBe(1);
    expect(s.upperBound(20)).toBe(2);
    expect(s.lowerBound(25)).toBe(2);
    expect(s.indexAtOrBefore(25)).toBe(1);
    expect(s.indexAtOrBefore(5)).toBe(-1);
    expect(s.lowerBound(99)).toBe(3);
  });

  it('repairs unsorted / duplicate columns instead of adopting them (audit A3)', () => {
    const s = new BarStore();
    const f = (a: number[]) => new Float64Array(a);
    s.setColumns({
      time: f([3, 1, 2, 2, NaN]),
      open: f([30, 10, 20, 21, 0]),
      high: f([30, 10, 20, 21, 0]),
      low: f([30, 10, 20, 21, 0]),
      close: f([30, 10, 20, 21, 0]),
      volume: f([1, 1, 1, 1, 1]),
      length: 5,
    });
    expect(Array.from(s.time.subarray(0, s.length))).toEqual([1, 2, 3]);
    expect(Array.from(s.close.subarray(0, s.length))).toEqual([10, 21, 30]);
  });

  it('notifies listeners with the first changed index', () => {
    const s = new BarStore();
    const events: string[] = [];
    s.onChange((from, kind) => events.push(`${kind}:${from}`));
    s.setBars([bar(1, 1), bar(2, 2)]);
    s.update(bar(2, 3));
    s.update(bar(3, 4));
    expect(events).toEqual(['reset:0', 'replace:1', 'append:2']);
  });
});

describe('BarStore tail updates', () => {
  const log = (s: BarStore) => {
    const events: string[] = [];
    s.onChange((from, kind) => events.push(`${kind}:${from}`));
    return events;
  };

  it('setColumns reports how much history is unchanged', () => {
    const s = new BarStore();
    s.setBars([bar(1, 1), { ...bar(2, 2), volume: NaN }, bar(3, 3)]);
    const events = log(s);
    const c = s.toColumnsCopy();
    c.high[2] = 50;
    s.setColumns(c);
    s.setColumns(s.toColumnsCopy()); // identical
    expect(s.historyVersion).toBe(0);
    const older = new BarStore();
    older.setBars([bar(0, 0), ...s.toArray()]);
    s.setColumns(older.toColumnsCopy());
    expect(s.historyVersion).toBe(s.version);
    // Edited in place: the old values are gone, so nothing can be claimed.
    s.close[3] = 7;
    s.setColumns({ time: s.time, open: s.open, high: s.high, low: s.low, close: s.close, volume: s.volume, length: s.length });
    s.setColumns({ ...s.toColumnsCopy(), length: 2 }); // shorter
    expect(events).toEqual(['reset:2', 'reset:3', 'reset:0', 'reset:0', 'reset:0']);
  });

  it('setTail replaces and appends, and falls back to a reset on bad input', () => {
    const s = new BarStore();
    s.setBars([bar(1, 1), bar(2, 2)]);
    const events = log(s);
    const next = (times: number[]) => {
      const n = new BarStore();
      n.setBars(times.map((t) => bar(t, t)));
      return n.toColumnsCopy();
    };
    s.setTail(next([1, 2, 3]), 1);
    s.setTail(next([1, 2, 3]), 2);
    expect(s.historyVersion).toBe(0);
    s.setTail(next([1, 2, 3]), 0); // reaches back
    expect(s.historyVersion).toBe(s.version);
    s.setTail(next([1, 2]), 1); // shorter: a reset
    const bad = next([1, 2, 3]);
    bad.time[2] = 2;
    s.setTail(bad, 2); // not increasing: repaired
    expect(s.length).toBe(2);
    expect(events).toEqual(['append:1', 'replace:2', 'replace:0', 'reset:0', 'reset:1']);
  });
});

describe('RangeMinMax', () => {
  it('matches brute force on random queries, including after appends', () => {
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const n = 3000;
    const lo = new Float64Array(n + 500);
    const hi = new Float64Array(n + 500);
    for (let i = 0; i < n + 500; i++) {
      const base = rnd() * 100;
      lo[i] = base - rnd() * 5;
      hi[i] = base + rnd() * 5;
    }
    const r = new RangeMinMax();
    r.sync(lo, hi, n, 0);
    const check = (len: number) => {
      for (let q = 0; q < 300; q++) {
        const a = Math.floor(rnd() * len);
        const b = Math.min(len - 1, a + Math.floor(rnd() * len));
        let mn = Infinity;
        let mx = -Infinity;
        for (let i = a; i <= b; i++) {
          mn = Math.min(mn, lo[i]!);
          mx = Math.max(mx, hi[i]!);
        }
        expect(r.query(a, b)).toEqual([mn, mx]);
      }
    };
    check(n);
    // Mutate the live bar and append.
    hi[n - 1] = 1e6;
    r.sync(lo, hi, n + 500, n - 1);
    check(n + 500);
    expect(r.query(0, n + 499)[1]).toBe(1e6);
  });

  it('ignores NaN and returns an empty extent for empty ranges', () => {
    const lo = new Float64Array([NaN, 1, 2]);
    const hi = new Float64Array([NaN, 3, 4]);
    const r = new RangeMinMax();
    r.sync(lo, hi, 3, 0);
    expect(r.query(0, 2)).toEqual([1, 4]);
    expect(r.query(2, 1)).toEqual([Infinity, -Infinity]);
  });
});
