import { describe, expect, it } from 'vitest';
import type { BarColumns } from '../model/bar';
import { BarStore } from '../model/bar-store';
import { Series } from './series';

let seed = 5;
const rnd = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
const col = (times: number[], v = 1): BarColumns => {
  const a = Float64Array.from(times, () => v);
  return { time: Float64Array.from(times), open: a, high: a, low: a, close: a, volume: a, length: times.length };
};
const bar = (time: number) => ({ time, open: 1, high: 1, low: 1, close: 1 });

describe('Series.alignTo', () => {
  const check = (s: Series, main: BarStore, note = ''): void => {
    s.alignTo(main);
    const own = new Map([...s.store.time.subarray(0, s.store.length)].map((t, j) => [t, j]));
    for (let i = 0; i < main.length; i++) expect(s.indexFor(i), `${note} index ${i}`).toBe(own.get(main.time[i]!) ?? -1);
    expect(s.indexFor(main.length), note).toBe(-1);
  };

  it('stays exact while both series grow at their own pace, with gaps', () => {
    for (let round = 0; round < 40; round++) {
      const main = new BarStore();
      const s = new Series('line');
      let t = 0;
      let u = 0;
      for (let k = 0; k < 120; k++) {
        const r = rnd();
        if (r < 0.45) main.update(bar((t += rnd() < 0.3 ? 2 : 1)));
        else if (r < 0.9) s.update(bar((u += rnd() < 0.3 ? 2 : 1)));
        else if (r < 0.93) main.setBars([bar(-k - 5), ...main.toArray()]); // history prepended
        else if (r < 0.95) s.setData(s.store.toArray().slice(1));
        else if (s.store.length > 2) {
          // The last own bar moves in time.
          const c = s.store.toColumnsCopy();
          c.time[c.length - 1] = u += 1;
          s.setTail(c, c.length - 1);
        }
        if (rnd() < 0.5) check(s, main, `round ${round} step ${k}`);
      }
      check(s, main);
    }
  });

  it('realigns when the main series is another one with the same version number', () => {
    const a = new BarStore();
    const b = new BarStore();
    a.setColumns(col([1, 2, 3]));
    b.setColumns(col([2, 3, 4]));
    const s = new Series('line');
    s.setData(col([1, 2, 3]));
    check(s, a);
    check(s, b);
  });

  it('range queries follow a tail update on swapped arrays', () => {
    const n = 1000;
    const s = new Series('line');
    s.setData(col(Array.from({ length: n }, (_, i) => i), 5));
    const main = s.store;
    expect(s.minMax(main, 0, n - 1)).toEqual([5, 5]);
    const c = s.store.toColumnsCopy();
    c.close[n - 1] = 9;
    s.setTail(c, n - 1);
    expect(s.minMax(main, 0, n - 1)).toEqual([5, 9]);
    const d = s.store.toColumnsCopy();
    d.close[300] = 1;
    s.setTail(d, 300);
    expect(s.minMax(main, 0, n - 1)).toEqual([1, 9]);
    const e = s.store.toColumnsCopy();
    e.close[100] = 0;
    s.setData(e); // a reset finds out by itself where the data differs
    expect(s.minMax(main, 0, n - 1)).toEqual([0, 9]);
  });
});
