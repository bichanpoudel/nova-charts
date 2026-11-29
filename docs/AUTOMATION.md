# Automation: scripts, tests and AI agents

Everything you can do in the terminal UI is a store action, so a script, a test or an LLM tool call can drive it.

## Get the API

```tsx
<Terminal adapter={adapter} onReady={(api) => { window.terminal = api; }} />
```

`api` is a Zustand store: `api.getState()` returns the state and its actions, and `api.subscribe(listener)` reports changes.

The demo app already exposes `window.__nova = { api, chart, ready, runBenchmark }` (`apps/demo/src/App.tsx`). The Playwright tests in `e2e/` use it.

## Common actions

```ts
const s = api.getState();

s.updateChart({ symbol: 'NOVX:ETHUSD', interval: '15m' });   // the active chart; pass an index as the second argument for another chart
s.updateChart({ style: 'heikin-ashi', scaleMode: 'log' });
s.setGrid('4');                         // '1' | '2h' | '2v' | '3' | '4' | '6' | '8' | '16' | 'custom:3x2'
s.setActive(2);                         // focus the third chart
s.requestRange('3M');                   // '1D' | '5D' | '1M' | '3M' | '6M' | 'YTD' | '1Y' | '5Y' | 'All'
s.requestDate(Date.UTC(2026, 5, 1));    // scroll to a date
s.setActiveTool('fib-retracement');     // arm a drawing tool
s.setDrawings('NOVX:ETHUSD', list);     // replace a symbol's drawings (see DRAWINGS.md for `make()`)
s.setPrefs({ theme: 'light' });
s.undo(); s.redo();

const json = s.exportLayout();          // whole layout as JSON (charts, grid, drawings)
s.importLayout(json);
await s.save();                         // through the configured LayoutStorage
s.notify('Alert: price crossed 120', 'info');
```

Read state:

```ts
import { activeChart, chartRegistry } from '@nova-charts/ui';

const slot = activeChart(api.getState());   // { id, symbol, interval, style, scaleMode, ... }
const chart = chartRegistry.get(slot.id);   // the core Chart instance for that slot
const last = chart?.mainSeries()?.store.last();
const png = chart?.takeScreenshot({ pixelRatio: 2 }).toDataURL();
```

## Deep links

The terminal reads `?symbol=NOVX:BTCUSD&interval=5m&layout=<id>` on load (turn off with `deepLinks={false}`). Use these to send someone, or an agent's browser session, straight to a view.

## Exposing the chart as LLM tools

To let an AI assistant operate the chart, map each tool call to one store action. A minimal set:

| Tool | Arguments | Implementation |
| --- | --- | --- |
| `set_symbol` | `symbol`, optional `interval` | `updateChart({ symbol, interval })` |
| `set_interval` | `interval` (`1m`, `1h`, `1D`, ...) | `updateChart({ interval })` |
| `set_chart_style` | `style` | `updateChart({ style })` |
| `set_range` | `range` | `requestRange(range)` |
| `draw` | `type`, `points: [{time, price}]`, optional `style` | `setDrawings(symbol, [...current, make(type, points, style)])` |
| `clear_drawings` | | `setDrawings(symbol, [])` |
| `get_last_bars` | `count` | read `chartRegistry.get(id).mainSeries().store` columns |
| `snapshot` | | `takeScreenshot().toDataURL()`, returned as an image |

Validate arguments before calling actions: intervals must parse with `parseInterval()` from `@nova-charts/core`, tool types must exist in `allTools()` from `@nova-charts/drawings`, and symbols should come from `adapter.searchSymbols()`.

Times are always UTC milliseconds. Prices are in the symbol's quote currency.

## Testing

- Unit tests (Vitest): `pnpm test`. Test files sit next to the code as `*.test.ts`.
- Browser tests (Playwright, installed Chrome): `pnpm e2e`. They start the demo and drive it through `window.__nova`; see `e2e/terminal.spec.ts` and `e2e/drawings.spec.ts`.
