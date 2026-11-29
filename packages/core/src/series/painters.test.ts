import { describe, expect, it } from 'vitest';
import { BarStore } from '../model/bar-store';
import type { RectBatch } from '../render/batch';
import type { DrawContext } from '../render/types';
import { PriceScale } from '../scales/price-scale';
import { TimeScale } from '../scales/time-scale';
import { darkTheme } from '../theme/theme';
import { PAINTERS } from './painters';
import { Series } from './series';

/** DrawContext that records filled rectangles (device px). */
function recorder(): { ctx: DrawContext; rects: Array<{ x: number; y: number; w: number; h: number }> } {
  const rects: Array<{ x: number; y: number; w: number; h: number }> = [];
  const noop = (): void => {};
  const ctx: DrawContext = {
    pixelRatio: 1,
    width: 500,
    height: 300,
    clear: noop,
    save: noop,
    restore: noop,
    clip: noop,
    globalAlpha: noop,
    fillRect: noop,
    hLine: noop,
    vLine: noop,
    line: noop,
    polyline: noop,
    fillArea: noop,
    fillBetween: noop,
    path: noop,
    image: noop,
    fillRects: (b: RectBatch) => {
      for (let i = 0; i < b.count; i++) rects.push({ x: b.x[i]!, y: b.y[i]!, w: b.w[i]!, h: b.h[i]! });
    },
    strokeRects: noop,
    circles: noop,
    roundRect: noop,
    text: noop,
    measureText: () => 0,
  };
  return { ctx, rects };
}

function setup(inverted: boolean) {
  const store = new BarStore();
  store.setBars(Array.from({ length: 20 }, (_, i) => ({ time: i * 60_000, open: 10 + i, high: 12 + i, low: 9 + i, close: 11 + i })));
  const ts = new TimeScale({ barSpacing: 20, rightOffset: 0 });
  ts.setWidth(500);
  ts.setTimes(store.time, store.length, 'reset', 0);
  const ps = new PriceScale('right', { inverted, marginTop: 0, marginBottom: 0 });
  ps.height = 300;
  ps.autoFit(0, 40);
  const series = new Series('columns', {}, store);
  return { store, ts, ps, series };
}

describe('columns painter', () => {
  for (const inverted of [false, true]) {
    it(`grows from the scale's low end (inverted=${inverted})`, () => {
      const { store, ts, ps, series } = setup(inverted);
      const { ctx, rects } = recorder();
      const { from, to } = ts.visibleBars();
      PAINTERS.columns({ ctx, x0: 0, y0: 0, width: 500, height: 300, ts, ps, series, main: store, from, to, visibleFrom: from, theme: darkTheme });
      expect(rects.length).toBeGreaterThan(0);
      for (const r of rects) {
        if (inverted) expect(r.y).toBe(0);
        else expect(r.y + r.h).toBe(300);
      }
    });
  }
});
