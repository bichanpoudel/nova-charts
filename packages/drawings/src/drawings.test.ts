import { BarStore, darkTheme, type DrawContext } from '@nova-charts/core';
import { describe, expect, it } from 'vitest';
import { distToSegment, extendSegment, hitShapes, pointInPolygon, type RenderDefaults } from './geometry';
import { BUILT_IN_TOOLS, registerBuiltInTools } from './index';
import { DrawingManager, stretchStroke } from './manager';
import { allTools, getTool } from './registry';
import { classifyHarmonic, fairValueGaps, marketStructure, pivots, sessionBoxes } from './smart';
import { anchoredVwap, positionQuantity, reversePosition, simulatePosition, volumeProfile } from './tools/forecast';
import { CATEGORIES, DEFAULT_STYLE, type Anchor, type BarData, type Drawing, type P, type ToolContext } from './types';

registerBuiltInTools();

const noop = (): void => {};
const fakeCtx = { measureText: (t: string) => t.length * 7 } as unknown as DrawContext;

function bars(rows: Array<[number, number, number, number]>, volume = 100): BarStore {
  const s = new BarStore();
  s.setBars(rows.map(([o, h, l, c], i) => ({ time: i * 60_000, open: o, high: h, low: l, close: c, volume })));
  return s;
}

/** Linear fake coordinate system: x = time / 6000 (10 px per minute bar), y = 1000 - price * 5. */
function context(d: Drawing, store: BarStore | null = null): ToolContext {
  const toScreen = (a: Anchor): P => ({ x: a.time / 6000, y: 1000 - a.price * 5 });
  const toAnchor = (p: P): Anchor => ({ time: p.x * 6000, price: (1000 - p.y) / 5 });
  const ts = { timeToLogical: (t: number) => t / 60_000, logicalToTime: (l: number) => l * 60_000, barSpacing: 10, intervalMs: 60_000 };
  const data: BarData = {
    store,
    indexAtOrAfter: (t) => (store ? Math.min(store.length - 1, store.lowerBound(t)) : -1),
    indexAtOrBefore: (t) => (store ? Math.max(0, store.upperBound(t) - 1) : -1),
    intervalMs: 60_000,
    precision: 2,
  };
  return {
    d,
    pts: d.points.map(toScreen),
    pane: { x: 0, y: 0, w: 2000, h: 1000 },
    chart: { timeScale: () => ts, getTheme: () => darkTheme, mainSeries: () => null } as unknown as ToolContext['chart'],
    theme: darkTheme,
    data,
    selected: false,
    creating: false,
    toScreen,
    toAnchor,
    formatPrice: (v) => v.toFixed(2),
  };
}

const defaults: RenderDefaults = { color: '#fff', width: 1.5, dash: 'solid', textColor: '#fff', fontFamily: 'sans-serif', fontSize: 13, bold: false, italic: false, rect: { x: 0, y: 0, w: 2000, h: 1000 }, emphasis: false };

function drawingFor(type: string): Drawing {
  const def = getTool(type)!;
  const n = typeof def.points === 'number' ? def.points : 4;
  // Zig-zag anchors spread over time and price.
  const points: Anchor[] = Array.from({ length: n }, (_, i) => ({ time: (20 + i * 15) * 60_000, price: 100 + (i % 2 === 0 ? 0 : 20) + i * 3 }));
  return { id: type, type, points, style: { ...DEFAULT_STYLE, ...(def.defaults ?? {}), text: 'Label' }, params: { ...(def.params ?? {}) }, locked: false, hidden: false, z: 1, paneIndex: 0, createdAt: 1 };
}

describe('geometry', () => {
  it('distance to segments, polygons and extension to the pane', () => {
    expect(distToSegment({ x: 5, y: 5 }, { x: 0, y: 0 }, { x: 10, y: 0 })).toBe(5);
    expect(distToSegment({ x: -3, y: 4 }, { x: 0, y: 0 }, { x: 10, y: 0 })).toBe(5);
    expect(pointInPolygon({ x: 5, y: 5 }, [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }])).toBe(true);
    expect(pointInPolygon({ x: 15, y: 5 }, [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }])).toBe(false);
    const [a, b] = extendSegment({ x: 10, y: 10 }, { x: 20, y: 20 }, { x: 0, y: 0, w: 100, h: 50 }, true, true);
    expect(a).toEqual({ x: 0, y: 0 });
    expect(b).toEqual({ x: 50, y: 50 });
  });
});

describe('tool registry', () => {
  it('covers every category with the full built-in set', () => {
    expect(BUILT_IN_TOOLS.length).toBeGreaterThanOrEqual(95);
    const cats = new Set(allTools().map((t) => t.category));
    for (const c of CATEGORIES) if (c.id !== 'smart') expect(cats.has(c.id), c.id).toBe(true);
    const types = allTools().map((t) => t.type);
    expect(new Set(types).size).toBe(types.length);
    for (const t of allTools()) expect(t.icon.length, t.type).toBeGreaterThan(5);
  });

  it('every drawing tool produces geometry that can be hit near its anchors', () => {
    const store = bars(Array.from({ length: 200 }, (_, i) => [100 + Math.sin(i / 5) * 5, 106 + Math.sin(i / 5) * 5, 94 + Math.sin(i / 5) * 5, 101 + Math.sin(i / 5) * 5]));
    const misses: string[] = [];
    for (const def of allTools()) {
      if (def.mode) continue;
      const d = drawingFor(def.type);
      const c = context(d, store);
      def.init?.(d, c);
      const c2 = context(d, store);
      const shapes = def.shapes(c2);
      expect(Array.isArray(shapes), def.type).toBe(true);
      // Something hit-testable exists somewhere near the anchors (within the bounding box of anchors ± 40 px).
      const xs = c2.pts.map((p) => p.x);
      const ys = c2.pts.map((p) => p.y);
      let hit = false;
      for (let x = Math.min(...xs) - 40; x <= Math.max(...xs) + 40 && !hit; x += 3) {
        for (let y = Math.min(...ys) - 60; y <= Math.max(...ys) + 60 && !hit; y += 3) {
          if (hitShapes(fakeCtx, shapes, { x, y }, defaults)) hit = true;
        }
      }
      if (!hit) misses.push(def.type);
    }
    expect(misses).toEqual([]);
  });
});

describe('volume profile and VWAP', () => {
  it('bins volume, finds the POC and a 70% value area', () => {
    // Three bars: most volume concentrated around 10-11.
    const s = new BarStore();
    s.setBars([
      { time: 0, open: 10, high: 11, low: 10, close: 11, volume: 1000 },
      { time: 1, open: 11, high: 11, low: 10, close: 10, volume: 1000 },
      { time: 2, open: 12, high: 14, low: 12, close: 13, volume: 100 },
    ]);
    const vp = volumeProfile(s, 0, 2, 4)!;
    expect(vp.step).toBe(1);
    // Bin 0 = [10,11): both big bars (low 10 to high 11 spans bins 0..1).
    expect(vp.up[0]! + vp.down[0]!).toBeCloseTo(1000);
    expect(vp.poc === 0 || vp.poc === 1).toBe(true);
    const total = Array.from(vp.up).reduce((a, b) => a + b, 0) + Array.from(vp.down).reduce((a, b) => a + b, 0);
    expect(total).toBeCloseTo(2100);
    let va = 0;
    for (let b = vp.vaLow; b <= vp.vaHigh; b++) va += vp.up[b]! + vp.down[b]!;
    expect(va / total).toBeGreaterThanOrEqual(0.7);
  });

  it('anchored VWAP equals the volume-weighted typical price', () => {
    const s = new BarStore();
    s.setBars([
      { time: 0, open: 1, high: 3, low: 1, close: 2, volume: 10 },
      { time: 1, open: 2, high: 6, low: 3, close: 3, volume: 30 },
    ]);
    const { vwap } = anchoredVwap(s, 0);
    expect(vwap[0]).toBeCloseTo(2);
    expect(vwap[1]).toBeCloseTo((2 * 10 + 4 * 30) / 40);
  });
});

describe('anchored VWAP drawing', () => {
  const rows = Array.from({ length: 50_000 }, (_, i): [number, number, number, number] => [100, 102 + (i % 7), 98 - (i % 5), 100]);
  const tool = getTool('anchored-vwap')!;
  const drawn = (st: BarStore, viewAt: number, anchor = 0): Array<{ hit: P[] }> => {
    const d: Drawing = { ...drawingFor('anchored-vwap'), points: [{ time: anchor * 60_000, price: 100 }] };
    const c = context(d, st);
    // The 200-bar pane, scrolled so that bar `viewAt` is at its left edge.
    c.toScreen = (a) => ({ x: a.time / 6000 - viewAt * 10, y: 1000 - a.price * 5 });
    c.toAnchor = (p) => ({ time: (p.x + viewAt * 10) * 6000, price: (1000 - p.y) / 5 });
    return tool.shapes(c).filter((s) => s.k === 'path') as unknown as Array<{ hit: P[] }>;
  };

  it('works on the bars in view only, with the values of the whole range', () => {
    const st = bars(rows);
    const { vwap } = anchoredVwap(st, 0);
    const [main] = drawn(st, 30_000);
    expect(main!.hit.length).toBeLessThan(210);
    expect(main!.hit[0]!.x).toBeLessThanOrEqual(0);
    expect(main!.hit[main!.hit.length - 1]!.x).toBeGreaterThanOrEqual(2000);
    for (const p of main!.hit) expect(p.y).toBeCloseTo(1000 - vwap[Math.round(p.x / 10) + 30_000]! * 5, 6);
  });

  it('follows a live bar, starts at its anchor and draws nothing when it is right of the view', () => {
    const st = bars(rows.slice(0, 100));
    const end = (): P => drawn(st, 0)[0]!.hit.at(-1)!;
    const before = end();
    st.update({ time: 99 * 60_000, open: 100, high: 400, low: 98, close: 300, volume: 5000 });
    expect(end().y).toBeLessThan(before.y);
    st.update({ time: 100 * 60_000, open: 100, high: 101, low: 98, close: 100, volume: 1 });
    expect(end().x).toBe(1000);
    expect(drawn(st, 0, 40)[0]!.hit[0]!.x).toBe(400);
    expect(drawn(bars(rows.slice(0, 1000)), 0, 900)[0]?.hit ?? []).toEqual([]);
  });
});

describe('smart tools', () => {
  it('finds swing pivots', () => {
    const closes = [1, 2, 3, 4, 5, 4, 3, 2, 1, 2, 3];
    const s = bars(closes.map((c) => [c, c + 0.5, c - 0.5, c]));
    const p = pivots(s, 0, s.length - 1, 2, 2);
    expect(p.highs).toEqual([4]);
    expect(p.lows).toEqual([8]);
  });

  it('detects and fills fair value gaps', () => {
    const s = bars([
      [10, 11, 9, 10],
      [10, 14, 10, 14],
      [14, 16, 12, 15], // low 12 > high of bar 0 (11): bullish gap [11, 12]
      [15, 15, 13, 14],
      [14, 14, 10.5, 11], // trades back below 11: filled
    ]);
    const gaps = fairValueGaps(s, 0, 4);
    expect(gaps).toHaveLength(1);
    expect(gaps[0]).toMatchObject({ dir: 'up', bottom: 11, top: 12, filled: true, end: 4 });
  });

  it('labels break of structure and change of character', () => {
    // Up swing, pullback, break above (BOS up), then a break below the last low (CHoCH down).
    const path = [10, 11, 12, 14, 12, 11, 12, 15, 16, 14, 12, 10, 9, 8];
    const s = bars(path.map((c) => [c, c + 0.2, c - 0.2, c]));
    const ev = marketStructure(s, 0, s.length - 1, 1);
    expect(ev.some((e) => e.kind === 'BOS' && e.dir === 'up')).toBe(true);
    expect(ev.some((e) => e.kind === 'CHoCH' && e.dir === 'down')).toBe(true);
  });

  it('classifies a textbook Gartley', () => {
    // XA = 100 -> 200; AB retraces 0.618 -> 138.2; BC 0.618 of AB -> 176.4; AD 0.786 -> D = 121.4 (CD/BC ≈ 1.437)
    expect(classifyHarmonic(100, 200, 138.2, 176.4, 121.4)).toBe('Gartley');
    expect(classifyHarmonic(100, 200, 190, 195, 50)).toBeNull();
  });

  it('session boxes only on intraday data', () => {
    const s = bars(Array.from({ length: 50 }, () => [1, 2, 0, 1]));
    expect(sessionBoxes({ bars: s, from: 0, to: 49, intervalMs: 86_400_000 })).toEqual([]);
  });
});

describe('long / short position', () => {
  // Bars: 0 below entry, 1 touches 100 (fill), 2 drifts, 3 reaches the target (106) for a long.
  const rows: Array<[number, number, number, number]> = [
    [95, 97, 94, 96],
    [96, 101, 98, 100],
    [100, 103, 99, 102],
    [102, 107, 101, 106],
    [106, 108, 90, 92],
  ];
  it('fills on the first bar that touches the entry and closes at the target', () => {
    const st = bars(rows);
    expect(simulatePosition(st, 0, 4, 'long', 100, 106, 97)).toEqual({ status: 'target', entryIndex: 1, exitIndex: 3, exitPrice: 106 });
  });
  it('closes at the stop, and a bar that reaches both counts as the stop', () => {
    const st = bars(rows);
    expect(simulatePosition(st, 0, 4, 'short', 100, 94, 103).status).toBe('stop');
    expect(simulatePosition(st, 0, 4, 'short', 100, 94, 103).exitIndex).toBe(2);
    // Bar 4 spans 90..108: target 91 and stop 107.5 both inside, opened at bar 4.
    expect(simulatePosition(st, 4, 4, 'short', 100, 91, 107.5)).toMatchObject({ status: 'stop', exitPrice: 107.5 });
  });
  it('stays open (last close) or waiting (entry never touched)', () => {
    const st = bars(rows);
    expect(simulatePosition(st, 0, 2, 'long', 100, 120, 80)).toEqual({ status: 'open', entryIndex: 1, exitIndex: 2, exitPrice: 102 });
    expect(simulatePosition(st, 0, 4, 'long', 150, 160, 140).status).toBe('waiting');
  });
  it('sizes from account risk unless a quantity is given', () => {
    expect(positionQuantity({ account: 10000, riskPercent: 1, quantity: 0 }, 100, 95)).toBe(20);
    expect(positionQuantity({ account: 10000, riskPercent: 1, quantity: 3 }, 100, 95)).toBe(3);
  });
  it('reverses long <-> short by mirroring target and stop around the entry', () => {
    const d = { ...drawingFor('long-position'), points: [{ time: 0, price: 100 }, { time: 60_000, price: 110 }, { time: 60_000, price: 95 }] };
    const r = reversePosition(d);
    expect(r.type).toBe('short-position');
    expect(r.points.map((p) => p.price)).toEqual([100, 90, 105]);
    expect(reversePosition(r).points.map((p) => p.price)).toEqual([100, 110, 95]);
  });
  it('labels the trade result and gives handles resize cursors', () => {
    const st = bars(rows);
    const def = getTool('long-position')!;
    const d = { ...drawingFor('long-position'), points: [{ time: 0, price: 100 }, { time: 4 * 60_000, price: 106 }, { time: 4 * 60_000, price: 97 }] };
    const texts = def.shapes(context(d, st)).flatMap((x) => (x.k === 'text' ? [x.text] : []));
    expect(texts.some((t) => t.includes('Closed'))).toBe(true);
    expect(texts.some((t) => t.startsWith('Target 106.00'))).toBe(true);
    const hs = def.handles!(d, context(d).toScreen);
    expect(hs.map((h) => h.cursor)).toEqual(['ns-resize', 'ns-resize', 'ew-resize', 'move']);
    // The target handle cannot cross the entry.
    expect(hs[0]!.drag(d.points, { time: 0, price: 90 })[1]!.price).toBe(100);
  });
});

describe('freehand strokes', () => {
  const stroke = [
    { time: 0, price: 100 },
    { time: 50, price: 110 },
    { time: 100, price: 90 },
  ];
  it('moving one end stretches the stroke and keeps the other end fixed', () => {
    const out = stretchStroke(stroke, 2, { time: 200, price: 80 });
    expect(out[0]).toEqual({ time: 0, price: 100 });
    expect(out[2]).toEqual({ time: 200, price: 80 });
    expect(out[1]).toEqual({ time: 100, price: 120 });   // halfway in time, price scaled by -20/-10
  });
  it('translates when both ends share a time or price', () => {
    const flat = [{ time: 0, price: 5 }, { time: 10, price: 5 }];
    expect(stretchStroke(flat, 1, { time: 20, price: 7 })).toEqual([{ time: 0, price: 5 }, { time: 20, price: 7 }]);
  });
  it('brushes stay armed between strokes', () => {
    expect(getTool('brush')!.sticky).toBe(true);
    expect(getTool('highlighter')!.sticky).toBe(true);
    expect(getTool('trend-line')!.sticky).toBeUndefined();
  });
  it('every icon has at most three layers and some outline or fill', () => {
    for (const t of allTools()) {
      const parts = t.icon.split('|');
      expect(parts.length, t.type).toBeLessThanOrEqual(3);
      expect(!!(parts[0] || parts[1]), t.type).toBe(true);
    }
  });
});

describe('serialisation', () => {
  it('round-trips versioned JSON and rejects other formats', () => {
    const d = drawingFor('fib-retracement');
    const json = JSON.stringify({ format: 'nova-drawings', version: 1, drawings: [d] });
    expect(DrawingManager.parse(json)).toEqual([d]);
    expect(() => DrawingManager.parse('{"format":"other"}')).toThrow();
  });
  void noop;
});

describe('default text colour', () => {
  it('follows the theme (empty) so text stays readable on light backgrounds', async () => {
    const { DEFAULT_STYLE } = await import('./types');
    expect(DEFAULT_STYLE.textColor).toBe('');
  });
});
