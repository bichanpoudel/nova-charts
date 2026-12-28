# Changelog

## 1.3.0: faster and cleaner

### Terminal (`@nova-charts/ui`)
- New look: neutral dark and light themes, a slimmer top bar, thin outline icons, flat compact menus, and blue as the default accent. Violet is still a colour theme, and a saved accent is kept.
- Quick search: groups, icons, recent commands first, better ranking, highlighted matches, and indicators can be added directly.
- Indicators dialog: short names (RSI, MACD), counts per category, where each one is drawn, a visible favourite star, and how many are already on the chart. Common abbreviations work.
- The chosen date range stays marked until you move the chart.
- Dialogs, panels and the script editor load on demand and are fetched in the background after the first chart: so they no longer weigh on the first download. A part that fails to download can be retried.
- Moving the crosshair, panning and live ticks render far fewer React components.
- Fixed: date ranges (1D, 5D and so on) could show the wrong span. Live bars were drawn as plain candles after switching to Heikin Ashi. Compare overlays kept the old interval's bars. A slow layout load or symbol search could replace a newer one. Edits made just before switching layouts could be lost.
- Fixed: a date range picked while a new symbol was loading could show the wrong span, and its button could stay marked after the view moved. Importing a layout could lose unsaved edits, and a slow layout load could overwrite an imported or "Save as" layout. A compare overlay that failed to reload kept old bars. Quick search said "Nothing matches" before symbol results arrived. A dialog that failed to download showed the error again on reopening.
- New store action `leaveRange(chartId)`.

### Engine (`@nova-charts/core`, `@nova-charts/indicators`)
- Live ticks update only the end of most indicators instead of recomputing all bars; hidden indicators are not computed. New: `Series.setTail`, `BarStore.setTail`, `from` on `dataChange`, and `incremental` on indicator definitions.
- Axis ticks no longer show from under the last-price label and its countdown.
- Fixed: the latest value of some indicators (Donchian, Keltner) could be read from beyond the data after a new bar.

### Toolchain
- React 19 is supported (18.2 still is). The demo now uses it, and its first download is larger: 253 KB gzip.
- Building needs Node 22.12 or newer (26 recommended) and pnpm 12. Vite 7, Vitest 5, TypeScript 6.0.

## 1.2.0: phones, readability and resilience

### Terminal (`@nova-charts/ui`)
- Phone layout: below 640 px the chart takes the full width. A bottom bar opens the drawing tools, indicators, alerts, side panels and settings; picking a tool closes the rail so you can draw straight away. The layout follows the terminal's own width, so narrow embeds get it too.
- Dialogs fit phones: categories and tabs scroll sideways instead of squeezing the content. Controls that appear on hover are always visible on touch screens.
- Colour themes (violet, black and white, blue, teal, green, amber, orange, rose), Chart Analyzer analyses as on/off switches, and a search for every drawing tool.
- One look for selected items and main buttons everywhere: the accent colour. Section labels are in sentence case.
- Readable colours: accent text, button labels and up/down values on panels reach 4.5:1 contrast in every colour theme, light and dark (tested). Legends stay readable on top of candles.
- A second moving average (or any simple overlay whose colour is already on the chart) gets its own colour.
- A crash in one chart or panel no longer blanks the terminal; that part shows a message and can be reloaded. A symbol that fails to load has a "Try again" button.
- Fixed: tool search said "No tools match" before you typed anything. A layout that could not be saved (storage full) stayed on "saving" and said nothing. Chart settings had no button on small screens. The drawing toolbar could run off the right edge. From the keyboard, interval groups could not be opened and the indicator list did not scroll.
- `store.save()` now resolves to `true` or `false`. New store fields `compact` and `overlay`, and action `closePanel()`.

### Engine (`@nova-charts/core`)
- `BRAND.version` matches the package version again (it still said 1.0.0).
- Light theme: darker success, danger and warning colours, so they are readable as text.

## 1.1.0: library-first release

### Repository
- The README and docs lead with the library; the terminal is presented as an optional reference UI. Per-package READMEs, npm metadata (keywords, repository, homepage), a rewritten `llms.txt`, and documented terminal styling (Tailwind preset and `theme.css`).
- Internal notes moved to `docs/project/`; the internal `audit/` screenshots and crawler script were removed (tests now write screenshots to `test-results/visual/`).
- README code samples are covered by `docs-examples.test.ts`.


### Terminal (`@nova-charts/ui`)
- Right sidebar with an icon rail (watchlist, alerts, object tree, news and events), opened from the far right of the top bar.
- News and events: lettered markers along the bottom of the chart with hover cards, and a filterable panel. New `TimeEvent` kinds (`rights`, `bonus`, `meeting`) with `source` and `url`.
- Volume legend row with hide/show; hidden indicators keep a dimmed name and a crossed eye.
- Indicator settings with Inputs and Style tabs: per-plot visibility, colour palette and thickness (`widths`, `plotHidden`).
- Long/short position replays the bars: waiting, open, or closed at target or stop, with the trade path shaded; Reverse button.
- Drawing toolbar: grouped fly-outs that fit without scrolling, hover-only fly-out arrows, zoom out, hide/show tab; emoji and symbol stickers.
- Handles show resize cursors; drawings show a pointer; text tools edit in place for one- and two-click tools.
- Market status as a dot with a card (status, countdown, today's session bar); quieter logo and watermark; larger OHLC text.
- No visible scrollbars inside the terminal, its menus and dialogs.
- Top bar: the interval button shows the current interval; its menu has foldable unit groups and favourites. Indicators has a ⌄ menu with indicator templates (save a set, apply it anywhere) and chart templates. The layout name opens its menu; renaming uses a dialog.
- Symbol search: larger field with clear button, neutral category chips, symbol badges, keyboard hints.
- The right sidebar hides with a » button and comes back from a small tab on the chart's right edge, like the drawing toolbar. The drawing toolbar fits short screens (the object tree lives in the right sidebar) and scrolls rather than cutting off buttons.
- Toolbar Hide and Remove menus now act on indicators too; placeholder items ("with indicators", "with trading", "needs assistant") are gone.
- Fixed: the Papaya editor's text cursor was invisible on the light theme; text selection is easier to see. Chart settings: Volume and News and events have their own rows. Dialog open and fade animations had no duration (undefined `--nv-motion-base`).
- Brush and highlighter stay armed for several strokes (Esc ends them); a selected stroke shows two end handles that stretch it, instead of a handle on every point.
- Redrawn icons for long/short position, the forecasting and volume tools, arcs and curves, and the dot cursor. Icons may now have a solid layer (anchor dots, candle bodies) and a soft tint (zones): `outline|fill|tint`.
- Right rail shown by default, with two new panels: Data window (values under the cursor) and Papaya Script (your scripts and examples).
- Development: every `.tsx` module exports only components, so edits hot-reload in place (no more "Could not Fast Refresh" warnings); a test keeps it that way.

### Engine (`@nova-charts/core`)
- Mouse-wheel zoom is about 10% per notch (was about 16%) and one event never jumps more than about 12%.

### Data (`@nova-charts/data`)
- `MockAdapter.getEvents()` returns deterministic, clearly labelled simulated events.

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
