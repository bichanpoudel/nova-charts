import { test } from 'vitest';
import { applyChartStyle, BarStore, createChart } from '../../packages/core/src/index';
import { IndicatorManager, registerBuiltInIndicators, registerIndicator } from '../../packages/indicators/src/index';
import { compile, PAPAYA_EXAMPLES, papayaIndicator } from '../../packages/papaya/src/index';
import { fakeContainer } from './fake-dom';
import { STEP, walk } from './live-tick-data';

const SET = ['sma', 'ema', 'rsi', 'macd', 'bollinger', 'atr'];

const stat = (a: number[]): string => {
  const s = [...a].sort((p, q) => p - q);
  return `median ${s[s.length >> 1]!.toFixed(3)} ms   p95 ${s[Math.floor(s.length * 0.95)]!.toFixed(3)} ms`;
};

/** Run the manager's throttle timer by hand, so its work can be timed on its own. */
const queue: Array<() => void> = [];
const flush = (): void => queue.splice(0).forEach((f) => f());

test('live tick', () => {
  registerBuiltInIndicators();
  registerIndicator(papayaIndicator('papaya:bench', PAPAYA_EXAMPLES[0]!.source, compile(PAPAYA_EXAMPLES[0]!.source)));
  const realTimeout = globalThis.setTimeout;
  const cases: Array<{ name: string; ids: string[]; hidden?: boolean; ha?: boolean }> = [
    { name: '6 indicators', ids: SET },
    { name: '6 hidden', ids: SET, hidden: true },
    { name: 'no indicators', ids: [] },
    { name: '6, Heikin Ashi', ids: SET, ha: true },
    { name: '1 script', ids: ['papaya:bench'] },
  ];
  for (const n of [20_000, 100_000]) {
    for (const c of cases) {
      const chart = createChart(fakeContainer(), { autoSize: false, interval: '1m' });
      const main = chart.addSeries('candles');
      const raw = new BarStore();
      raw.setColumns(walk(n));
      const load = (): void => main.setData(c.ha ? applyChartStyle(raw, 'heikin-ashi', { minMove: 0.01 })!.bars : raw.toColumnsCopy());
      load();
      const mgr = new IndicatorManager(chart);
      const tLoad = performance.now();
      mgr.set(c.ids.map((type) => ({ id: type, type, inputs: {}, hidden: !!c.hidden })));
      chart.forceRender();
      const loadMs = performance.now() - tLoad;
      const update: number[] = [];
      const compute: number[] = [];
      const frame: number[] = [];
      globalThis.setTimeout = ((f: () => void) => (queue.push(f), 1)) as unknown as typeof setTimeout;
      for (let k = 0; k < 60; k++) {
        const last = raw.last()!;
        const close = last.close * (1 + (k % 7) * 0.0001 - 0.0003);
        const bar = k % 10 === 9 ? { time: last.time + STEP, open: close, high: close, low: close, close, volume: 1 } : { ...last, close, high: Math.max(last.high, close), low: Math.min(last.low, close) };
        const a = performance.now();
        raw.update(bar);
        if (c.ha) load();
        else main.update(bar);
        const b = performance.now();
        flush();
        const d = performance.now();
        chart.forceRender();
        const e = performance.now();
        if (k < 10) continue; // warm-up
        update.push(b - a);
        compute.push(d - b);
        frame.push(e - d);
      }
      globalThis.setTimeout = realTimeout;
      console.log(`${String(n).padStart(6)} bars  ${c.name.padEnd(16)} add ${loadMs.toFixed(0).padStart(4)} ms\n    bar update  ${stat(update)}\n    indicators  ${stat(compute)}\n    frame       ${stat(frame)}`);
      mgr.destroy();
      chart.destroy();
    }
  }
});
