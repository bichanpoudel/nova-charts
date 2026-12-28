# Nova Charts

**An advanced, open-source financial charting library for the web.** A zero-dependency TypeScript engine that draws 100,000+ candles at 60 fps, with 157 technical indicators, 96 drawing tools, a scripting language for custom indicators, and a pluggable data layer. Use the engine on its own in any framework, or start from the optional React trading terminal built on top of it.

MIT licensed · white-label · TypeScript · Canvas 2D · no runtime dependencies in the core (about 35 KB gzip)

**[Live demo](https://bichanpoudel.github.io/nova-charts/)** (runs on simulated data)

![A Nova Charts chart with indicators, drawings and events](docs/images/terminal.png)

## Why Nova Charts

| | |
| --- | --- |
| **Fast** | Layered canvas renderer with per-pixel decimation: 100k bars pan and zoom at 60 fps, checked by a performance test in CI. Bars are stored in columns (`Float64Array`), so big histories cost little memory. |
| **Complete** | 18 chart styles (candles, Heikin Ashi, Renko, Kagi, Point & Figure…), log / percent / indexed scales, multiple panes, time zones and trading sessions with gap-free axes. |
| **Analysis built in** | 157 indicators with fills, levels and per-bar colours; 96 drawing tools (trend lines, Fibonacci, Gann, patterns, long/short positions that replay the bars, volume profiles); smart analyses such as auto trendlines, support/resistance, order blocks and fair-value gaps. |
| **Programmable** | Papaya Script, a bar-by-bar language for custom indicators that is compatible with Pine Script® syntax. Or register indicators directly in TypeScript. |
| **Your data** | One `DataAdapter` interface for history, live updates, symbol search, and corporate events and news. No market data is bundled. |
| **Yours to brand** | Every colour, font, radius and spacing value lives in one JSON token file; the product name in one TypeScript file. |

## Install

The packages are not on npm yet. Clone and build, then depend on them from your workspace or install the packed tarballs:

```sh
git clone https://github.com/bichanpoudel/nova-charts.git
cd nova-charts
pnpm install        # Node 26 (22.12+ works) and pnpm 12 (npx pnpm@12 works)
pnpm build          # writes dist/ for every package
cd packages/core && pnpm pack   # → nova-charts-core-1.2.0.tgz, install it in your app
```

Inside this repository, add an app under `apps/` and use `"@nova-charts/core": "workspace:*"`. Details: [docs/GETTING-STARTED.md](docs/GETTING-STARTED.md).

## Quick start

### A chart in any framework (or none)

```ts
import { createChart, type Bar } from '@nova-charts/core';

const chart = createChart(document.getElementById('chart')!, {
  theme: 'dark',                    // 'light', or createTheme(darkTheme, { up: '#00c2a8' })
  timeZone: 'America/New_York',
});

const candles = chart.addSeries('candles');
chart.addSeries('volume', {}, { shareDataWith: candles });

candles.setData(bars);              // Bar[]: { time (UTC ms), open, high, low, close, volume }
candles.update(liveBar);            // same time replaces the last bar, a later time appends

chart.priceScale('right').setMode('log');          // 'normal' | 'log' | 'percent' | 'indexed'
chart.timeScale().fitContent();
chart.on('crosshairMove', (e) => console.log(e.time, e.price, e.bar));
```

The container needs a size (for example `height: 480px`); the chart follows it when it resizes.

### Indicators

```ts
import { registerBuiltInIndicators, IndicatorManager, computeIndicator } from '@nova-charts/indicators';

registerBuiltInIndicators();
const indicators = new IndicatorManager(chart);    // adds series and panes, recomputes on new data
indicators.set([
  { id: 'rsi', type: 'rsi', inputs: { length: 14 } },
  { id: 'bb', type: 'bollinger', inputs: {} },
]);

const { v } = computeIndicator('rsi', columns, { length: 14 });   // or just the maths, no chart
```

### Drawings

```ts
import { DrawingManager, make, registerBuiltInTools } from '@nova-charts/drawings';

registerBuiltInTools();
const drawings = new DrawingManager(chart, { history: true });
drawings.setTool('trend-line');                    // let the user draw…
drawings.add([make('fib-retracement', [             // …or draw from code
  { time: Date.UTC(2026, 9, 1), price: 90 },
  { time: Date.UTC(2026, 10, 1), price: 130 },
])]);
const saved = drawings.serialize();                // JSON you can store and load again
```

### Custom indicators in Papaya Script

```ts
import { papayaIndicator } from '@nova-charts/papaya';
import { registerIndicator } from '@nova-charts/indicators';

registerIndicator(papayaIndicator('papaya:my-rsi', `
//@version=5
indicator("My RSI")
len = input.int(14, "Length")
plot(ta.rsi(close, len), "RSI")
`));
indicators.set([{ id: 'x', type: 'papaya:my-rsi', inputs: { length: 21 } }]);   // input keys come from their titles
```

### Web component and React

```html
<nova-chart theme="light" style="height: 420px"></nova-chart>
<script type="module">
  import { defineChartElement } from '@nova-charts/core';
  defineChartElement();
  document.querySelector('nova-chart').chart.addSeries('line').setData(bars);
</script>
```

```tsx
import { NovaChart } from '@nova-charts/ui';
<NovaChart options={{ theme: 'dark' }} onReady={(chart) => chart.addSeries('candles').setData(bars)} />;
```

### Connect your data

```ts
import type { DataAdapter } from '@nova-charts/data';

const adapter: DataAdapter = {
  id: 'my-feed',
  name: 'My feed',
  searchSymbols: (query) => api.search(query),
  resolveSymbol: (symbol) => api.symbolInfo(symbol),
  getBars: (symbol, interval, from, to) => api.history(symbol.ticker, interval, from, to),
  subscribe: (symbol, interval, onBar) => api.stream(symbol.ticker, interval, onBar),
  unsubscribe: (id) => api.stop(id),
  getEvents: (symbol, from, to) => api.events(symbol.ticker, from, to),   // optional: earnings, dividends, news
};
```

REST + WebSocket and CSV templates: [docs/DATA-ADAPTERS.md](docs/DATA-ADAPTERS.md).

## Optional: the trading terminal

`@nova-charts/ui` is a complete React reference UI built only on the public APIs above: symbol search, interval and chart-type menus, drawing toolbar with grouped fly-outs, indicator dialog and templates, layouts and multi-chart grids, alerts, bar replay, watchlist, news and events, a Papaya Script editor, undo/redo, light and dark themes. Use it as is, restyle it with the tokens, or read it as an example of how to build your own UI.

```tsx
import { Terminal } from '@nova-charts/ui';

<div style={{ height: '100vh' }}>
  <Terminal adapter={myAdapter} initialSymbol="NASDAQ:AAPL" initialInterval="1D" onReady={(api) => { /* drive it from code */ }} />
</div>;
```

The terminal is styled with Tailwind CSS v3 and the design tokens: import `@nova-charts/ui/theme.css` and add the bundled preset to your Tailwind config ([styling the terminal](docs/GETTING-STARTED.md#styling-the-terminal)). The engine and `<NovaChart>` need no CSS.

Try it: `pnpm dev`, then open http://localhost:5173. Everything it does: [docs/USER-GUIDE.md](docs/USER-GUIDE.md).

<img src="docs/images/phone.png" alt="The terminal on a phone, with drawing tools and panels on a bottom bar" width="260">

On phones the chart takes the full width, and tools and panels open from a bottom bar.

## Packages

| Package | What it is |
| --- | --- |
| [`@nova-charts/core`](packages/core) | The engine: chart, panes, scales, series and painters, renderer, interaction, themes, time zones, chart-style transforms, web component. Zero dependencies. |
| [`@nova-charts/data`](packages/data) | The `DataAdapter` contract, market sessions and status, and a deterministic mock adapter for demos and tests. |
| [`@nova-charts/indicators`](packages/indicators) | 157 indicators as declarative definitions, the `ta` maths library, `IndicatorManager`. |
| [`@nova-charts/drawings`](packages/drawings) | `DrawingManager`, 96 declarative drawing tools, smart analyses, custom-tool API. |
| [`@nova-charts/papaya`](packages/papaya) | Papaya Script lexer, parser, compiler and bar-by-bar runtime with about 150 built-ins. |
| [`@nova-charts/ui`](packages/ui) | React: `<NovaChart>` wrapper and the optional `<Terminal>`. |
| [`apps/demo`](apps/demo) | Demo app and performance bench. |

## Documentation

| Guide | |
| --- | --- |
| [Getting started](docs/GETTING-STARTED.md) | Install, a bare chart, the web component, React, the terminal |
| [API reference](docs/API.md) | Public API of every package |
| [Data adapters](docs/DATA-ADAPTERS.md) | Connect any market data: REST, WebSocket, CSV, events and news |
| [Drawings](docs/DRAWINGS.md) | Draw from code, save and load, smart analyses, write your own tools |
| [Papaya Script](docs/PAPAYA-SCRIPT.md) | The custom-indicator language |
| [Architecture](docs/ARCHITECTURE.md) | How the engine and packages fit together |
| [Automation](docs/AUTOMATION.md) | Drive charts and the terminal from code, tests or LLM tool calls |
| [Security](docs/SECURITY.md) | Built-in protections and a production checklist |
| [User guide](docs/USER-GUIDE.md) | The optional terminal, screen by screen |
| References | [Indicators](docs/reference/INDICATORS.md) · [Drawing tools](docs/reference/DRAWING-TOOLS.md) · [Papaya functions](docs/reference/PAPAYA-FUNCTIONS.md) (generated from the code) |
| For AI assistants | [llms.txt](llms.txt) (index for LLMs) · [AGENTS.md](AGENTS.md) (rules for coding agents) |

## Development

```sh
pnpm dev            # demo at http://localhost:5173
pnpm typecheck      # strict TypeScript across packages
pnpm lint           # ESLint, zero warnings
pnpm test           # unit tests (Vitest)
pnpm e2e            # browser tests and the 60 fps performance gate (Playwright, installed Chrome)
pnpm size           # core bundle gzip budget
pnpm run licenses   # fails on any non-permissive dependency
pnpm docs:gen       # regenerate docs/reference from the code
```

Contributions are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md). Project history and design notes: [changelog](CHANGELOG.md), [decisions](docs/project/DECISIONS.md), [progress](docs/project/PROGRESS.md), [defect log](docs/project/AUDIT.md).

## Rebranding

- Product name, storage prefixes and homepage: `packages/core/src/brand.ts`.
- Colours, fonts, radii, spacing and motion for both the canvas and the DOM: `packages/core/src/theme/tokens.json`.
- Logo: replace `BrandMark` in `packages/ui/src/icons.tsx`, or pass your own `brand` node to `<Terminal>`.
- The small in-chart mark is optional: `<Terminal attribution={false} />`. The MIT licence only requires keeping the licence text.

## License

MIT. Dependencies are permissive only; see [LICENSES.md](LICENSES.md). Market data comes from whichever provider you connect through a `DataAdapter`, so data licensing stays with you and your provider.

Pine Script® is a trademark of TradingView, Inc. Papaya Script is an independent implementation, not affiliated with TradingView.

## Project Status and Disclosure

**Early stage.** Nova Charts is in its initial development phase. It may not work
on every platform, browser or device, and some features are incomplete. Test it
carefully in your own environment before using it in anything important.

**Built with AI.** This project was created with the help of AI coding tools.
Review the code, run the tests, and audit it before using it in production.

**Original code.** The code, icons, styles and assets in this repository were
written from scratch. No source code, assets or other material from any
proprietary or third-party charting product was copied or used. Features and
workflows were inspired by publicly documented capabilities of existing
charting platforms and by common industry conventions; the implementation and
visual design are our own.

**Independent project.** Nova Charts is not affiliated with, endorsed by, or
sponsored by any other charting product or company. All trademarks belong to
their respective owners.

**No warranty, not financial advice.** This software is provided "as is" under
the license in this repository. Charts, indicators and signals are for
information only and are not investment advice. You are responsible for any
decisions you make with them.

**Contributions.** Bug reports, test results and pull requests are welcome.
Please do not submit code or assets copied from proprietary products.
