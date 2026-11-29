# Changelog

## 1.0.0: first public release

### Charting engine (`@nova-charts/core`)
- Canvas engine with three layers, high-DPI rendering and per-pixel decimation: 100k+ bars pan and zoom at 60 fps.
- 18 chart styles: candles, hollow candles, bars, line, step, area, HLC area, baseline, columns, high-low, Heikin Ashi, Renko, Kagi, Line break, Range, Point & figure, and more.
- Normal, log, percent and indexed scales; time zones and DST; trading sessions with gap-free axes; extended-hours shading.
- Free crosshair (price follows the pointer) or magnet; multiple panes that can be resized, moved and maximized; collision-free axis labels.
- Events for crosshair, click, double-click, range, data and layout changes; screenshots; web component; React wrapper.

### Indicators (`@nova-charts/indicators`)
- 157 built-in indicators with fills (Ichimoku cloud, bands), levels, markers and per-bar colours.
- Formulas checked against their standard definitions (see `indicators.test.ts`).
- `computeIndicator()` runs any indicator without a chart; `registerIndicator()` adds your own.

### Papaya Script (`@nova-charts/papaya`)
- Scripting language for custom indicators, compatible with Pine Script® syntax: bar-by-bar series, `var`, history `[n]`, functions, tuples, loops, `switch`.
- About 150 built-ins (`ta.*`, `math.*`, `str.*`, `array.*`, `color.*`, `input.*`, `plot`, `plotshape`, `plotchar`, `bgcolor`, `fill`, `hline`); `ta.*` matches the indicator library bar for bar.
- Sandboxed: no `eval`, plus time, loop and recursion limits.

### Drawing tools (`@nova-charts/drawings`)
- 96 tools plus 10 smart analyses (trendlines, S/R, supply/demand, order blocks, FVG, BOS/CHoCH, sweeps, harmonics…).
- Clear anchor-dot icons, larger handles, and TradingView-style handles for long and short positions (target, stop, entry, width).

### Terminal (`@nova-charts/ui`)
- Top bar, symbol search, intervals, chart types, templates, layouts with grids up to 16 charts, undo/redo, command palette, keyboard shortcuts.
- Indicators dialog with favourites; legends with hide, settings, remove, pane move and maximize; double-click to clear indicators off the canvas.
- Papaya Script editor with highlighting, autocomplete, signature help, live errors and examples.
- Price alerts (sound and desktop notifications), free bar replay, live watchlist, chart settings.
- Standard Lucide icons for the UI, larger type and controls, an original brand mark, and an optional open-source attribution link.
- In-app dialogs (no browser prompts); layout sanitizer; inline-only images; validated deep links; production CSP.

### Documentation
- User guide, API reference, architecture, security, data adapters, drawings, automation, Papaya Script, and generated references (`pnpm docs:gen`).
