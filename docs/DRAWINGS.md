# Drawings

`@nova-charts/drawings` adds drawing tools to any core chart. The terminal (`@nova-charts/ui`) already wires it up with a left toolbar, a floating toolbar, a settings dialog and an object tree. This page covers using it directly.

## Attach to a chart

```ts
import { createChart } from '@nova-charts/core';
import { DrawingManager, registerBuiltInTools } from '@nova-charts/drawings';

registerBuiltInTools();                        // all 96 built-in tools; safe to call twice
const chart = createChart(el, { theme: 'dark' });
chart.addSeries('candles').setData(bars);

const drawings = new DrawingManager(chart, { history: true, magnet: 'weak' }); // magnet: 'off' | 'weak' | 'strong'
drawings.setTool('trend-line');               // the user now places the line with two clicks
drawings.on('change', ({ drawings: list, reason }) => save(list));
```

`history: true` keeps an undo stack inside the manager (`undo()`, `redo()`, `canUndo()`). Leave it off when your app has its own history, as the terminal does.

## Draw from code

A drawing is plain data. Anchors are `{ time, price }`, with time in UTC ms. Times may fall between bars or in the future.

```ts
import { make } from '@nova-charts/drawings';

const line = make('trend-line', [
  { time: Date.UTC(2026, 10, 2), price: 101.5 },
  { time: Date.UTC(2026, 10, 20), price: 118 },
], { color: '#f5a623', width: 2 });

const fib = make('fib-retracement', [
  { time: Date.UTC(2026, 9, 1), price: 90 },
  { time: Date.UTC(2026, 10, 1), price: 130 },
]);

drawings.add([line, fib]);
drawings.update([line.id], (d) => ({ ...d, style: { ...d.style, dash: 'dashed' } }));
drawings.remove([fib.id]);
```

Other methods: `getDrawings()`, `setDrawings(list)`, `getSelection()`, `setSelection(ids)`, `bringToFront(ids)`, `sendToBack(ids)`, `group(ids)`, `ungroup(ids)`, `setLocked(ids, bool)`, `setHidden(ids, bool)`, `copy()`, `paste()`, `duplicate()`, `removeAll()`, `hitTest(x, y)`, `toScreen(anchor)`, `toAnchor(point)`, `destroy()`.

Events: `change`, `selectionChange`, `toolChange`, `editText`, `openSettings`, `measure`, `view`.

### Tool ids

`allTools()` lists every registered tool with its `type`, `label`, `category` and anchor count. Common ones:

| Group | Ids |
| --- | --- |
| Lines | `trend-line`, `ray`, `extended-line`, `info-line`, `trend-angle`, `horizontal-line`, `horizontal-ray`, `vertical-line`, `cross-line` |
| Channels | `parallel-channel`, `regression-trend`, `flat-top-bottom`, `disjoint-channel` |
| Fibonacci and Gann | `fib-retracement`, `fib-extension`, `fib-channel`, `fib-time-zone`, `fib-speed-fan`, `fib-circles`, `fib-spiral`, `gann-box`, `gann-fan`, `gann-square` |
| Patterns | `xabcd`, `cypher`, `head-shoulders`, `abcd`, `triangle-pattern`, `three-drives`, `elliott-impulse`, `elliott-correction` |
| Positions and forecasts | `long-position`, `short-position`, `risk-reward`, `position-size`, `projection`, `anchored-vwap`, `fixed-range-volume-profile` |
| Measurers (in the forecasting fly-out) | `price-range`, `date-range`, `date-price-range` |
| Shapes | `rectangle`, `rotated-rectangle`, `circle`, `ellipse`, `triangle`, `polyline`, `path`, `arc`, `curve`, `brush`, `highlighter`, `arrow` |
| Text and notes | `text`, `anchored-text`, `note`, `price-note`, `callout`, `comment`, `price-label`, `signpost`, `flag-mark`, `pin`, `table`, `image`, `emoji` |

## Save and load

```ts
const json = drawings.serialize();                 // { format: 'nova-drawings', version: 1, drawings: [...] }
drawings.setDrawings(DrawingManager.parse(json));  // fills in defaults for missing style fields
```

The terminal stores drawings per symbol inside the layout document, so they survive reloads and interval changes.

## Smart analyses

These functions read bars and return ready-made drawings. Pass the series store as `bars` and an index range (usually the visible one):

```ts
import { autoTrendlines, supportResistanceZones, fvgZones, orderBlocks, structureMarkers } from '@nova-charts/drawings';

const main = chart.mainSeries()!;
const { from, to } = chart.timeScale().visibleBars();
const input = { bars: main.store, from: Math.max(0, from), to: Math.min(main.store.length - 1, to), intervalMs: chart.timeScale().intervalMs };

drawings.add([...autoTrendlines(input), ...supportResistanceZones(input)]);
```

Available: `autoTrendlines`, `supportResistanceZones`, `supplyDemandZones`, `orderBlocks`, `fvgZones`, `structureMarkers` (BOS/CHoCH), `equalHighsLows`, `liquiditySweeps`, `sessionBoxes`, `harmonicPatterns`. Raw helpers: `pivots`, `atr`, `zigzag`, `marketStructure`, `fairValueGaps`, `volumeProfile`, `anchoredVwap`, `regression`.

## Write your own tool

Tools are declarative. Return shapes in screen space and the framework draws them, hit-tests them, adds handles, and handles selection, dragging and undo.

```ts
import { registerTool, type ToolDefinition } from '@nova-charts/drawings';

const midline: ToolDefinition = {
  type: 'midline',
  label: 'Midline',
  category: 'lines',
  icon: 'M4 19L20 5M8 12h8',                    // SVG path on a 24 px grid
  points: 2,                                    // a number, 'free' (freehand) or 'multi' (until double-click)
  defaults: { color: '#4f8cff', width: 1 },
  shapes: ({ pts: [a, b], d }) => {
    const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    return [
      { k: 'line', a, b, color: d.style.color, width: d.style.width },
      { k: 'circle', c: m, r: 3, fill: d.style.color },
    ];
  },
};
registerTool(midline);   // shows up in the terminal toolbar under its category too
```

Custom edit handles: give the tool a `handles(drawing, toScreen)` function returning `{ p, drag(origAnchors, to) => anchors, shape?, cursor? }[]` (the position tools use this for their target, stop, entry and width handles). `sticky: true` keeps a tool armed after each drawing (the brushes). `icon` is SVG path data on a 24px grid, optionally `outline|fill|tint` for solid details and a faint zone. `cursor` is the CSS cursor shown on hover and while dragging, for example `'ns-resize'` for a handle that only changes a price. `pointLabels` (for example `['Entry', 'Target', 'Stop']`) names the anchors in the settings dialog.

Shape kinds: `line`, `poly`, `rect`, `circle`, `ellipse`, `arc`, `path`, `text`, `image`. Data-aware tools get bars through `ctx.data` (see `BarData` in `packages/drawings/src/types.ts`). The built-in tools in `packages/drawings/src/tools/` are working examples.
