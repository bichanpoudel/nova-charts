# Nova Charts



![Nova Charts terminal](docs/images/terminal.png)

**Version 1.0.0**: see the [changelog](CHANGELOG.md). Try it locally in two commands (`pnpm install`, `pnpm dev`), then read the [user guide](docs/USER-GUIDE.md) or the [getting-started guide](docs/GETTING-STARTED.md) for embedding it in your site.

## Documentation

Start at **[docs/README.md](docs/README.md)** for the full index.

| Guide | For |
| --- | --- |
| [User guide](docs/USER-GUIDE.md) | Everything the terminal does, with shortcuts |
| [API reference](docs/API.md) | Every package's public API |
| [Architecture](docs/ARCHITECTURE.md) | How it fits together |
| [Getting started](docs/GETTING-STARTED.md) | Run the demo; embed a chart, the web component or the full terminal |
| [Data adapters](docs/DATA-ADAPTERS.md) | Connect your own market data (REST, WebSocket, CSV) |
| [Drawings](docs/DRAWINGS.md) | Draw from code, save/load, smart analyses, write custom tools |
| [Papaya Script](docs/PAPAYA-SCRIPT.md) | Write custom indicators in a language compatible with Pine Script® syntax |
| [Security](docs/SECURITY.md) | What the library protects against and the headers/server rules you need in production |
| [Automation](docs/AUTOMATION.md) | Drive the terminal from scripts, tests or LLM tool calls |
| [AGENTS.md](AGENTS.md) and [llms.txt](llms.txt) | AI coding agents and LLMs working with this repo |

## Features

- High-performance canvas engine: 100k+ bars at 60 fps, 18 chart styles, log/percent/indexed scales, time zones and sessions.
- 157 indicators with fills, levels and per-pane legends; favourites; double-click the chart to hide/show them.
- Papaya Script: write your own indicators in a language compatible with Pine Script® syntax, with a built-in editor.
- 96 drawing tools plus smart analyses (auto trendlines, S/R, order blocks, FVG, harmonics).
- Price alerts with sound and desktop notifications; free bar replay; live watchlist.
- Layouts, grids up to 16 charts, templates, undo/redo, command palette, keyboard shortcuts, light/dark themes, full rebranding through one JSON file.

## Packages

| Package | What it is |
| --- | --- |
| `@nova-charts/core` | Framework-agnostic engine: scales, renderer, series, interaction. Zero dependencies, about 34 KB gzip. |
| `@nova-charts/data` | `DataAdapter` interface and a deterministic mock adapter. |
| `@nova-charts/drawings` | Drawing framework: 96 tools, smart analyses (trendlines, S/R, FVG, order blocks…), custom tool API. |
| `@nova-charts/indicators` | 157 built-in indicators, the `ta` maths library, and `IndicatorManager`. |
| `@nova-charts/papaya` | Papaya Script: a bar-by-bar scripting engine for custom indicators, compatible with Pine Script® syntax. |
| `@nova-charts/ui` | React: `<NovaChart>` wrapper and the full `<Terminal>`. |
| `apps/demo` | Demo terminal and performance test bench. |

## Quick start

Requirements: Node 20+ and pnpm 9 (or `npx pnpm@9`).

```sh
pnpm install
pnpm dev            # demo at http://localhost:5173
pnpm test           # unit tests (Vitest)
pnpm e2e            # browser tests + performance gate (Playwright, uses installed Chrome)
pnpm build          # build all packages and the demo
pnpm size           # gzip size budget for the core bundle
pnpm licenses       # regenerate LICENSES.md and fail on non-permissive licenses
pnpm docs:gen       # regenerate docs/reference from the code
pnpm typecheck
```

Demo URL parameters: `?bars=100000&interval=1m&symbol=NYSX:ACME&type=area&tz=America/New_York&theme=light&live=0`.

## Use the engine

```ts
import { createChart } from '@nova-charts/core';

const chart = createChart(document.getElementById('chart')!, {
  theme: 'dark',              // or 'light', or createTheme(darkTheme, { up: '#00c2a8' })
  timeZone: 'America/New_York',
  legend: { title: 'ACME', subtitle: '5m' },
});

const candles = chart.addSeries('candles');
const volume = chart.addSeries('volume', {}, { shareDataWith: candles });
candles.setData(bars);      // Bar[] ({ time: ms UTC, open, high, low, close, volume }) or columnar arrays
candles.update(liveBar);    // appends or replaces the last bar

chart.priceScale('right').setMode('log');      // 'normal' | 'log' | 'percent' | 'indexed'
chart.timeScale().fitContent();
chart.on('crosshairMove', (e) => console.log(e.time, e.price, e.bar));
const png = chart.takeScreenshot({ pixelRatio: 2 }).toDataURL();
```

As a web component:

```html
<nova-chart theme="light" time-zone="Europe/London" style="height: 420px"></nova-chart>
<script type="module">
  import { defineChartElement } from '@nova-charts/core';
  defineChartElement();
  document.querySelector('nova-chart').chart.addSeries('line').setData(bars);
</script>
```

From React:

```tsx
import { NovaChart } from '@nova-charts/ui';
<NovaChart options={{ theme: 'dark' }} onReady={(chart) => chart.addSeries('candles').setData(bars)} />;
```

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Roadmap and decisions: [PROGRESS.md](PROGRESS.md), [DECISIONS.md](DECISIONS.md).

## Rebranding

- Product name, prefixes and homepage: `packages/core/src/brand.ts`.
- Logo: replace `BrandMark` in `packages/ui/src/icons.tsx`, or pass your own `brand` node to `<Terminal>`.
- The small mark inside the chart (it reads "Nova Charts · open source" on hover) is optional: `<Terminal attribution={false} />` removes it (the MIT licence only requires keeping the licence text).
- Every colour, font, radius, spacing value and motion setting, for both the canvas and the DOM: `packages/core/src/theme/tokens.json`.

## Licensing

MIT. Dependencies are permissive only; see [LICENSES.md](LICENSES.md). Market data comes from whichever provider you plug in through a `DataAdapter`, so data licensing stays outside the core.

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
**An open-source trading terminal and charting library**: a fast canvas engine, 157 indicators, 96 drawing tools, alerts, bar replay, a watchlist, and **Papaya Script** for writing your own indicators in a language compatible with Pine Script® syntax. MIT licensed and fully white-label.
