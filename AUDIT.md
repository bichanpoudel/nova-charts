# Audit

Status: **done** · **partial** · **broken** · **missing**. Severity: **P0** blocks use · **P1** important · **P2** polish.
Evidence lives in `audit/` (screenshots, command logs, click log). Re-run with `node scripts/audit-ui.mjs` against a running preview.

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
| A6 | Demo toolbar wraps to 2 rows on desktop and 4 rows on mobile (`audit/09-mobile.png`) | P1 | `apps/demo/src/App.tsx` | open (replaced by the new top bar) |
| A7 | `/`, Ctrl+K and right-click do nothing (`audit/06..08`) | P1 | demo | missing (sections 3, 12) |
| A8 | Perf HUD "frame ms" is an EMA that includes data-load frames, so it reads high | P2 | `apps/demo/src/App.tsx` | open |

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

| § | Feature | Status | Sev |
| --- | --- | --- | --- |
| 2 | Wheel zoom anchored to live edge; anchor setting; Ctrl+wheel cursor | **done** (A1) | |
| 2 | Pinch around centre; axis drag scaling; axis double-click reset | done | |
| 2 | Go-to-live button, Alt+R, End | **done** (`e2e/zoom.spec.ts`) | |
| 2 | Adjustable, remembered right offset | partial (engine option; persistence arrives with settings, §5) | P1 |
| 2 | Pan drag/shift-wheel/arrows; inertia touch only | **done** (`zoom.inertia`, e2e "no inertia") | |
| 2 | No jitter at any zoom level | **done**: index-aligned decimation buckets (`model/decimation.ts`, tests) | |
| 3 | Slim top bar with tooltips + overflow menu | missing | P1 |
| 3 | Symbol search dialog (filters, keyboard, highlight, recents, compare mode, type-to-search) | missing | P1 |
| 3 | Interval dropdown grouped + favourites strip + custom + type-a-number | missing | P1 |
| 3 | Chart type dropdown with icons | missing | P1 |
| 3 | Indicators / templates / alert / replay / undo-redo buttons | missing | P1 |
| 3 | Layout selector, saved layouts menu, layout name + save status | missing | P1 |
| 3 | Command palette, settings, fullscreen, snapshot menu, notifications, theme, help | partial (theme, PNG) | P1 |
| 4 | Header with symbol/description/interval/exchange + market status pill | partial (legend title) | P1 |
| 4 | OHLC/change/volume line | done (canvas legend) | |
| 4 | Indicator legend rows | missing | P1 |
| 4 | Bottom bar: ranges, go-to-date, clock+TZ, session selector, scale toggles | missing | P1 |
| 4 | Context menus | missing | P1 |
| 5 | Chart settings dialog (8 tabs) | missing | P1 |
| 6 | Indicators dialog + 150 indicators + settings | missing | P1 |
| 7 | Drawing toolbar, framework, ~110 tools, smart tools, actions | missing | P1 |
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
