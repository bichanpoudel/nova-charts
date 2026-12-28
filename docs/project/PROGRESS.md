# Progress

## Iteration 2

| Step | Status | Evidence |
| --- | --- | --- |
| 0. Audit | done | [AUDIT.md](AUDIT.md) |
| P0/P1 defects A1–A5 | fixed, each with a regression test | `AUDIT.md` defect table |
| 2. Zoom and scroll | done except remembered right offset (needs settings, §5) | `e2e/zoom.spec.ts`, `scales.test.ts`, `decimation.test.ts` |
| 3–4. Top bar, header, bottom bar | done (indicator legend rows wait for §6) | `e2e/terminal.spec.ts` (12 flows), `audit/visual-*.png` |
| Engine additions for 3–4 | tick intervals, 6 transform chart types + 4 painters, bar shading, price-to-bar lock, `priceScaleChange` event | `transforms.test.ts`, `market-status.test.ts` |
| 7. Drawing framework, 96 drawing tools + 10 smart analyses, left toolbar, floating toolbar, settings, object tree | done (indicator-dependent bits wait for §6; describe-to-draw waits for §11.7) | `drawings.test.ts`, `e2e/drawings.spec.ts` |
| Docs for users and AI agents | done | `docs/` (getting started, data adapters, drawings, automation), `AGENTS.md`, `llms.txt`; examples checked by `packages/ui/src/docs-examples.test.ts` |
| 6. Indicators: library, dialog, legends, settings | done: 157 indicators in `@nova-charts/indicators`, `IndicatorManager`, dialog (Ctrl+I), pane legends, settings, undo, saved in layouts | `indicators.test.ts`, `e2e/indicators.spec.ts`, `audit/visual-indicators.png` |
| Papaya Script (compatible with Pine Script® syntax) | done: `@nova-charts/papaya` (lexer, parser, closure compiler, bar-by-bar series runtime, ~150 built-ins), docked editor (highlighting, autocomplete, signature help, live errors, examples, reference), scripts stored per user and inside layouts | `papaya.test.ts` (ta.* matches the indicator library bar for bar), `e2e/papaya.spec.ts`, `audit/visual-papaya*.png` |
| Product polish (round 1) | done: larger type and controls everywhere, wider left toolbar, clearer category icons; free crosshair (price follows the pointer); double-click the chart hides/shows indicators; chart settings dialog (candle colours, background, grid, text size, volume, price line, countdown, crosshair); in-app dialogs replace browser prompt/confirm; indicator favourites; fills (Ichimoku cloud, bands) and script visuals (plotshape, plotchar, bgcolor, fill, per-bar colours); value-label collision avoidance | `e2e/indicators.spec.ts`, `e2e/drawings.spec.ts`, `audit/ui-*.png` |
| Alerts | done: price alerts (crosses / up / down / above / below, once or repeating), engine independent of open charts, in-app + sound + optional desktop notification, alert lines on the chart, create from top bar, Alt+A or right-click | `alerts.test.ts`, `e2e/alerts-replay.spec.ts` |
| Bar replay | done: pick a start bar, play / pause (Space), step (Shift+→), 1–20 bars/s, indicators recompute, exit back to live | `e2e/alerts-replay.spec.ts`, `audit/visual-replay.png` |
| Security hardening | done: layout sanitizer for imports, storage and deep links; inline-only images; script time/recursion limits; production CSP; docs/SECURITY.md | `sanitize.test.ts`, `papaya.test.ts` |
| Iteration: canvas, panels, docs | done: double-click clears indicators off the canvas (pill to restore); left toolbar fits the screen; brand mark + favicon; indicator pane move/maximize; collapsible legend; watchlist with live quotes; consistent mock prices across intervals; full documentation (user guide, API, architecture, generated references via `pnpm docs:gen`) | `e2e/panels.spec.ts`, `e2e/indicators.spec.ts`, `docs/` |
| 1.0.0 release polish | done: Lucide UI icons; redrawn tool icons with anchor dots; larger type (15px UI, 13px chart) and native font stack; position tool handles; open-source attribution link; maths audit (DPO, Klinger, TRIX, BOP fixed and tested); fixes: legend positions follow layout, maximized pane hides the header, toolbar clear of handles; CHANGELOG, CONTRIBUTING | `indicators.test.ts`, all e2e |
| Trading-terminal feel: cursors, position tool, left toolbar | done: handles name their cursor (position target/stop ↕, width ↔, entry move), pointer over drawing bodies, SVG dot and eraser cursors; long/short position replays the bars (waiting / open / closed at target or stop, shaded trade path, Closed or Open P&L), square handles that cannot cross the entry, Entry/Target/Stop names in settings, Reverse button in the floating toolbar; left toolbar fly-out arrows appear on hover, grouped with dividers | `drawings.test.ts` "long / short position", `e2e/drawings.spec.ts` "position tool…" |
| Toolbar fly-outs and text editing | done: fly-outs grouped like trading terminals (Lines / Channels / Pitchforks, Fibonacci / Gann, Forecasting / Volume-based / Measurers, Brushes / Arrows / Shapes, Text and notes / Content), separators, 24 px icons, current tool highlighted, search only on long lists; cursor menu with Eraser apart; emoji picker with group tabs and Emojis / Symbols tabs (symbols take the drawing colour); text editor fixed for two-click tools and redone in place | `e2e/drawings.spec.ts` (2 new) |
| Chart chrome, legends, indicator settings, tool sweep | done: brand mark only in the top bar; watermark is a single-colour mark that shows its name on hover; market status is a dot with a tooltip; larger symbol and OHLCV text; hidden indicators keep a dimmed name and a crossed eye; quiet "indicators hidden" hint; indicator settings with Inputs / Style tabs, per-plot visibility, colour palette and thickness (`widths`, `plotHidden` on instances); text drawings readable and offset from their handle; every one of the 95 tools drawn by script, all create and return to the cursor | `sanitize.test.ts`, `e2e/indicators.spec.ts` (1 new), `e2e/drawings.spec.ts` |
| Right sidebar, events, final polish | done: right sidebar (rail + watchlist / alerts / object tree / news and events), news and events markers with cards, volume legend row, drawing-toolbar hide tab, zoom out, slower wheel zoom, market status card with session bar, bottom bar regrouped, fly-outs without scrollbars, production build checked | `data.test.ts`, `e2e/panels.spec.ts`, `e2e/zoom.spec.ts` |
| Library-first release prep | done: README and docs index lead with the engine; per-package READMEs and npm metadata; llms.txt rewritten; terminal styling documented; internal notes in docs/project/, audit/ removed; top bar (interval button, Indicators ⌄ templates, layout name menu, rename dialog) and symbol search redesigned | `docs-examples.test.ts` (README), `e2e/terminal.spec.ts`, `e2e/indicators.spec.ts` |
| Sidebar panels, clean dev logs | done: rail visible by default; Data window and Papaya Script panels; no Fast Refresh warnings (component-only `.tsx` modules) and no browser console errors or warnings across a scripted tour of the UI | `scripts/checks/fast-refresh.test.ts`, `e2e/panels.spec.ts` |
| Brushes and icons | done: sticky brushes, two-handle stroke editing, layered tool icons (outline / fill / tint) with redrawn position, forecasting, volume, arc and curve icons; consistent 1.5 px icon weight across both rails | `drawings.test.ts`, `e2e/drawings.spec.ts` |
| Final UI pass | done: scripted tour of 86 screens in both themes reviewed; toolbar sizing that fits 768 px screens; right sidebar hide/show tabs; placeholder menu items replaced; Papaya editor caret and selection; design-token guard test | `scripts/checks/fast-refresh.test.ts`, `e2e/papaya.spec.ts`, `e2e/indicators.spec.ts` |
| 1.2.0 release | done: phone layout, readable accents in every colour theme, consistent selection style, crash isolation, failed-save and failed-load handling, distinct overlay colours, keyboard and tool search fixes | `e2e/phone.spec.ts`, `contrast.test.ts`, `store.test.ts`, [AUDIT.md](AUDIT.md) |
| 1.3.0 release: speed and new look | done: neutral look with thin icons and blue accent, grouped quick search, indicators dialog with short names, tail updates for live indicators, on-demand dialogs and panels, fewer React renders, date range fix | `tail.test.ts`, `axis-labels.test.ts`, `e2e/polish.spec.ts`, `e2e/loading.spec.ts`, [AUDIT.md](AUDIT.md) |
| Next | indicator-based alerts, server-side alerts, order entry hooks, indicator-on-indicator | |
| 5, 8–13 | pending | |

Test counts: 189 unit, 85 browser; lint clean; all dependencies permissive; core 36.2 KB gzip, demo initial JS 253 KB gzip (budget 260, see D-log: React 19).


## Phase 1 — core: done

Acceptance check, *pan/zoom 100k bars at 60 fps*: **passed.** `e2e/perf.spec.ts`, Chrome, 1440×900 viewport, synchronous render cost per frame:

| Bars loaded | View | Interaction | Achieved fps* | Render p95 | Render max | JS heap |
| --- | --- | --- | --- | --- | --- | --- |
| 100,000 | default zoom (~170 bars) | pan / zoom / crosshair | 165 | 0.4 ms | 1.0 ms | 10 MB |
| 100,000 | all bars visible | pan | 165 | 2.2 ms | 6.6 ms | |
| 200,000 | default zoom | pan / zoom / crosshair | 165 | 0.4 ms | 1.1 ms | 14 MB |
| 200,000 | all bars visible | pan | 164 | 3.5 ms | 10.8 ms | |

\* The display refreshes at 165 Hz, so 165 fps means no dropped frames. The test gates on p95 < 8 ms, fps > 55 and heap < 100 MB.

Delivered:

- pnpm monorepo: `packages/core`, `packages/data`, `packages/ui`, `apps/demo`, plus strict TypeScript, Vitest and Playwright.
- Engine (`@nova-charts/core`, 26.5 KB gzip, zero dependencies):
  - layered high-DPI Canvas 2D renderer behind a backend interface, with device-pixel batching;
  - index-based time scale: pan, zoom around a cursor or anchor, kinetic scroll, right offset, fit content, scroll to time or realtime, visible range get/set, gap-free sessions, session-break lines, time-zone and DST-correct labels;
  - price scale: auto-fit with margins, drag to scale, double-click to reset, wheel on the axis, log, percent, indexed-to-100, inverted, left and right scales, overlay scales (volume);
  - last-price line and label, bar-close countdown, previous-close line (option);
  - crosshair in magnet and free modes with axis labels, an OHLC legend, programmatic positioning for sync, and a `crosshairMove` event;
  - panes: multiple panes with resizable separators (indicator panes in Phase 3 build on this);
  - chart types: candles, hollow candles, OHLC bars, high-low, line, line with markers, step line, area, baseline, columns, volume;
  - interaction: mouse drag, wheel and trackpad, touch pan and pinch, keyboard (arrow keys, +/−, Home, End);
  - hit-region testing for panes, axes and separators; PNG export at any pixel ratio;
  - `createChart()` API, `<nova-chart>` web component, and a React wrapper (`@nova-charts/ui`);
  - dark and light themes plus `createTheme()`, all from `tokens.json`.
- Data (`@nova-charts/data`): the `DataAdapter` interface and a deterministic, session-aware mock adapter with live ticks.
- Demo: a control bar for every engine feature, a performance readout and benchmark buttons.
- Tests: 48 unit tests (scales, ticks, time zones and DST, tick weights, formatting, storage, range queries, the generator and the adapter) and 8 Playwright tests (rendering, all chart types, mouse and keyboard interaction, live updates, export DPI, two performance gates).
- `LICENSES.md` (generated, all permissive) and a bundle-size budget script.

Known gaps carried forward:

- Hit-testing covers regions only; object-level hit-testing (series, drawings) comes with Phase 2.
- Indicator values and per-series price lines on overlays are not drawn yet (Phase 3).
- Footprint, volume profile and Heikin Ashi / Renko / Kagi / Line Break / P&F / Range chart types are Phases 6–7.
- Accessibility: the chart has an ARIA label, keyboard navigation and visible focus. A screen-reader data table or live summary of bars is planned for Phase 8.

## Next: Phase 2 — drawing framework plus the first 25 tools

Planned: a drawings layer between `main` and `overlay`; anchors in time and price space; a tool plugin interface; creation state machine (click-click, click-drag); magnet snapping; selection, handles, multi-select; command-based undo/redo; versioned JSON serialisation; object-level hit-testing.
