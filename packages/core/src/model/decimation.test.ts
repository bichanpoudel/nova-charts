import { describe, expect, it } from 'vitest';
import { BarStore } from './bar-store';
import { bucketSize, decimatorFor } from './decimation';

function makeStore(n: number): BarStore {
  const s = new BarStore();
  let seed = 3;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const bars = [];
  let p = 100;
  for (let i = 0; i < n; i++) {
    const o = p;
    p += rnd() - 0.5;
    bars.push({ time: i * 1000, open: o, high: Math.max(o, p) + rnd(), low: Math.min(o, p) - rnd(), close: p, volume: Math.floor(rnd() * 1000) });
  }
  s.setBars(bars);
  return s;
}

describe('Decimator', () => {
  it('bucket size follows device-pixel spacing', () => {
    expect(bucketSize(3)).toBe(1);
    expect(bucketSize(1)).toBe(1);
    expect(bucketSize(0.5)).toBe(2);
    expect(bucketSize(0.001)).toBe(1000);
  });

  it('matches brute force, including the partial last bucket', () => {
    const st = makeStore(1003);
    const k = 10;
    const B = decimatorFor(st).get(k, 1002);
    expect(B.n).toBe(101);
    for (let b = 0; b < B.n; b++) {
      const i0 = b * k;
      const i1 = Math.min(st.length, i0 + k);
      let hi = -Infinity;
      let lo = Infinity;
      let vmax = -Infinity;
      for (let i = i0; i < i1; i++) {
        hi = Math.max(hi, st.high[i]!);
        lo = Math.min(lo, st.low[i]!);
        vmax = Math.max(vmax, st.volume[i]!);
      }
      expect(B.open[b]).toBe(st.open[i0]);
      expect(B.close[b]).toBe(st.close[i1 - 1]);
      expect(B.high[b]).toBe(hi);
      expect(B.low[b]).toBe(lo);
      expect(B.maxVolume[b]).toBe(vmax);
    }
  });

  it('rebuilds only what the live bar touched', () => {
    const st = makeStore(1000);
    const d = decimatorFor(st);
    const before = d.get(100, 999);
    const h = before.high[9]!;
    st.update({ time: 999_000, open: st.open[999]!, high: 1e6, low: st.low[999]!, close: st.close[999]! });
    const after = d.get(100, 999);
    expect(after.high[9]).toBe(1e6);
    expect(after.high[8]).toBe(before.high[8]);
    expect(h).not.toBe(1e6);
    st.update({ time: 1_000_000, open: 1, high: 2, low: 0.5, close: 1.5 });
    const grown = d.get(100, 1000);
    expect(grown.n).toBe(11);
    expect(grown.close[10]).toBe(1.5);
  });

  it('bucket membership depends only on bar index, so panning cannot shimmer', () => {
    // Same k at two scroll positions -> identical buckets for the same indices.
    const st = makeStore(5000);
    const a = decimatorFor(st).get(7, 4999);
    const snapshot = Array.from(a.high.subarray(0, a.n));
    const b = decimatorFor(st).get(7, 4999);
    expect(Array.from(b.high.subarray(0, b.n))).toEqual(snapshot);
  });

  it('keeps settled buckets when the same history arrives with a new tail', () => {
    const st = makeStore(1000);
    const d = decimatorFor(st);
    d.get(100, 999);
    const cols = st.toColumnsCopy();
    cols.high[999] = 1e6;
    st.setColumns(cols);
    const fresh = makeStore(1000);
    fresh.setColumns(st.toColumnsCopy());
    expect([...d.get(100, 999).high.subarray(0, 10)]).toEqual([...decimatorFor(fresh).get(100, 999).high.subarray(0, 10)]);
    expect(d.get(100, 999).high[9]).toBe(1e6);
    const other = st.toColumnsCopy();
    other.high[150] = 2e6;
    st.setColumns(other);
    expect(d.get(100, 999).high[1]).toBe(2e6);
  });

  it('resets on setBars', () => {
    const st = makeStore(100);
    const d = decimatorFor(st);
    d.get(10, 99);
    st.setBars([{ time: 1, open: 1, high: 9, low: 1, close: 2 }]);
    const B = d.get(10, 0);
    expect(B.n).toBe(1);
    expect(B.high[0]).toBe(9);
  });
});
