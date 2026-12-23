# API reference

The public API of every package. Types are exported from each package's `src/index.ts`, which is the source of truth; this page explains how the pieces fit and which calls you need.

- [`@nova-charts/core`](#nova-chartscore): the chart engine
- [`@nova-charts/data`](#nova-chartsdata): the data contract
- [`@nova-charts/indicators`](#nova-chartsindicators): indicators
- [`@nova-charts/papaya`](#nova-chartspapaya): Papaya Script
- [`@nova-charts/drawings`](#nova-chartsdrawings): drawings
- [`@nova-charts/ui`](#nova-chartsui): React terminal

Conventions: times are UTC milliseconds; bars are `{ time, open, high, low, close, volume? }` or columnar `BarColumns` (one `Float64Array` per field plus `length`); intervals are strings such as `1m`, `4h`, `1D` (`parseInterval`).

---

## @nova-charts/core

### createChart(container, options?) → Chart

| Option | Default | Meaning |
| --- | --- | --- |
| `theme` | `'dark'` | `'dark'`, `'light'` or a `ChartTheme` from `createTheme(base, overrides)` |
| `timeZone` | `'UTC'` | IANA zone, `'UTC'` or `'local'` (axis labels and crosshair) |
| `interval` | inferred | Bar interval, if your data has gaps that confuse inference |
| `crosshair.mode` | `'free'` | `'free'` (price follows the pointer), `'magnet'` (snaps to OHLC), `'hidden'` |
| `grid` | both on | `{ vertical, horizontal }` |
| `timeScale` | | `{ rightOffset, barSpacing, minBarSpacing, … }` |
| `rightPriceScale` / `leftPriceScale` | | `{ visible, mode, inverted, margins, … }` |
| `legend` | visible | Built-in OHLC legend `{ visible, title, subtitle }` |
| `zoom` | | `{ anchor: 'live' | 'cursor', inertia: 'never' | 'touch' | 'always' }` |
| `autoSize` | `true` | Follow the container size |
| `locale`, `ariaLabel`, `pixelRatio` | | Formatting, accessibility, rendering resolution |

### Chart

| Method | Purpose |
| --- | --- |
| `addSeries(type, options?, { paneIndex?, shareDataWith? })` | Add a series. The first one drives the time axis. Types: `SERIES_TYPES` (`candles`, `bars`, `line`, `area`, `baseline`, `columns`, `histogram`, `volume`, …) |
| `removeSeries(s)`, `series()`, `mainSeries()` | Manage series |
| `addPane({ stretch, minHeight })`, `removePane(i)`, `movePane(from, to)`, `pane(i)`, `paneCount()` | Panes below the price pane |
| `timeScale()` | `fitContent()`, `scrollToRealtime()`, `scrollToTime(t)`, `setVisibleTimeRange(from, to)`, `setVisibleLogicalRange(r)`, `getVisibleLogicalRange()`, `visibleBars()`, `zoom(f)`, `scrollByBars(n)`, `setBarSpacing(px)`, `setRightOffset(n)`, `reset()` |
| `priceScale(id = 'right', pane = 0)` | `setMode('normal' | 'log' | 'percent' | 'indexed')`, `setInverted(b)`, `setAutoScale(b)`, `setMargins(top, bottom)`, `reset()` |
| `applyOptions(partial)`, `getOptions()`, `setTheme(t)`, `getTheme()` | Change options at run time |
| `priceToY(price, pane?)`, `yToPrice(y, pane?)`, `timeToX(t)`, `xToTime(x)` | Coordinate conversion (chart CSS px) |
| `setCrosshairPosition(time, price?, pane?)`, `clearCrosshairPosition()` | Drive the crosshair (sync between charts) |
| `setBarShading(predicate, color?)` | Shade bars (extended hours, sessions) |
| `addLayerRenderer((ctx, chart) => void)` | Draw your own overlay; returns a remove function |
| `requestRedraw(layer?)`, `forceRender()` | Repaint |
| `takeScreenshot({ pixelRatio })` | Canvas with every layer |
| `getStats()` | Last frame timings |
| `on(event, handler)` | Returns an unsubscribe function |
| `destroy()` | Free everything |

Events: `layout` `{ panes: [{ top, height }] }` (pane geometry changed), `crosshairMove` `{ time, index, price, paneIndex, point, bar }`, `click` `{ x, y, time, index, price, paneIndex }`, `doubleClick` `{ paneIndex, x, y }`, `visibleRangeChange`, `dataChange` `{ series, kind }`, `resize`, `liveEdgeChange`, `priceScaleChange`.

### Series

| Method | Purpose |
| --- | --- |
| `setData(bars | columns)` | Replace all data (columns are adopted without copying when sorted) |
| `update(bar)` | Same time as the last bar replaces it; a later time appends |
| `applyOptions(partial)` | `title`, `visible`, `priceScaleId`, `lineColor`, `lineWidth` (0 hides the line but keeps scaling and the axis label), `upColor`, `downColor`, `areaTopColor`, `baseValue`, `source`, `lastValueVisible`, `priceLineVisible`, `countdown`, `precision` |
| `setType(type)` | Switch painter, keep data |
| `store` | The `BarStore` (`length`, `time`, `open`… arrays, `at(i)`, `last()`) |
| `lastValue()` | `{ value, time, up }` of the last bar |

Line series break at NaN values, so you can draw separate segments in one series.

### Other exports

Themes (`darkTheme`, `lightTheme`, `createTheme`, `designTokens`), time (`parseInterval`, `intervalToMs`, `TimeZoneResolver`, formatters), number formatting (`formatPrice`, `formatCompact`, `formatPercent`), chart-style transforms (`applyChartStyle`, `heikinAshi`, `renko`, `kagi`, `lineBreak`, `rangeBars`, `pointAndFigure`), the `<nova-chart>` element (`defineChartElement`), and `BRAND`.

---

## @nova-charts/data

`DataAdapter`: `searchSymbols`, `resolveSymbol`, `getBars`, `subscribe`, `unsubscribe`, plus optional `getExchanges`, `getMarks`, `getEvents`, `destroy`. The full contract with examples is in [DATA-ADAPTERS.md](DATA-ADAPTERS.md).

Helpers: `barsToColumns`, `emptyColumns`, `sliceColumns`, `marketStatus`, `sessionSchedule`, `extendedHoursPredicate`, and `MockAdapter` (a deterministic demo feed with sessions, holidays and live ticks).

---

## @nova-charts/indicators

```ts
import { registerBuiltInIndicators, IndicatorManager, computeIndicator, registerIndicator, ta } from '@nova-charts/indicators';

registerBuiltInIndicators();                      // 157 built-ins
const mgr = new IndicatorManager(chart);          // keeps series, panes, legends data in sync with the main series
mgr.set([{ id: 'i1', type: 'rsi', inputs: { length: 21 } }, { id: 'i2', type: 'bollinger', inputs: {} }]);
mgr.legend(null);                                 // rows with formatted values (null = last bar)
mgr.toggleMaximize('i1');

const { v } = computeIndicator('rsi', columns, { length: 14 });   // no chart needed
const sma = ta.sma(closeArray, 20);                               // raw maths
```

**Custom indicator.** `compute` returns one `Float64Array` per plot (NaN = no value), or an `IndicatorOutput` with per-bar `colors`, `marks`, `background`, extra `fills` and computed `levels`:

```ts
registerIndicator({
  id: 'spread', name: 'High-low spread', short: 'Spread', category: 'volatility', overlay: false,
  inputs: [{ key: 'length', label: 'Length', kind: 'int', default: 14, min: 1 }],
  plots: [{ key: 'v', title: 'Spread', kind: 'histogram', color: '#26a69a', color2: '#ef5350' }],
  levels: [{ value: 0 }],
  compute: (b, p) => [ta.sma(ta.sub(b.high.slice(0, b.length), b.low.slice(0, b.length)), Number(p.length))],
});
```

Plot kinds: `line`, `step`, `area`, `histogram` (from zero, coloured by sign), `columns`. Fills: `{ a: plotKey | number, b: plotKey | number, color, colorDown? }`. Built-in reference: [reference/INDICATORS.md](reference/INDICATORS.md).

---

## @nova-charts/papaya

```ts
import { compile, papayaIndicator, PapayaError } from '@nova-charts/papaya';

const script = compile(source);            // throws PapayaError { line, col } on syntax or name errors
script.meta;                               // { title, short, overlay, inputs, plots, hlines, fills, warnings }
const r = script.run(columns, { intervalMs: 3_600_000, inputs: { length: 21 }, timeLimitMs: 5000 });
r.plots; r.marks; r.colorSeries; r.background; r.hlines;

registerIndicator(papayaIndicator('papaya:my-rsi', source));   // behaves like a built-in
```

Language: [PAPAYA-SCRIPT.md](PAPAYA-SCRIPT.md). Functions: [reference/PAPAYA-FUNCTIONS.md](reference/PAPAYA-FUNCTIONS.md).

---

## @nova-charts/drawings

`DrawingManager(chart, { history?, magnet? })` with `setTool`, `add`, `update`, `remove`, `getDrawings`, `setDrawings`, selection, z-order, groups, lock/hide, copy/paste, `serialize()` / `DrawingManager.parse()`, `toScreen` / `toAnchor`. `make(type, points, style?, params?)` builds a drawing; `registerTool(def)` adds a tool. Smart analyses: `autoTrendlines`, `supportResistanceZones`, `fvgZones`, `orderBlocks`, … See [DRAWINGS.md](DRAWINGS.md) and [reference/DRAWING-TOOLS.md](reference/DRAWING-TOOLS.md).

---

## @nova-charts/ui

```tsx
<Terminal adapter={adapter} storage={layoutStorage} brand={<MyLogo />} initialSymbol="EX:AAPL" initialInterval="1D" deepLinks attribution={false} onReady={(api) => …} />
```

`api` is the terminal store (`api.getState()`, `api.subscribe()`). Main actions:

| Area | Actions |
| --- | --- |
| Charts | `updateChart(patch, index?)`, `setGrid(grid)`, `setActive(i)`, `requestRange(id)`, `requestDate(t)` |
| Indicators | `addIndicator(type, inputs?, index?, source?)`, `updateIndicator(id, patch)`, `removeIndicator(id)`, `toggleIndicatorsOff(chartId)` |
| Scripts | `saveScript({ id?, name, source })`, `deleteScript(id)` |
| Drawings | `setDrawings(symbol, list)`, `setActiveTool(type)` |
| Replay | `setReplay({ chartId, phase, index, playing, speed } | null)` |
| Layouts | `save()` (resolves to `false` when the storage refused it), `saveAs(name)`, `openLayout(id)`, `newLayout()`, `importLayout(json)`, `exportLayout()`, `undo()`, `redo()` |
| Preferences | `setPrefs(patch)`: theme, chart appearance, alerts, watchlist, favourites, templates… |
| UI | `setUi({ indicatorsOpen, settingsOpen, alertDialog, editorOpen, … })`, `notify(text, kind)` |

Other exports: `NovaChart` (single chart React wrapper), `chartRegistry` / `indicatorRegistry` (chart and indicator manager per chart id), `LocalLayoutStorage`, `MemoryLayoutStorage`, the `LayoutStorage` interface, `applyUiTokens`, the icon set and `BrandMark`.

Automation recipes and LLM tool mapping: [AUTOMATION.md](AUTOMATION.md).
