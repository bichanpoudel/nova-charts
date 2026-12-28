import { describe, expect, it } from 'vitest';
import { hidesTick, layoutAxisLabels } from './axis-labels';

describe('price axis labels', () => {
  it('a two-line label (price and countdown) hides ticks beside either line', () => {
    const labels = [{ y: 100, h: 34 }]; // covers 90..124
    layoutAxisLabels(labels, 0, 400, 20);
    // Used to be measured from the price line alone, so a tick at 118 peeked out from under the countdown.
    for (const y of [85, 100, 118, 130]) expect(hidesTick(labels, y, 20, 6.5), `tick at ${y}`).toBe(true);
    for (const y of [83, 131]) expect(hidesTick(labels, y, 20, 6.5), `tick at ${y}`).toBe(false);
  });

  it('ticks give way to where a label is drawn, not to its price', () => {
    const labels = [{ y: 100, h: 20 }, { y: 95, h: 34 }];
    layoutAxisLabels(labels, 0, 400, 20);
    expect(labels).toEqual([{ y: 95, h: 34 }, { y: 130, h: 20 }]); // pushed down
    expect(hidesTick(labels, 140, 20, 6.5)).toBe(true);
    const edge = [{ y: 395, h: 34 }];
    layoutAxisLabels(edge, 0, 400, 20);
    expect(edge[0]!.y).toBe(376); // shifted up inside the pane
    expect(hidesTick(edge, 362, 20, 6.5)).toBe(true);
    const above = [{ y: -50, h: 20 }];
    layoutAxisLabels(above, 0, 400, 20);
    expect(above[0]!.y).toBe(10);
  });

  it('no labels hide nothing', () => {
    layoutAxisLabels([], 0, 100, 20);
    expect(hidesTick([], 50, 20, 6.5)).toBe(false);
  });
});
