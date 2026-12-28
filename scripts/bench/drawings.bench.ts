import { test } from 'vitest';
import { createChart, type ChartPointer } from '../../packages/core/src/index';
import { allTools, DEFAULT_STYLE, DrawingManager, registerBuiltInTools, type Drawing } from '../../packages/drawings/src/index';
import { fakeContainer } from './fake-dom';
import { walk } from './live-tick-data';

const time = (n: number, f: () => void): number => {
  for (let i = 0; i < 5; i++) f();
  const t = performance.now();
  for (let i = 0; i < n; i++) f();
  return (performance.now() - t) / n;
};

test('drawings', () => {
  registerBuiltInTools();
  const n = 100_000;
  const bars = walk(n);
  const chart = createChart(fakeContainer(), { autoSize: false, interval: '1m' });
  chart.addSeries('candles').setData(bars);
  const mgr = new DrawingManager(chart);
  const view = chart.timeScale().visibleBars.bind(chart.timeScale());
  chart.forceRender();
  /** Anchors zig-zag from bar `from` to the last bar. */
  const make = (type: string, from: number, k = 0): Drawing => {
    const def = allTools().find((t) => t.type === type)!;
    const count = typeof def.points === 'number' ? def.points : 60;
    const points = Array.from({ length: count }, (_, i) => {
      const j = Math.min(n - 1, Math.floor(from + ((n - 1 - from) * (i + 0.5)) / count));
      return { time: bars.time[j]!, price: bars.close[j]! * (1 + ((i + k) % 2 ? 0.004 : -0.004)) };
    });
    return { id: `${type}${k}`, type, points, style: { ...DEFAULT_STYLE, ...(def.defaults ?? {}), text: 'Label' }, params: { ...(def.params ?? {}) }, locked: false, hidden: false, z: k, paneIndex: 0, createdAt: 1 };
  };
  const types = allTools().filter((t) => !t.mode && t.points !== 0).map((t) => t.type);
  chart.forceRender();
  const empty = time(20, () => chart.forceRender());

  const slow: Array<[string, number]> = [];
  for (const type of types) {
    mgr.setDrawings([make(type, 5)]); // anchored near the start of all history
    slow.push([type, time(10, () => chart.forceRender()) - empty]);
  }
  slow.sort((a, b) => b[1] - a[1]);
  console.log(`one drawing over ${n} bars, cost per frame:\n${slow.slice(0, 8).map(([t, ms]) => `    ${t.padEnd(24)} ${ms.toFixed(3)} ms`).join('\n')}`);

  const from = view().from;
  mgr.setDrawings(Array.from({ length: 200 }, (_, k) => make(types[k % types.length]!, from, k)));
  const frame = time(30, () => chart.forceRender());
  let x = 0;
  const e = (): ChartPointer => ({ x: (x = (x + 37) % 1100), y: 5, paneIndex: 0, region: 'pane', button: 0, shiftKey: false, altKey: false, ctrlKey: false, metaKey: false, pointerType: 'mouse', clientX: 0, clientY: 0 });
  const move = time(300, () => void chart.inputHandler()!.pointerMove!(e(), false));
  console.log(`200 mixed drawings in view: frame ${frame.toFixed(3)} ms, mouse move (hit test) ${move.toFixed(3)} ms`);
  chart.destroy();
});
