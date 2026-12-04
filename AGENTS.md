# AGENTS.md

Instructions for AI coding agents (Claude Code, Codex, Cursor and others) working in this repository. People can read it too.

## What this is

Nova Charts: a white-label, MIT-licensed financial charting engine and React trading terminal. TypeScript, pnpm workspace, Canvas 2D renderer, no runtime dependencies in the core.

## Repository map

| Path | Contents |
| --- | --- |
| `packages/core` | Engine: `Chart`, `createChart`, scales, series painters, renderer, themes, time zones, chart-style transforms. Zero dependencies. |
| `packages/data` | `DataAdapter` contract (`src/types.ts`), `MockAdapter`, market status and sessions. |
| `packages/drawings` | `DrawingManager`, tool registry, 96 tools in `src/tools/`, smart analyses in `src/smart.ts`. |
| `packages/indicators` | 157 indicators as declarative definitions (`src/library/`), maths in `src/math.ts` (exported as `ta`), `IndicatorManager` that keeps chart series in sync. |
| `packages/papaya` | Papaya Script: lexer, parser, closure compiler and bar-by-bar runtime (`src/runtime.ts`, with the `ta`/`math`/`array` library), examples, `papayaIndicator()`. |
| `packages/ui` | React terminal: `Terminal.tsx`, Zustand store in `src/state/`, toolbars, dialogs. |
| `apps/demo` | Vite demo app; exposes `window.__nova` for tests. |
| `e2e/` | Playwright browser tests. |
| `docs/` | Usage guides: getting started, data adapters, drawings, automation. |
| `docs/project/PROGRESS.md` | What is done and what is next. Update it when you finish a section. |
| `docs/project/DECISIONS.md` | Numbered architecture decisions with reasons. Add an entry for each new one. |
| `docs/project/AUDIT.md` | Defects found and fixed, each with its regression test. |

## Commands

Run all of these before you commit. All must pass.

```sh
pnpm install
pnpm typecheck     # strict TypeScript across packages
pnpm lint          # ESLint, zero warnings allowed
pnpm test          # Vitest unit tests
pnpm e2e           # Playwright (uses the installed Chrome), includes performance gates
pnpm size          # core bundle gzip budget
pnpm licenses      # fails on any non-permissive dependency
pnpm docs:gen      # regenerate docs/reference after adding indicators, tools or Papaya built-ins
pnpm dev           # demo at http://localhost:5173
```

## Rules

- **Core stays dependency-free.** Do not add runtime dependencies to `packages/core`. Other packages may use permissive (MIT, BSD, Apache-2.0, ISC) licences only.
- **No branding in code.** The product name lives in `packages/core/src/brand.ts`; colours, fonts and spacing in `packages/core/src/theme/tokens.json`. Never hard-code a colour in a painter or component; read it from the theme.
- **Time is UTC milliseconds everywhere.** Convert to a display time zone only when formatting.
- **Bars are columnar** (`BarColumns`, `Float64Array` per field). Avoid per-bar object allocation in render or update paths.
- **Painters use `DrawContext`**, never `CanvasRenderingContext2D` directly (keeps a WebGL backend possible).
- **Performance budget:** 100k bars must pan and zoom at 60 fps; `e2e/perf.spec.ts` enforces it. Do not add work proportional to bar count inside a frame.
- **Every bug fix gets a regression test.** Tests sit next to the code as `*.test.ts`.
- **Drawing tools are declarative:** a `ToolDefinition` returns `Shape[]`; never draw to the canvas from a tool.
- **`.tsx` files export only React components.** Put constants, helpers and shared hooks in a `.ts` module next to them (Fast Refresh; `scripts/checks/fast-refresh.test.ts` enforces it).
- **Colours, fonts and timings in the DOM come from `var(--nv-*)` tokens published by `applyUiTokens`;** a test fails on any unknown name.
- **Store selectors never return a fresh `[]` or `{}`.** Use a module-level constant fallback outside the selector (`useTerminal((s) => s.x) ?? NONE`), or React re-renders forever (error #185).
- **Terminal behaviour goes through store actions** (`packages/ui/src/state/store.ts`) so it stays undoable and scriptable.
- No market data is bundled. Data comes only through a `DataAdapter`.

## Recipes

- Add a chart series type: painter in `packages/core/src/series/painters.ts`, register it in `PAINTERS` and `SERIES_TYPES`, add a test.
- Add a chart style (Heikin Ashi, etc.): transform in `packages/core/src/transforms/`, entry in `CHART_STYLES`.
- Add a drawing tool: a `ToolDefinition` in `packages/drawings/src/tools/`, add it to `BUILT_IN_TOOLS` in `src/index.ts`. See [docs/DRAWINGS.md](docs/DRAWINGS.md).
- Add an indicator: a definition in `packages/indicators/src/library/` (`compute` returns one Float64Array per plot, NaN for gaps); it appears in the dialog automatically. Add a known-value test.
- Add a Papaya built-in: an entry in `makeLibrary()` in `packages/papaya/src/runtime.ts` (`p` lists parameter names for named arguments; keep per-call state in `st`). Add a test comparing it with the indicator library where one exists, and list it in docs/PAPAYA-SCRIPT.md.
- Never call the language "Pine Script": say "compatible with Pine Script® syntax" (trademark of TradingView).
- Add a data source: implement `DataAdapter`. See [docs/DATA-ADAPTERS.md](docs/DATA-ADAPTERS.md).
- Drive the terminal from code or an LLM tool call: see [docs/AUTOMATION.md](docs/AUTOMATION.md).

## Commits

One commit per finished section, with a message listing what changed and the test counts. Update `docs/project/PROGRESS.md` in the same commit.
