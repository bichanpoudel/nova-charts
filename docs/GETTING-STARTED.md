# Getting started

Nova Charts ships as four packages in one pnpm workspace:

| Package | Use it when you want |
| --- | --- |
| `@nova-charts/core` | Just a chart: canvas engine, series, scales, events. No dependencies, framework-agnostic. |
| `@nova-charts/data` | The `DataAdapter` contract that feeds the terminal, plus a mock adapter. |
| `@nova-charts/drawings` | Drawing tools (96 tools plus smart analyses) on top of a core chart. |
| `@nova-charts/ui` | The full React trading terminal: top bar, symbol search, layouts, toolbars. |

The packages are not on npm yet. Use them in one of two ways:

1. **Inside this repo**: add your app under `apps/` and depend on `"@nova-charts/core": "workspace:*"` (and so on).
2. **From another project**: run `pnpm build`. Each package writes `dist/`, and `publishConfig` points `main`/`types` at it. Then run `pnpm pack` in a package folder and install the tarball, or publish to your own registry.

## Run the demo

Requires Node 22.12+ (26 recommended) and pnpm 12 (`npx pnpm@12` works).

```sh
git clone https://github.com/bichanpoudel/nova-charts.git
cd nova-charts
pnpm install
pnpm dev          # http://localhost:5173
```

Demo URL parameters: `?symbol=NOVX:BTCUSD&interval=1m&bars=100000&live=0&theme=light`.

## 1. A bare chart (any framework, or none)

```ts
import { createChart, type Bar } from '@nova-charts/core';

const chart = createChart(document.getElementById('chart')!, {
  theme: 'dark',                  // 'light', or createTheme(darkTheme, { up: '#00c2a8' })
  timeZone: 'America/New_York',
  legend: { title: 'ACME', subtitle: '5m' },
});

const bars: Bar[] = [
  { time: Date.UTC(2026, 0, 2, 14, 30), open: 100, high: 101, low: 99.5, close: 100.6, volume: 1200 },
  // ... time is UTC milliseconds, sorted ascending
];

const candles = chart.addSeries('candles');
chart.addSeries('volume', {}, { shareDataWith: candles });
candles.setData(bars);               // Bar[] or columnar BarColumns (Float64Arrays; faster for big data)
candles.update(nextBar);             // same time as the last bar replaces it, a later time appends

chart.priceScale('right').setMode('log');   // 'normal' | 'log' | 'percent' | 'indexed'
chart.timeScale().fitContent();
chart.on('crosshairMove', (e) => console.log(e.time, e.price, e.bar));
const png = chart.takeScreenshot({ pixelRatio: 2 }).toDataURL();
```

The container needs a size (for example `height: 480px`). The chart follows the container's size by itself.

Series types: `candles`, `hollow-candles`, `bars`, `high-low`, `line`, `line-markers`, `step`, `area`, `baseline`, `columns`, `volume` (see `SERIES_TYPES`). Derived styles such as Heikin Ashi, Renko, Kagi, Line Break, Range and Point & Figure come from `applyChartStyle()` and the transforms exported by `@nova-charts/core`.

### Web component

```html
<nova-chart theme="light" time-zone="Europe/London" style="height: 420px"></nova-chart>
<script type="module">
  import { defineChartElement } from '@nova-charts/core';
  defineChartElement();
  document.querySelector('nova-chart').chart.addSeries('line').setData(bars);
</script>
```

### React chart

```tsx
import { NovaChart } from '@nova-charts/ui';

<NovaChart options={{ theme: 'dark' }} onReady={(chart) => chart.addSeries('candles').setData(bars)} />;
```

## 2. The full terminal (React)

```tsx
import { Terminal } from '@nova-charts/ui';
import { MockAdapter } from '@nova-charts/data';

const adapter = new MockAdapter();           // replace with your own DataAdapter

export function App() {
  return (
    <div style={{ height: '100vh' }}>
      <Terminal
        adapter={adapter}
        initialSymbol="NOVX:BTCUSD"
        initialInterval="1m"
        brand="My Desk"                      // or null to hide
        onReady={(api) => { (window as any).terminal = api; }}
      />
    </div>
  );
}
```

### Styling the terminal

The terminal's DOM is styled with Tailwind CSS v3 classes whose colours, fonts and radii all point at the design tokens. Your app compiles them:

```css
/* app.css */
@import '@nova-charts/ui/theme.css';   /* tokens as CSS variables, menus, dialogs */
@tailwind base;
@tailwind components;
@tailwind utilities;
```

```js
// tailwind.config.js
import nova from '@nova-charts/ui/tailwind-preset';

export default {
  presets: [nova],
  content: [
    './src/**/*.{ts,tsx,html}',
    './node_modules/@nova-charts/ui/{src,dist}/**/*.{js,ts,tsx}',   // the terminal's own classes
  ],
};
```

Inside this repository, `apps/demo/vite.config.ts` shows the same setup. The canvas (the engine, `<NovaChart>`, the web component) needs no CSS at all.

`TerminalProps`:

| Prop | Meaning |
| --- | --- |
| `adapter` | Required. Your market data source; see [DATA-ADAPTERS.md](DATA-ADAPTERS.md). |
| `storage` | Where layouts are saved. Default `LocalLayoutStorage` (browser localStorage); `MemoryLayoutStorage` for tests; implement `LayoutStorage` to save on a server. |
| `brand` | Node shown at the left of the top bar. `null` hides it. |
| `initialSymbol`, `initialInterval` | Used when no saved layout exists. |
| `deepLinks` | Read `?symbol=&interval=&layout=` from the URL. Default `true`. |
| `commands` | Extra entries for the command palette (Ctrl/Cmd+K). |
| `attribution` | Small "Nova Charts · open source" link in the chart. Default `true`; `false` removes it. |
| `onReady(api)` | Gives you the terminal store for automation; see [AUTOMATION.md](AUTOMATION.md). |

## Next

- [DATA-ADAPTERS.md](DATA-ADAPTERS.md): connect a REST, WebSocket or CSV data source.
- [DRAWINGS.md](DRAWINGS.md): drawings from code, custom tools, smart analyses, save and load.
- [AUTOMATION.md](AUTOMATION.md): drive the terminal from scripts, tests or an AI agent.
- [../AGENTS.md](../AGENTS.md): rules for AI coding agents working in this repo.
- Rebranding: product name in `packages/core/src/brand.ts`; every colour, font and spacing value in `packages/core/src/theme/tokens.json`.
