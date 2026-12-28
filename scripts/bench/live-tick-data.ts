import type { BarColumns } from '../../packages/core/src/index';

export const STEP = 60_000;
const T0 = Date.UTC(2020, 0, 1);

/** Repeatable random walk. */
export function walk(n: number): BarColumns {
  const f = (): Float64Array => new Float64Array(n);
  const c: BarColumns = { time: f(), open: f(), high: f(), low: f(), close: f(), volume: f(), length: n };
  let x = 7;
  const rnd = (): number => (x = (x * 1103515245 + 12345) % 2147483648) / 2147483648;
  let p = 40_000;
  for (let i = 0; i < n; i++) {
    c.time[i] = T0 + i * STEP;
    c.open[i] = p;
    p *= 1 + (rnd() - 0.5) * 0.004;
    c.close[i] = p;
    c.high[i] = Math.max(c.open[i]!, p) * (1 + rnd() * 0.001);
    c.low[i] = Math.min(c.open[i]!, p) * (1 - rnd() * 0.001);
    c.volume[i] = 10 + rnd() * 100;
  }
  return c;
}
