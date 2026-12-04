# Architecture

How Nova Charts is put together, for developers who extend or embed it. Decisions and their reasons are logged in [DECISIONS.md](project/DECISIONS.md).

## Packages and dependencies

```
                 ┌──────────────────────┐
                 │  @nova-charts/ui     │  React terminal: store, dialogs, toolbars, editor
                 └──────────┬───────────┘
        ┌──────────────┬────┴─────────┬──────────────┐
        ▼              ▼              ▼              ▼
  drawings        indicators ◄──── papaya          data
 (tools, smart)  (157 + manager)  (script engine)  (DataAdapter, mock)
        │              │              │              │
        └──────────────┴──────┬───────┴──────────────┘
                              ▼
                    @nova-charts/core   (zero dependencies)
```

Every arrow points to a package that knows nothing about the one above it. The core can be used alone; `drawings`, `indicators` and `papaya` work with any core chart, with or without the React UI.

## Core engine

- **Data:** `BarStore` keeps columns of `Float64Array`. Appends grow in place; updates replace the last bar. `RangeMinMax` answers "min/max over bars i..j" in O(√n) blocks for auto-scaling.
- **Scales:** the time scale works in bar indices (no gaps for nights or weekends) and maps time ↔ index, extrapolating into the future for drawings. Price scales work in an internal space (linear, log, percent, indexed), so zoom, pan and inversion are written once.
- **Rendering:** three stacked canvas layers. `main` holds grid, series and axes; `drawings` holds custom layer renderers (drawings, indicator fills and markers, alert lines); `overlay` holds the crosshair and labels. Moving the mouse repaints only the overlay. Painters write through `DrawContext`, never the canvas API, so a WebGL backend can replace Canvas 2D. Dense data is decimated per device-pixel column (M4), so paint cost depends on width, not bar count.
- **Interaction:** pointer, wheel, touch and keyboard go through one handler with hit regions (pane, axes, separators). A pluggable input handler (the drawing manager) gets first refusal.

## Indicators

A definition is data (inputs, plots, levels, fills) plus a pure `compute(bars, inputs)`. `IndicatorManager` turns instances into core series on the right pane, recomputes on data changes (throttled for live ticks), and draws fills, markers and per-bar colours in one layer renderer. Script indicators are definitions created from Papaya source.

## Papaya Script

Source → indent-aware lexer → recursive-descent parser → AST → a tree of JavaScript closures. The runtime executes the closure tree once per bar. Each variable slot keeps a per-bar history array (`x[n]` is an array read). `var` slots carry over between bars. Built-ins keep per-call-site state inside the current function instance, and each call site of a user function gets its own instance. There is no `eval` and no access to the page. Time, loop and recursion limits stop runaway scripts.

## Terminal (ui)

- **State:** one Zustand store per terminal. The *layout* (charts, grid, indicators, drawings) is the undoable, saved document; every change goes through `commit()`, which records history and schedules an autosave. *Preferences* (theme, chart appearance, scripts, alerts, watchlist, favourites) are per user. *UI state* (open dialogs, replay, hidden indicators) is transient.
- **Charts:** `ChartView` owns one core chart per layout slot. Hooks attach the drawing manager (`useChartDrawings`) and the indicator manager (`useChartIndicators`), and registries expose them by chart id.
- **Data:** each chart loads history and subscribes through the `DataAdapter`. The watchlist and the alert engine subscribe independently, so they work for symbols that aren't on screen.
- **Persistence:** `LayoutStorage` (localStorage by default; implement it for a server). Everything read back passes `sanitizeLayout()`.
- **Theming:** `packages/core/src/theme/tokens.json` feeds the canvas themes and the CSS variables behind every Tailwind colour, font and radius. A rebrand is a JSON edit plus `brand.ts`.

## Testing

- **Vitest unit tests** sit next to the code (`*.test.ts`): maths, indicators against known values, Papaya against the indicator library bar by bar, the sanitizer, alerts, data.
- **Playwright** (`e2e/`) drives the built demo through `window.__nova`: every user flow, plus performance gates (100k bars at 60 fps).
- `pnpm docs:gen` regenerates the reference pages from the registries.
