# Audit

Status: **done** · **partial** · **broken** · **missing**. Severity: **P0** blocks use · **P1** important · **P2** polish.
The original evidence (screenshots, command logs, click log) was kept out of the published repository. Browser tests now save their screenshots to `test-results/visual/`.

## Step 0 baseline (iteration 2 start, commit 48dfafc)

| Check | Result |
| --- | --- |
| `pnpm install` | ok |
| `pnpm build` | ok (core 26.5 KB gzip) |
| lint | **missing**: no linter configured (P1, fixed in iteration 2, see below) |
| `pnpm -r typecheck` | ok, 0 errors |
| `pnpm test` | 48/48 passed |
| `pnpm e2e` | 8/8 passed (including 100k/200k perf gates) |
| UI click-through | every button and select option operated, 0 console errors (`audit/ui-click-log.txt`) |

## Defects found by the audit

| ID | Defect | Severity | File | Status |
| --- | --- | --- | --- | --- |
| A1 | Wheel zoom anchors at the cursor; the spec requires the live edge by default | P1 | `packages/core/src/chart/interaction.ts` | **fixed**: live-edge anchor default, `zoom.anchor` option, Ctrl/Cmd+wheel = cursor; tests `scales.test.ts` (3), `e2e/zoom.spec.ts` (4) |
| A2 | Mock generator: `Date.UTC` maps years 0–99 to 1900s, so long monthly/daily histories wrap and produce unsorted times (`?bars=200000&interval=1M` shows 2012–2018 instead of ending in 2026) | P1 | `packages/data/src/random-walk.ts` | **fixed**: `utcMonthStart` helper; test `data.test.ts` "long monthly histories…" |
| A3 | `BarStore.setColumns` adopts unsorted or duplicate times without validation | P1 | `packages/core/src/model/bar-store.ts` | **fixed**: unsorted columns are repaired; test `model.test.ts` "repairs unsorted…" |
| A4 | No linter (spec quality gate) | P1 | repo root | **fixed**: ESLint 10 + typescript-eslint + react-hooks, `pnpm lint` passes with 0 warnings |
| A5 | Columns series ignore inverted scale (always grow from the bottom) | P2 | `packages/core/src/series/painters.ts` | **fixed**: columns grow from the top when inverted; test `painters.test.ts` (2) |
| A6 | Demo toolbar wraps to 2 rows on desktop and 4 rows on mobile (`audit/09-mobile.png`) | P1 | `apps/demo/src/App.tsx` | **fixed**: one-row top bar with tiered overflow menu; e2e "mobile width collapses…", `audit/visual-*-mobile.png` |
| A7 | `/`, Ctrl+K and right-click do nothing (`audit/06..08`) | P1 | demo | **fixed**: symbol search, command palette, context menus (e2e `terminal.spec.ts`) |
| A8 | Perf HUD "frame ms" is an EMA that includes data-load frames, so it reads high | P2 | `apps/demo/src/App.tsx` | **obsolete**: HUD removed with the old demo; `pnpm bench` (§9) replaces it |
| A9 | Clicking a favourite star inside a menu selected the item instead | P1 | `topbar/IntervalMenu.tsx`, `ChartTypeMenu.tsx` | **fixed** (found by e2e) |
| A10 | Typing a symbol and pressing Enter before the debounce acted on stale results | P1 | `topbar/SymbolSearch.tsx` | **fixed** (found by e2e) |
| A11 | Fast typing in the interval box dropped digits (render race) | P1 | `topbar/IntervalMenu.tsx` | **fixed**: box text lives in the store (e2e) |
| A12 | Price-axis tick labels drew underneath the last-price label | P2 | `core/src/chart/chart.ts` | **fixed** |
| A14 | Store selector returned a fresh `[]` each render → infinite re-render (React #185) | P0 | `drawings/LeftToolbar.tsx` | **fixed** (found by the browser check) |
| A15 | Text-capable tools opened the text editor on creation, stealing focus from shortcuts | P1 | `drawings/src/tools/*` | **fixed** (`editOnCreate` only for textual tools) |
| A16 | `?symbol=` deep link skipped restoring the last layout, so reload lost drawings | P1 | `ui/src/Terminal.tsx` | **fixed** (restore, then apply deep link) |
| A17 | Delete/copy/paste ignored after clicking the floating toolbar (focus left the chart) | P1 | `ui/src/Terminal.tsx` | **fixed** (terminal-wide drawing keys) |
| A18 | Long/short position kept showing "Open P&L" from the latest close after price had already hit its target or stop, and ignored whether the entry ever filled | P1 | `drawings/src/tools/forecast.ts` | **fixed**: `simulatePosition` replays the bars inside the position (fill, then first of target/stop; both in one bar = stop); tests `drawings.test.ts` "long / short position" (6), e2e "position tool…" |
| A19 | Every drawing handle showed the same `grab` cursor and bodies the four-way `move` arrow, so it was unclear which way a handle moves | P2 | `drawings/src/manager.ts` | **fixed**: `ToolHandle.cursor` (position target/stop ↕, width ↔); bodies show a pointer; dot and eraser modes have SVG cursors; e2e "position tool…" |
| A20 | Two-click text tools (callout, price note, post idea) lost their text editor at once: they finish on pointer down, the browser then moved focus to the chart, the editor blurred and closed, and typing went to symbol search | P1 | `ui/src/drawings/useChartDrawings.tsx` | **fixed**: the editor focuses after the click completes; e2e "two-click text tools keep the editor focused…" |
| A21 | The text editor was a fixed 224 px box that wrapped a few words onto two lines and covered the drawing | P2 | `ui/src/drawings/useChartDrawings.tsx` | **fixed**: in-place editor in the drawing's font that grows with the text, with a key hint; same e2e |
| A22 | Text drawings started exactly at their anchor, so the selection handle covered the first letter, and default text was small accent-blue, hard to read on a dark chart | P2 | `drawings/src/tools/shapes.ts` | **fixed**: text sits 9 px right of the anchor, theme text colour by default (colour swatch sets it), 16 px; in-place editor positioned from `textBounds()`; e2e text test |
| A23 | e2e "every built-in example compiles" clicked the Open menu while it was still closing and waited forever (flaky in full runs) | P2 | `e2e/papaya.spec.ts` | **fixed**: retries until the menu is open; two consecutive clean full runs |
| A24 | Fly-outs were capped at 70% of the window by the shared menu style (popovers have no dropdown height variable), so long tool groups were cut and scrolled | P2 | `ui/src/theme.css` | **fixed**: menus use the popover's available height; tool rows 36 px; e2e fly-out test |
| A25 | `getEvents` was in the adapter contract but nothing called it; the demo adapter did not forward it | P2 | `ui/src/chart/events.tsx`, `apps/demo` | **fixed**: markers + panel; e2e "right sidebar…" |
| A26 | Narrow-screen "More" menu listed Indicators as "coming soon" (disabled) | P2 | `ui/src/TopBar.tsx` | **fixed**: opens the indicators dialog |
| A27 | `pnpm -s typecheck` / `pnpm -s lint` print nothing even on failure (silent mode hides child output), so a quiet run is not proof of a pass | P2 | process | **noted**: checks are run without `-s` and judged by exit code |
| A28 | Renaming a layout turned the top-bar name into a cramped inline text box | P2 | `ui/src/topbar/LayoutMenus.tsx` | **fixed**: the name opens the layout menu; *Rename…* opens a labelled dialog; e2e "save, rename, reload…" |
| A29 | Docs never said how to style the terminal (Tailwind preset + `theme.css`), so it rendered unstyled in other apps; the data package claimed CSV and exchange adapters that do not exist | P1 | `docs/GETTING-STARTED.md`, `packages/data/package.json` | **fixed**: styling section; accurate description |
| A30 | The README's first Papaya sample used the variable name as the input key; keys come from input titles | P2 | `README.md` | **fixed** before release, found by the new README test in `docs-examples.test.ts` |
| A31 | Vite printed "Could not Fast Refresh" for 15 modules that exported components and plain values together, so every edit reloaded the page | P2 | `packages/ui/src` | **fixed**: plain values moved to `.ts` modules (`utils`, `topbar/intervals`, `alerts-logic`, `app-dialog-api`…); all 66 `.tsx` modules hot-update cleanly; guard test `scripts/checks/fast-refresh.test.ts` |
| A32 | New Papaya sidebar panel crashed with React error #185 (endless re-render) on charts without indicators: its store selector returned a fresh `[]` | P0 | `ui/src/sidebar/panels.tsx` | **fixed** before release (found by the e2e run against the production build); guard test for `?? []` / `?? {}` in selectors; e2e "sidebar Papaya Script and Data window panels" |
| A33 | A selected brush stroke drew a handle on every one of its points, and the brush switched off after each stroke | P1 | `drawings/src/manager.ts`, `tools/shapes.ts` | **fixed**: freehand drawings have two end handles that stretch the stroke (`stretchStroke`); `sticky` tools stay armed; tests `drawings.test.ts` "freehand strokes", e2e "brush stays armed…" |
| A34 | First version of `stretchStroke` moved the fixed end of a flat stroke | P2 | `drawings/src/manager.ts` | **fixed** before release (found by its unit test) |
| A35 | Chart settings showed two switches in one Volume row (news and events had no row of its own) | P2 | `ui/src/ChartSettings.tsx` | **fixed**: separate labelled row; found by the screen tour |
| A36 | Papaya editor caret used an undefined `--nv-fg` and fell back to white: invisible on the light theme | P1 | `ui/src/indicators/PapayaEditor.tsx` | **fixed**: `--nv-text`; stronger selection; e2e "the script editor edits like a text box…" |
| A37 | `theme.css` used `--nv-motion-base`, never published, so dialog and overlay animations had no duration | P2 | `ui/src/tokens-css.ts` | **fixed**; guard test: every `var(--nv-*)` used must be published |
| A38 | Toolbar Lock / Hide / Remove / Magnet / Smart menus listed disabled placeholders | P2 | `ui/src/drawings/LeftToolbar.tsx` | **fixed**: Hide and Remove work on indicators; placeholders removed; e2e "toolbar Hide and Remove menus act on indicators too" |
| A13 | Tailwind v4 pulled in `lightningcss` (MPL-2.0), violating the licence rule | P1 | demo build | **fixed**: Tailwind v3.4 (MIT tree); `pnpm licenses` passes |

## Feature inventory

### Original spec (iteration 1)

| Area | Feature | Status | Sev | Where |
| --- | --- | --- | --- | --- |
| Engine | Monorepo, strict TS, Vitest, Playwright | done | | root |
| Engine | Layered high-DPI Canvas 2D renderer behind interface | done | | `core/src/render` |
| Engine | WebGL backend | missing | P2 | §9 |
| Engine | Time scale pan/zoom/touch/fit/jump/session gaps/TZ+DST | done | | `core/src/scales/time-scale.ts` |
| Engine | Price scale auto/drag/reset/log/%/indexed/inverted/left/right/margins | done | | `core/src/scales/price-scale.ts` |
| Engine | Last-price, prev-close lines, countdown | done | | `core/src/chart/chart.ts` |
| Engine | Crosshair free/magnet, labels, legend, programmatic sync API | done | | `chart.ts` |
| Engine | Crosshair sync across charts (UI wiring) | missing | P1 | §6 multi-chart |
| Engine | Panes: multiple, resizable | done | | `chart/pane.ts` |
| Engine | Panes: reorder, collapse, maximise, remove (UI) | partial (API only) | P1 | §4 |
| Engine | Chart types candles, hollow, bars, HL, line, markers, step, area, baseline, columns, volume | done | | `series/painters.ts` |
| Engine | HLC area, volume candles, Heikin Ashi, Renko, Kagi, Line break, P&F, Range, footprint, session VP, TPO | missing | P1 | §3.5, §10 |
| Engine | Compare symbols, markers, price lines, time-axis events | partial (alignment only) | P1 | `series/series.ts` |
| Engine | Tick-to-bar aggregation, live updates | partial (bar updates only) | P1 | §10 |
| Engine | Object-level hit-testing | missing | P1 | drawings |
| Engine | PNG export with DPI | done | | `chart.ts` |
| Engine | 60 fps at 200k bars, <100 MB | done | | `e2e/perf.spec.ts` |
| Engine | Indicator / replay calc in workers | missing | P1 | §9 |
| API | createChart, React wrapper, web component | done | | |
| Drawings | Framework + all tools | missing | P1 | §7 |
| Indicators | API, worker, 120→150 built-ins, dialog, legend, settings | missing | P1 | §6 |
| Indicators | Plugin API + examples, Monaco editor | missing | P1 | §11 |
| UI | Top bar, left bar, bottom bar, right panel, command palette | partial (demo toolbar) | P1 | §3–8 |
| UI | Settings dialog, context menus, shortcut editor | missing | P1 | §5, §12 |
| UI | Design tokens single JSON, dark/light | done | | `theme/tokens.json` |
| UI | Custom theme builder | partial (`createTheme` API) | P2 | §5 |
| Workflows | Multi-chart layouts, saved layouts, replay, paper trading, alerts | missing | P1 | §6, §11 |
| Data | DataAdapter interface | done | | `data/src/types.ts` |
| Data | Mock adapter | done (A2 defect) | | `data/src/mock-adapter.ts` |
| Data | CSV adapter, Binance adapter | missing | P1 | §10 |
| Quality | Storybook/gallery, docs site, Lighthouse | missing | P2 | §13 |

### Iteration 2 spec

| § | Feature | Status | Sev | Evidence |
| --- | --- | --- | --- | --- |
| 2 | Wheel zoom anchored to live edge; anchor setting; Ctrl+wheel cursor | **done** (A1) | | `e2e/zoom.spec.ts` |
| 2 | Pinch around centre; axis drag scaling; axis double-click reset | **done** | | `e2e/core.spec.ts` |
| 2 | Go-to-live button, Alt+R, End | **done** | | `e2e/zoom.spec.ts` |
| 2 | Adjustable, remembered right offset | partial: persisted pref (`prefs.rightOffset`) applied to charts; UI control arrives with settings §5 | P1 | `ChartView.tsx` |
| 2 | Pan drag/shift-wheel/arrows; inertia touch only | **done** | | e2e "no inertia" |
| 2 | No jitter at any zoom level | **done**: index-aligned decimation buckets | | `decimation.test.ts` |
| 3 | Slim top bar, tooltips with shortcuts, overflow menu | **done** | | `audit/visual-*.png`, e2e mobile |
| 3 | Brand slot (configurable / empty) | **done** (`<Terminal brand>`) | | `Terminal.tsx` |
| 3 | Symbol search dialog: instant debounced results, arrows/Enter, highlights, recents, type tabs, exchange filter, rows with type/exchange/country badge, `/`, type-a-letter | **done** | | e2e "symbol search" |
| 3 | Compare / add symbol (+) | **done**: overlay series, auto percent mode, removable chips | | e2e "compare…" |
| 3 | Interval dropdown grouped (ticks…months), stars → favourites strip, custom interval, type-a-number box | **done** | | e2e "interval dropdown…" |
| 3 | Chart type dropdown with own icons (21 types) | **done**; footprint, session VP and TPO show an explanation until order-flow data exists (§10) | P1 for the 3 | e2e "chart type…" |
| 3 | Indicators button | present, disabled until §6 | P1 | |
| 3 | Templates dropdown | **done** for chart templates; indicator templates need §6 | P1 | `TopBar.tsx` |
| 3 | Alert, Replay buttons | present, disabled until §11 | P1 | |
| 3 | Undo / Redo | **done** (layout history, 100 steps) | | e2e "undo and redo", `store.test.ts` |
| 3 | Layout selector 1/2/3/4/6/8/16 + custom grid | **done** | | e2e "layout grid…", `store.test.ts` |
| 3 | Layout name in place + Saved/Saving/Unsaved; Save (Ctrl+S), Save as, Rename, Copy, New, Open (search, thumbnails, last modified, favourites), Recent, Import/Export JSON, Autosave, Delete | **done**; Save as / Delete use native prompt/confirm (P2: styled dialogs) | P2 | e2e "save, rename, reload…" |
| 3 | Quick search / command palette (Ctrl+K): commands, intervals, chart types, ranges, grids, symbols, layouts | **done** | | e2e "command palette" |
| 3 | Settings gear | present, disabled until §5 | P1 | |
| 3 | Fullscreen (Shift+F, Alt+F) | **done** | | e2e "snapshot, fullscreen…" |
| 3 | Snapshot menu: download, copy image, copy JSON, open in new tab, include-drawings option | **done** (drawings option takes effect with §7) | | e2e (download) |
| 3 | Notifications bell, theme toggle, help/shortcuts (`?`) | **done** | | `audit/visual-*.png` |
| 4 | Header: symbol · description · interval · exchange + market status pill (open/pre/post/closed/holiday/24/7) with schedule, exchange time, zone, countdown | **done** | | `market-status.test.ts`, e2e |
| 4 | OHLC, change, change %, volume line following the crosshair; click toggles compact | **done** | | `ChartHeader.tsx` |
| 4 | Indicator legend rows | missing (needs §6) | P1 | |
| 4 | Bottom bar: 1D…All ranges (pick interval + span), go-to-date, live clock + zone menu (exchange/UTC/local/named), RTH/ETH with shaded extended hours, Auto/Log/%/Lock | **done** | | e2e "range buttons…", "go to date…" |
| 4 | Right-click menus: chart, price axis, time axis | **done**; drawing/indicator menus with §6–7 | | e2e "context menu" |
| 5 | Chart settings dialog (8 tabs) | missing | P1 |
| 6 | Indicators dialog + 150 indicators + settings | missing | P1 |
| 7 | Drawing framework: time/price anchors, click-click + click-drag + freehand + multi-point creation, rubber band, weak/strong magnet, Shift 45° constraint, Alt bypass, selection, Shift multi-select, Ctrl box-select, handles, move, copy/paste/clone (across charts), z-order, group/ungroup, lock, hide, delete, undo/redo (global), versioned JSON, per-interval visibility, templates, defaults for new drawings, sync across charts by symbol | **done** | | `drawings.test.ts`, `e2e/drawings.spec.ts` (7 flows) |
| 7 | Cursors (cross, dot, arrow, laser pointer, eraser) | **done** | | registry test |
| 7 | Trend lines (9), channels (4), pitchforks (4) | **done** | | every tool hit-tested in `drawings.test.ts` |
| 7 | Fibonacci (11) and Gann (4) with editable levels | **done** | | e2e settings-dialog levels |
| 7 | Chart patterns (6), Elliott waves (5), cycles (3) | **done** | | |
| 7 | Forecasting (long/short with R:R, quantity, fees, open P&L; forecast; bar pattern; ghost feed; projection; sector) and volume (anchored VWAP, fixed-range and anchored volume profile with POC/value area) | **done** | | VWAP + profile unit tests |
| 7 | Measurers: price, date, date-and-price (bars, time, %, ticks, volume) | **done** | | |
| 7 | Brushes and shapes (16) | **done** | | |
| 7 | Annotation (13) incl. image and post idea (image via file picker → data URL) | **done** | | e2e inline text |
| 7 | Icons and stickers: searchable emoji picker with recents | **done** (Unicode emoji via system font; no bundled assets, see D38) | | |
| 7 | Smart tools: auto trendlines, S/R zones, supply/demand, order blocks, FVG, BOS/CHoCH, equal highs/lows, liquidity sweeps, session boxes, harmonic auto-detect; risk-reward and position-size calculators; Shift-drag quick measure | **done** | | `drawings.test.ts` fixtures, e2e smart FVG |
| 7 | "Describe to draw" | present, disabled until the assistant provider (§11.7) | P1 | `DrawingAssistant` interface in `smart.ts` |
| 7 | Left toolbar: category buttons showing last tool, fly-outs with search/groups/stars/shortcuts, floating favourites bar | **done** | | `audit` screenshots, e2e |
| 7 | Actions: measure, zoom box, magnet off/weak/strong, stay in drawing mode, lock/hide/remove fly-outs with counts + confirm + undo, object tree | **done**; indicator/position variants disabled until §6/§11 | P1 for those | e2e "object tree, hide…" |
| 7 | Snap to indicator values | missing (needs §6) | P1 | |
| 7 | Floating selection toolbar (colour, width, style, text, templates, lock, settings, delete, more) and settings dialog (Style, Text, Levels, Inputs, Coordinates, Visibility) | **done** | | e2e |
| 7 | Object tree: search, visibility, lock, rename, z-order, group, folders (groups) | **done** | | e2e |
| 7 | Tool shortcuts (Alt+T/H/J/V/C/F, Alt+Shift+R) shown in menus; user overrides stored in `prefs.toolShortcuts` | **done**; editor UI arrives with the shortcut editor (§12) | P2 | e2e |
| 8 | Widget dock, widget API, 19 widgets, MarketDataProvider + mock | missing | P1 |
| 9 | SoA store | done (Float64Array) | |
| 9 | Data worker, transferable buffers | missing | P1 |
| 9 | Min/max decimation cached per zoom level | **done** (`model/decimation.ts`); 1M bars measured in §9 bench | P1 |
| 9 | Hybrid WebGL2 renderer, OffscreenCanvas | missing | P2 |
| 9 | `pnpm bench` + BENCHMARKS.md | missing | P1 |
| 10 | Binance adapter (trades, klines, depth sync, liquidations) | missing | P1 |
| 10 | Footprint, heatmap, CVD, VP/TPO, liquidation markers | missing | P1 |
| 11 | Backtester, spreads, sandboxed scripts, tick replay, detach windows, alerts, AI hook, IndexedDB cache, workspaces, journal, i18n | missing | P1–P2 |
| 12 | Essentials list (shortcut editor, templates, copy/paste drawings, …, deep links) | missing | P1 |
| 13 | Lint, verify script, visual regression, docs | missing | P1 |

## Drawing text invisible on light themes

Default drawing text colour was a fixed `#E6EAF2`, unreadable on a white background. `DEFAULT_STYLE.textColor` is now empty, which the manager resolves to the theme's `textStrong`. Regression test: `drawings.test.ts` "default text colour".

## Rail Measure / Zoom had no selected state; Esc ignored on the rail

Measure and zoom-box were armed inside `DrawingManager` with no signal to the UI, so their rail buttons never looked pressed, and Esc only worked when the chart had focus. `toolChange` now carries `oneShot`, the store has `armedAction`, the buttons use `aria-pressed`, a second click cancels, and Esc cancels from anywhere. Regression test: `e2e/panels.spec.ts` "Measure and zoom rail buttons…". Also removed the duplicate top-bar "Hide sidebar" button (the rail chevron and edge tab remain), tightened the left rail spacing, switched the UI font stack to a Trebuchet-first one, and made the light-theme pixel check in `core.spec.ts` poll instead of racing the render.

## Sidebar redesign: Papaya Script panel and Chart Analyzer

The Papaya Script panel is now a script card (line count, compile status as you type, clear/reset), an indicator-name card with an Apply button, and a "My indicators" list with on-chart toggle, editor and delete. The smart analyses moved out of the calculators fly-out into a new Chart Analyzer right-rail panel, together with switches for overlays, panes and chart styles the engine already supports. The drawing category is now "Risk and reward calculators". Tests: `e2e/panels.spec.ts` (Papaya panel, Chart Analyzer), `e2e/drawings.spec.ts` (smart tools via the analyzer).

## Object tree removed; larger left rail; settings dialog and form controls restyled

Removed the right-sidebar Object tree (panel, rail icon, palette command; saved prefs that pointed at it reset to no panel). Left rail icons are larger (up to 28px, 1.35 stroke, buttons 36-46px, rail 56px wide) and size to the window height. Native checkboxes, sliders, selects and colour wells are styled globally; the drawing Style tab now has width presets, line-style buttons, round swatches and a background colour with opacity. Floating drawing toolbar icons are 20px. Test: `e2e/panels.spec.ts` "object tree is gone…".

## Position labels, context menu, settings dialog, rail spacing, Pages demo

Long/short position labels are shorter ("Target 106.00 +6.00%", "Stop 97.00 -3.00%", centre pill with side, size, R/R or P&L). The chart context menu has icons, grouped sections, muted shortcuts and no dead "Add alert here / Add order here" stubs. The drawing settings Style tab uses one Line row (swatch popover, width, style) instead of presets and swatch strips, and only shows Extend left/right for line-like tools. Rail buttons are 34-40px for even spacing. The demo deploys to GitHub Pages from `.github/workflows/pages.yml` (replaces the Jekyll sample). The "every built-in example compiles" e2e test retries a detached menu item.

## Colour themes; analyses as switches

Added accent colour themes (Violet default, Black and white, Blue, Teal, Green, Amber, Orange, Rose) in Chart settings > Theme; the accent drives the UI and the line/area series and is saved in preferences. In Chart Analyzer each smart analysis is now a switch like an indicator: on draws it for the visible range (tagged `analysis:<id>`), off removes it. Tests: `e2e/panels.spec.ts` colour themes, `e2e/drawings.spec.ts` smart tools on/off.

## Tool release after one drawing

Audited all 96 tools in the browser: every regular tool (89, click or drag creation) releases itself after one drawing. Cursor modes, eraser, laser and the two brushes stay armed on purpose. "Stay in drawing mode" now announces itself with a toast when toggled, and brushes say they stay on until Esc. Test: `e2e/drawings.spec.ts` "tools deselect after one drawing…".

## Second release: tool release paths, default drawing colour

Esc after a half-drawn shape now releases the tool (it took two presses); clicking the armed rail button again releases it. New drawings take the chart theme's accent instead of a fixed blue `#5B8CFF` (fallback violet), so colour themes change the default; the Background switch derives its fill from the drawing colour. Tests: `e2e/drawings.spec.ts` (Esc and rail toggle; theme-accent default colour).

## Rail tool search, tighter rail

A search button at the top of the left rail finds any drawing tool and arms it; the per-flyout search boxes are gone. Rail buttons are 32-38px with 1px gaps. Test: `e2e/drawings.spec.ts` "rail search finds any tool…".

## 1.2.0 release audit

Screens reviewed on desktop, tablet and phone in both themes, each with an axe-core scan (run outside the repository; no new dependency).

| Defect | Fix | Regression test |
| --- | --- | --- |
| Tool search was empty until you typed: its list was memoised before the tools were registered | Look the tools up again on open; no 60-item cap | `e2e/phone.spec.ts` "tool search lists every tool…" |
| A rejected layout save left the status on "saving", silently | `save()` reports the error and resolves to `false` | `store.test.ts` "a failed save is reported…" |
| Any render error blanked the whole terminal | `ErrorBoundary` around each chart, the sidebar and the script editor | `e2e/phone.spec.ts` "a crash in one panel…" |
| On phones both rails stayed open and left about 210 px of chart | Phone layout with a bottom bar | `e2e/phone.spec.ts` "the chart gets the full width…" |
| The drawing toolbar ran off the right edge | Clamped by its measured width | `e2e/phone.spec.ts` "draw a trend line by touch…" |
| Interval groups were unreachable by keyboard | They are menu items | `e2e/phone.spec.ts` "interval groups fold…" |
| Accent and up/down text was below 4.5:1, mostly in the light theme | Derived accent text colour, darker light-theme tokens | `contrast.test.ts` |
| Two moving averages had the same colour | `distinctColors()` | `distinct-colors.test.ts` |
| `BRAND.version` said 1.0.0 | Synced | `scripts/checks/version.test.ts` |

Known and left alone: plot values in legends and the data window use the plot's own colour, which can fall below 4.5:1; the fly-out arrows on the drawing rail are 14 px wide.

## Speed and new look (after 1.2.0)

| Defect | Fix | Regression test |
| --- | --- | --- |
| Every live tick recomputed every indicator over all bars, hidden ones too | Tail updates for definitions marked `incremental` | `tail.test.ts` (equal to a full run) |
| Some indicators read the store's spare capacity after an append | Inputs trimmed to the data | `tail.test.ts` |
| Axis ticks showed from under the two-line price label | Labels are placed first, touching ticks are skipped | `axis-labels.test.ts` |
| Date ranges were applied to the previous interval's bars | The range waits for its own bars | `e2e/loading.spec.ts` "a date range waits…" |
| Live ticks used the previous chart style | Live handler reads the current style | `e2e/loading.spec.ts` "…Heikin Ashi" |
| Compare overlays kept the old interval's bars | Reload with the main series | `e2e/loading.spec.ts` "compare overlays reload…" |
| A slow layout load replaced a newer one; edits before a switch were lost | Request order check, save before switching | `store-races.test.ts` |

Known and left alone: Papaya scripts, Ichimoku and ZigZag still recompute fully on a tick; stale-result guards in symbol and watchlist search have no test of their own.

## Review before merging the speed and new look work

| Defect | Fix | Regression test |
| --- | --- | --- |
| A date range picked while a new symbol was loading zoomed the old symbol's bars | The range waits for the new symbol too | `e2e/loading.spec.ts` "…while a new symbol loads…" |
| Importing a layout dropped edits waiting for autosave; a slow open could replace an imported or "Save as" layout | Save waiting edits before importing; both count as a layout switch | `store-races.test.ts` |
| A compare overlay that failed to reload kept the previous interval's bars | Clear it and say so | `e2e/loading.spec.ts` "…fails to reload…" |

Fixed after the merge:

| Defect | Fix | Regression test |
| --- | --- | --- |
| A date range button stayed marked after the view moved away from it | Zoom out, fit, reset, a jump from News and an interval change end the mark | `e2e/polish.spec.ts` "the date range mark goes…" |
| Quick search said "Nothing matches" before symbol results arrived | The message waits for them | `e2e/search.spec.ts` "…still coming" |
| A dialog closed before its download failed showed the error on reopening | Reopening tries again | `e2e/loading.spec.ts` "a dialog closed before…" |
| The stale-result guards in the three searches had no tests | Tests added | `e2e/search.spec.ts` |
