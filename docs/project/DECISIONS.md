# Decisions

Architecture and product decisions, newest last. Each entry states what was decided and why.

## Phase 1

**D1. Product name lives in one constant.** `packages/core/src/brand.ts` (`BRAND`) holds the name, custom-element tag, storage prefix and CSS prefix. The npm scope `@nova-charts/*` is the only other place the name appears; renaming the scope is a find-and-replace. The engine draws no logo, watermark or backlink.

**D2. pnpm via `npx pnpm@9`.** The machine had no global pnpm and corepack could not write to `Program Files`. `packageManager` is pinned to pnpm 9.15.9 so corepack-enabled machines pick the same version.

**D3. Workspace packages point `main` at `src/index.ts`.** Apps and tests consume TypeScript source directly (no watch builds during development). `publishConfig` swaps in `dist/` for publishing. Core is bundled with Vite library mode (ES module) plus `tsc` declarations.

**D4. Columnar `Float64Array` storage (`BarStore`).** Six typed arrays instead of an array of bar objects: 200k bars cost about 9.6 MB, stay cache friendly in hot loops, and can be transferred to Web Workers without copying (needed for Phase 3 indicator workers).

**D5. Index-based time scale.** Bars are laid out by index, not by timestamp, so nights, weekends and holidays take no horizontal space. `x = width − (lastIndex + rightOffset − i) · barSpacing − barSpacing/2`. Times beyond the data are extrapolated with the interval, so the crosshair and (later) drawings can extend into the future.

**D6. Calendar "tick weights".** Every bar gets the weight of the most significant boundary crossed since the previous bar (year > month > day > 12h … > 1s), computed in the display time zone. Axis labels are chosen greedily by weight with a minimum pixel spacing. This handles every interval, session gaps and DST without special cases. Weights are computed once per data reset and incrementally on append.

**D7. Time zones through `Intl` with a 15-minute offset cache.** All real-world DST transitions fall on quarter-hour boundaries, so caching the UTC offset per 15-minute bucket is exact while doing one `Intl.DateTimeFormat#formatToParts` call per bucket at most. Local wall-clock times are represented as "local ms" and read with UTC getters, which keeps formatting allocation-free.

**D8. Price scale works in a transformed "internal" space.** Normal, log10, percent (relative to the first visible value) and indexed-to-100 modes all share one linear internal→pixel mapping, so zoom, pan, margins and inversion are written once. Manual scaling (axis drag, wheel on the axis, vertical pan) switches auto-scale off; double-clicking the axis switches it back on.

**D9. Renderer behind `RenderBackend` + `DrawContext` interfaces.** Painters never touch `CanvasRenderingContext2D`. Dense geometry goes through `RectBatch` (device-pixel rectangles filled with one path per colour), which maps directly to instanced quads in a future WebGL backend. Crisp lines snap to device pixels.

**D10. Two canvas layers: `main` and `overlay`.** Crosshair, its axis labels and the legend live on `overlay`, so moving the mouse never repaints the series. Phase 2 adds a drawings layer between them.

**D11. Level of detail by device-pixel column.** Below about 2.5 device px per bar, candles and bars collapse into one high-low column per pixel (first open / last close decide the colour), and lines use M4 decimation (first, min, max, last per column). Paint cost is therefore bounded by canvas width, not by the number of visible bars. With all 200k bars visible a full repaint stays at about 3.5 ms p95.

**D12. Block min/max index for auto-scale.** `RangeMinMax` keeps per-64-bar block extremes, so fitting the price range over 200k visible bars costs about 3k block reads. The live bar invalidates only its own block.

**D13. One chart owns one time axis, defined by its first ("main") series.** Other series align to it by timestamp (an `Int32Array` map, identity when the store is shared, as with volume). This is what compare-symbol overlays in Phase 5 build on.

**D14. Strict TypeScript without `noUncheckedIndexedAccess`.** That flag makes every typed-array read `number | undefined`, which would litter the hot loops. Indexed reads use `!` where the bound is known. There is no `any` anywhere.

**D15. Live-edge following.** When a bar is appended, the view follows only if the last bar was visible; otherwise it stays anchored on the history being inspected.

**D16. Mock data is deterministic and session-aware.** A seeded random walk (Mulberry32 + Box-Muller) with volatility clustering, slow drift and volume correlated with range. Equities follow a 09:30–16:00 America/New_York Monday–Friday session. Instruments and exchanges are fictional.

**D17. Phase 1 demo uses plain CSS fed by the design tokens.** `tokens.json` is the single source for canvas and DOM colours, fonts, radii, spacing and motion; `applyUiTokens` publishes them as CSS custom properties. Tailwind and shadcn/ui arrive with the full UI shell in Phase 4, reading the same tokens.

**D18. Playwright runs against the installed Chrome (`channel: 'chrome'`).** No browser download is needed. Override with `PW_CHANNEL=msedge` or set it empty for bundled Chromium.

**D19. Prices are formatted without thousands grouping.** Mixed grouped and ungrouped labels on one axis looked inconsistent; volumes use compact notation (1.2K, 3.4M).

## Iteration 2

**D20. Audit before features.** `AUDIT.md` lists every spec item with status, severity and file. The browser suite (`pnpm e2e`) now covers the controls and saves screenshots to `test-results/visual/`.

**D21. ESLint 10 flat config.** typescript-eslint (recommended + `no-explicit-any` as an error + consistent type imports) and react-hooks rules. `pnpm lint` runs with `--max-warnings=0`. Intentional hook dependency exceptions carry an inline reason.

**D22. Live-edge zoom anchoring is the default.** Wheel and keyboard zoom keep the last bar's pixel position fixed, so the blank space after it stays constant in pixels. When the last bar is off-screen (viewing history), the right edge is the anchor instead, because anchoring to an invisible point would throw the view away. `zoom.anchor` = `live | cursor | center`. Ctrl/Cmd+wheel (and trackpad pinch, which browsers report as ctrl+wheel) anchors at the cursor. Trackpad pinch deltas are small (< 50) and get a higher gain than mouse-wheel notches.

**D23. Inertia on touch only by default** (`zoom.inertia = 'touch' | 'always' | 'off'`). Mouse flings stopping dead matches desktop expectations.

**D24. Index-aligned decimation buckets, cached per zoom level.** Buckets of `k = ceil(1 / spacingDevicePx)` bars aligned to absolute bar indices, so panning never reshuffles bars between pixel columns (no shimmer). Each bucket's pixel span is `floor(right edge) − floor(left edge)`, so buckets tile without gaps or overlaps. The cache holds at most 6 zoom levels per store (LRU), and a live update rebuilds only the buckets it touched. Time-aligned overlay series and non-close sources take an uncached path with the same alignment.

**D25. Built-in "Go to live" button in the engine.** Every embedder gets it (option `zoom.goToLiveButton`), along with a `liveEdgeChange` event for hosts that want their own button.

**D26. Playwright always builds and serves a fresh preview on port 4180.** A reused server on 4173 had silently tested a stale build during the audit.

**D27. UI stack: Radix primitives, Tailwind v3.4, zustand.** Radix (MIT) supplies accessible dialogs, menus, popovers, tooltips and context menus (focus trapping, roving focus, ARIA). Styling is our own. Tailwind v4 was tried and rejected because it depends on `lightningcss` (MPL-2.0); v3.4's tree is MIT/ISC. Colours come from a preset (`packages/ui/tailwind-preset.js`) whose values are `color-mix(var(--nv-*))`, so opacity modifiers work and `tokens.json` stays the single source.

**D28. The terminal is a library component.** `<Terminal adapter storage brand …>` in `@nova-charts/ui`. The demo is a thin host, so white-label customers ship the same shell.

**D29. Chart types as transforms.** Heikin Ashi, Renko, Kagi, Line break, Range and Point & figure are pure functions from source columns to synthetic columns. Box sizes default to ATR(14) rounded to the tick size. Non-time-based bars carry the completing source bar's time (+1 ms per extra bar, so times stay strictly increasing). Footprint, session volume profile and TPO need trade-level data: they are listed with a "needs trades" badge and, when chosen, show an explanation and fall back to candles until order-flow data exists (§10).

**D30. Market status comes from the symbol's session spec.** Regular, pre and post windows, weekdays, holidays and IANA zone are all supplied by the data adapter. Status and the next change are computed DST-correctly. A Sunday–Thursday +05:45 exchange in the mock shows that regional markets need no code changes.

**D31. Layout documents are versioned (`version: 1`), and undo/redo snapshots the whole document.** That is simple and robust (documents are small). Switching the active chart is not an undo step. Autosave debounces 1.2 s. Thumbnails are 240 px JPEGs, dropped if storage quota runs out. `LayoutStorage` is an interface (localStorage and memory today, IndexedDB/REST later).

**D32. Unbuilt features are visible but disabled, with an explicit label** ("coming with the indicator library", …). The UI never pretends a feature exists.

**D33. Keyboard routing.** Letters typed on the chart open symbol search pre-filled; digits open the interval box; `/`, `.`, `?`, Ctrl+K, Ctrl+S, Ctrl+Z/Y, Shift+F/Alt+F, Alt+R/G/I/S. Keys are ignored while typing in inputs or while a dialog or menu is open. The interval box's text lives in the store, so fast typing cannot race a render (bug A11).

**D34. Interim choices, revisited later.** Save as / Delete / template names use native prompt/confirm (P2: styled dialogs). UI strings are inline English until the i18n pass (§11), which extracts them into message files.

**D35. Engine hooks for drawings.** A third canvas layer (`drawings`) between series and crosshair, `Chart.addLayerRenderer`, `Chart.setInputHandler` (pointer/keyboard first refusal, capture on pointer-down), and time↔logical conversion that interpolates inside session gaps and extrapolates into the future. Drawings store real timestamps, so they survive interval and symbol switches.

**D36. Tools are declarative.** A tool returns `Shape[]` (line with extension/arrows, polygon, rect, circle, ellipse, arc, path, text, image). The framework draws, hit-tests and bounds them, so a tool is ~10–40 lines and third parties add tools with `registerTool()`. A unit test renders every registered tool and checks it is hit-testable near its anchors.

**D37. The layout document is the source of truth for drawings (by symbol).** `DrawingManager.change` writes into the store; store changes (undo/redo, another chart showing the same symbol) flow back with a JSON guard against loops. One undo history covers chart and drawing edits. Drawings sync across every chart showing the same symbol. The manager also keeps an optional internal history for standalone (non-terminal) embedding.

**D38. Stickers use Unicode emoji rendered by the system font.** No emoji image set is bundled, so there is no third-party asset licence to track. Tradeoff: glyphs look slightly different per OS. If identical rendering is required, an openly licensed set (e.g. Noto Emoji, Apache-2.0) can be dropped in behind the same picker.

**D39. Shortcut conflict resolved.** The spec asks for both Alt+F fullscreen (§3) and Alt+F fib retracement (§7). Alt+F is the fib retracement; fullscreen is Shift+F only.

**D40. Selection and input conventions.** Ctrl/Cmd+drag on empty chart = box select (plain drag must keep panning). Shift+drag = quick measure. Shift while placing = 45° angle steps. Alt while placing = bypass magnet. Selecting a grouped drawing selects its group. Delete/copy/paste/clone work terminal-wide while a drawing is selected, so clicking the floating toolbar doesn't break the keyboard.

**D41. Smart tools emit ordinary drawings in one group.** Analyses (pivots, FVG, BOS/CHoCH, zones, harmonics, sessions) are pure functions over the visible bars and return regular drawings (rectangles, lines, markers, XABCD), grouped so they can be moved, hidden or removed together and undone in one step. They are snapshots, not live indicators; live versions belong to the indicator library (§6).

## Indicators

**D-I1. Indicators are data plus a pure `compute`.** A definition lists inputs, plots and levels and returns one `Float64Array` per plot over the whole series, NaN where undefined. The same function runs in the chart, in tests and on a server (`computeIndicator`). Instances (`{ id, type, inputs, colors, hidden }`) are plain JSON inside the layout, so they undo, save and sync like any other layout change.

**D-I2. Plots are ordinary core series.** Lines, step lines, areas, columns and a new `histogram` series type (grows from zero, coloured by sign). Line series now break at NaN, so SuperTrend, PSAR and stops draw as separate segments. No indicator-specific painting in the engine.

**D-I3. Full recompute, throttled.** Each live update recomputes all indicators at most every 150 ms. All 157 together take about 250 ms on 20k bars, so a typical chart with a few indicators costs a few ms per update. Incremental (last-bar) updates can come later if profiling asks for it.

**D-I4. Indicators compute on the displayed bars.** With Heikin Ashi or Renko selected, indicators use those bars. Forward-shifted plots (Ichimoku spans, Alligator) are not drawn beyond the last bar yet.

## Papaya Script

**D-P1. Own name, compatible syntax.** The language is called Papaya Script and described as "compatible with Pine Script® syntax". Pine Script is a TradingView trademark; we never call ours Pine Script and share no code with TradingView.

**D-P2. Compile to closures, run bar by bar.** Source → tokens (indent-aware) → AST → a tree of JS closures. Each variable slot keeps a per-bar history array, so `x[n]` is an array read. `var` slots carry their last value into the next bar; other slots start each bar as `na`. Built-ins keep state per call site (node id) inside the current function instance, and each call site of a user function gets its own instance. This is the same memory model scripts written for Pine Script expect.

**D-P3. Scripts are indicators.** `papayaIndicator()` turns a compiled script into an `IndicatorDefinition`, so panes, legends, settings, undo, saving and live updates come from the indicator system unchanged. Instances store the script source, so layouts are self-contained.

**D-P4. Unsupported visuals warn instead of failing.** `plotshape`, `label.new`, `fill`, `bgcolor` and similar calls compile and are skipped with a warning, so scripts pasted from elsewhere still show their plots.

## Product polish

**D-U1. Free crosshair by default.** The crosshair's price follows the pointer and only time snaps to bars, which is what traders expect when reading levels. Magnet mode is one click away in chart settings.

**D-U2. No browser dialogs.** `window.prompt/confirm` look out of place, can be suppressed by the browser and block the page. `askText` / `askConfirm` render in-app modals and return promises.

**D-U3. One type scale step up.** All UI text, controls and icons were raised one step (13→14 px body, 28→32 px controls) and the canvas axis font to 12 px, with a user setting for 11–14 px.

**D-U4. Alerts are client-side and adapter-driven.** The engine subscribes per symbol through the same `DataAdapter`, so alerts fire even for symbols not on screen. Server-side evaluation is the integrator's job for 24/7 guarantees (see SECURITY.md).

**D-U5. Everything crossing a trust boundary is rebuilt.** Layout files, stored layouts and URL parameters pass `sanitizeLayout()`/validators that allow-list and size-cap every field. Images must be inline data, so shared layouts can't make network requests.

**D-U6. Position tools replay the bars.** A long/short position fills on the first bar after its start whose range touches the entry, then closes on the first bar that reaches the target or the stop. When one bar reaches both, it counts as the stop: bar data cannot tell which came first, and the cautious reading avoids flattering a strategy. The loop covers only the bars inside the position, so its cost does not grow with the chart's history.

**D-U7. Handles declare their cursor.** A `ToolHandle` may name a CSS cursor (`ns-resize` for a handle that only changes a price, `ew-resize` for one that only changes time). Drawing bodies show a pointer, as links do, and the four-way arrow is not used, since bodies move freely in both axes anyway.

**D-U8. Measurers live in the forecasting fly-out.** Price, date and date-and-price ranges sit under a "Measurers" heading next to positions, the grouping traders already know, which frees a toolbar slot. The ruler action (and Shift-drag) still measures without picking a tool.

**D-U9. Symbol stickers are text glyphs.** Monochrome symbols use Unicode with the text-presentation selector (U+FE0E), so they take the drawing colour and need no bundled art (D38 still holds).

**D-U10. Quiet chrome.** Status, attribution and "hidden" states use the least ink that still carries the meaning: a coloured dot with a tooltip for market status, a single-colour mark that reveals its name on hover, and a dimmed name with a crossed eye for hidden indicators. Text that people read for prices (symbol line, OHLCV) got larger instead.

**D-U11. Indicator style lives on the instance.** `widths` and `plotHidden` sit next to `colors` on `IndicatorInstance`, so they are saved in layouts, sanitized on import and undoable like inputs. A width change rebuilds the series; visibility only toggles it.

**D-U12. One right sidebar, many panels.** Watchlist, alerts, object tree and news share one rail and one panel slot (`prefs.rightSidebar`, `prefs.rightPanel`), so the chart never loses width to two panels at once and new panels need only a rail entry.

**D-U13. Events come from the adapter, are cached per symbol and rendered as text.** `getEvents` is called once per symbol for a wide window; markers are DOM over the canvas (few, interactive, accessible) and group when closer than a marker's width. Titles are never parsed as HTML and only https links are shown, since event feeds are third-party text.

**D-U14. Wheel zoom is capped per event.** A fixed log-factor per pixel (0.001, about 10% per notch) with a cap of 0.12 per event keeps fast wheels and high-resolution mice from jumping several zoom levels at once.

**D-R1. A library first, a terminal second.** The repository presents the engine and its packages as the product; `@nova-charts/ui`'s `<Terminal>` is a reference UI that uses only public APIs. This keeps the core usable in any framework and makes clear which parts are stable API.

**D-R2. Internal process files live under `docs/project/`.** The decision log, progress table and defect log stay in the repository for contributors and coding agents, but out of the root. Test screenshots go to the ignored `test-results/` folder instead of being committed.

**D-U15. Neutral emphasis for selection.** The selected interval, category chip and primary dialog button use the text colour inverted (`bg-fg text-bg`) rather than the accent, which stays for focus and active toggles. It reads calmer and works the same in both themes.

**D-U16. Component modules export only components.** React Fast Refresh hot-swaps a module only when all its exports are components, so constants, helpers and hooks shared with other files live in `.ts` modules next to the component. A test fails the build when a `.tsx` file mixes the two, and another when a store selector returns a fresh `[]` or `{}` fallback.

**D-U17. Layered tool icons in one string.** A tool's `icon` stays a plain string so tool definitions remain serialisable and renderer-agnostic, but `outline|fill|tint` adds solid details and a faint zone. That is enough to make boxes like the position tools and histograms like the volume profiles readable at 24 px without bundling image assets.

**D-U18. The accent marks selection and the main button (replaces D-U15).** Colour themes made the accent the user's choice "for buttons and selection", yet the interval menu, search chips and some dialogs still used the inverted neutral style, so the same state looked different from one menu to the next. Selected items now use an accent tint with accent text, and each dialog's main button is filled with the accent.

**D-U19. Accent text is a derived colour.** `--nv-accent-ink` is the accent moved towards black or white until it reaches 4.5:1 on panels and on its own tint. Tailwind's `text-accent` uses it, while fills and borders keep the pure accent, so a new colour theme cannot produce unreadable text.

**D-U20. Phone layout follows the terminal's width, not the window's.** Below 640 px the store's `compact` flag is set, the rails unmount, and `overlay` (`tools` or `panels`) opens one over the chart. Both are transient, so using a phone-sized window never changes the saved desktop sidebar preferences.

**D-E1. Incremental indicators are opt-in and proven equal.** A definition sets `incremental: true` only if a tail update gives exactly the full result; `tail.test.ts` checks every one. Anything that rewrites earlier bars stays a full recompute.

**D-U21. Parts of the terminal load on demand.** Dialogs and panels are listed in `packages/ui/src/lazy/parts.ts` and preloaded when idle. Importing one statically from startup code puts it back in the first download, so `pnpm size` gates the demo's initial JS (run `pnpm build` first).

**D-U22. Familiar, not copied.** The look follows the conventions traders know (neutral surfaces, thin outline icons, blue accent). Icons are our own or lucide's; no other product's assets, names or marks are used.

**D42. Current toolchain, held back only where the rules require it.** Node 26 (`.nvmrc`), pnpm 12, React 19 (18.2 still supported as a peer), Vitest 5, Vite 7, TypeScript 6.0. Vite 8 and Tailwind 4 depend on `lightningcss` (MPL-2.0), which the licence rule forbids; `@vitejs/plugin-react` 6 needs Vite 8; `typescript-eslint` does not support TypeScript 7 yet. pnpm runs only the dependency build scripts listed in `pnpm-workspace.yaml`. This supersedes the pnpm version in D2. React 19 and the newer Radix packages took the demo's initial JavaScript from 219 to 253 KB gzip, so its budget went from 225 to 260 KB; the core is unchanged.
