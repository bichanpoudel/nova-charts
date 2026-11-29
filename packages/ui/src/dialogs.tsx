import { CHART_STYLES, TimeZoneResolver } from '@nova-charts/core';
import type { DataAdapter, SymbolSearchResult } from '@nova-charts/data';
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { allTools, registerBuiltInTools } from '@nova-charts/drawings';
import { RANGES } from './chart/ranges';
import { chartRegistry } from './chart/registry';
import { ChartTypeIcon, IconCommand, IconFolder, IconSearch } from './icons';
import { cn, Highlight, Kbd, Modal, shortcutLabel } from './primitives';
import type { LayoutMeta, LayoutStorage } from './state/storage';
import { activeChart, GRID_PRESETS, useTerminal, useTerminalApi, type TerminalState } from './state/store';
import { INTERVAL_GROUPS, intervalLongName } from './topbar/IntervalMenu';
import type { StoreApi } from 'zustand';

export interface Command {
  id: string;
  label: string;
  group: string;
  shortcut?: string;
  icon?: ReactNode;
  keywords?: string;
  run(): void;
}

/** Every static command the palette can reach. Hosts can append their own. */
export function buildCommands(api: StoreApi<TerminalState>, extra: Command[] = []): Command[] {
  registerBuiltInTools();
  const s = (): TerminalState => api.getState();
  const chartId = (): string | undefined => activeChart(s()).id;
  const cmds: Command[] = [
    { id: 'symbol', label: 'Change symbol…', group: 'Chart', shortcut: '/', run: () => s().openSearch('symbol') },
    { id: 'compare', label: 'Compare or add symbol…', group: 'Chart', run: () => s().openSearch('compare') },
    { id: 'reset', label: 'Reset chart view', group: 'Chart', shortcut: 'Alt+R', run: () => chartRegistry.get(chartId())?.resetScales() },
    { id: 'live', label: 'Go to live', group: 'Chart', shortcut: 'End', run: () => chartRegistry.get(chartId())?.timeScale().scrollToRealtime() },
    { id: 'fit', label: 'Fit all data', group: 'Chart', run: () => chartRegistry.get(chartId())?.timeScale().fitContent() },
    { id: 'indicators', label: 'Indicators…', group: 'Chart', shortcut: 'Ctrl+I', keywords: 'study studies rsi macd', run: () => s().setUi({ indicatorsOpen: true }) },
    { id: 'papaya', label: 'Papaya Script editor', group: 'Chart', keywords: 'pine script code custom indicator', run: () => s().setUi({ editorOpen: true }) },
    { id: 'goto', label: 'Go to date…', group: 'Chart', shortcut: 'Alt+G', run: () => s().setUi({ goToDateOpen: true }) },
    { id: 'log', label: 'Price scale: logarithmic', group: 'Scale', keywords: 'log', run: () => s().updateChart({ scaleMode: 'log' }) },
    { id: 'pct', label: 'Price scale: percent', group: 'Scale', run: () => s().updateChart({ scaleMode: 'percent' }) },
    { id: 'idx', label: 'Price scale: indexed to 100', group: 'Scale', run: () => s().updateChart({ scaleMode: 'indexed' }) },
    { id: 'lin', label: 'Price scale: regular', group: 'Scale', run: () => s().updateChart({ scaleMode: 'normal' }) },
    { id: 'inv', label: 'Invert price scale', group: 'Scale', shortcut: 'Alt+I', run: () => s().updateChart({ inverted: !activeChart(s()).inverted }) },
    { id: 'undo', label: 'Undo', group: 'Edit', shortcut: 'Ctrl+Z', run: () => s().undo() },
    { id: 'redo', label: 'Redo', group: 'Edit', shortcut: 'Ctrl+Y', run: () => s().redo() },
    { id: 'save', label: 'Save layout', group: 'Layout', shortcut: 'Ctrl+S', run: () => void s().save().then(() => s().notify('Layout saved', 'success')) },
    { id: 'open', label: 'Open layout…', group: 'Layout', shortcut: '.', icon: <IconFolder size={20} />, run: () => s().setUi({ layoutsOpen: true }) },
    { id: 'new', label: 'New layout', group: 'Layout', run: () => s().newLayout() },
    { id: 'theme', label: 'Toggle dark / light theme', group: 'View', run: () => s().setPrefs({ theme: s().prefs.theme === 'dark' ? 'light' : 'dark' }) },
    { id: 'shortcuts', label: 'Keyboard shortcuts', group: 'Help', shortcut: '?', run: () => s().setUi({ shortcutsOpen: true }) },
    { id: 'anchor-live', label: 'Zoom anchor: live edge', group: 'Settings', run: () => s().setPrefs({ zoomAnchor: 'live' }) },
    { id: 'anchor-cursor', label: 'Zoom anchor: cursor', group: 'Settings', run: () => s().setPrefs({ zoomAnchor: 'cursor' }) },
    { id: 'anchor-center', label: 'Zoom anchor: screen centre', group: 'Settings', run: () => s().setPrefs({ zoomAnchor: 'center' }) },
  ];
  for (const g of INTERVAL_GROUPS) for (const iv of g.items) cmds.push({ id: `iv-${iv}`, label: `Interval: ${intervalLongName(iv)}`, group: 'Interval', keywords: iv, run: () => s().updateChart({ interval: iv }) });
  for (const st of CHART_STYLES) cmds.push({ id: `st-${st.id}`, label: `Chart type: ${st.label}`, group: 'Chart type', icon: <ChartTypeIcon type={st.id} size={20} />, run: () => s().updateChart({ style: st.id }) });
  for (const r of RANGES) cmds.push({ id: `rg-${r.id}`, label: `Range: ${r.label}`, group: 'Range', keywords: r.id, run: () => s().requestRange(r.id) });
  for (const t of allTools()) {
    if (t.mode) continue;
    cmds.push({ id: `draw-${t.type}`, label: `Draw: ${t.label}`, group: 'Drawing', keywords: t.type, ...(t.shortcut ? { shortcut: t.shortcut } : {}), run: () => s().setActiveTool(t.type) });
  }
  cmds.push({ id: 'tree', label: 'Toggle object tree', group: 'Drawing', run: () => s().setPrefs({ objectTreeOpen: !s().prefs.objectTreeOpen }) });
  cmds.push({ id: 'magnet', label: 'Cycle magnet (off / weak / strong)', group: 'Drawing', run: () => s().setPrefs({ magnet: s().prefs.magnet === 'off' ? 'weak' : s().prefs.magnet === 'weak' ? 'strong' : 'off' }) });
  for (const g of GRID_PRESETS) cmds.push({ id: `grid-${g.id}`, label: `Layout grid: ${g.label}`, group: 'Layout', run: () => s().setGrid(g.id) });
  return [...cmds, ...extra];
}

function score(text: string, q: string): number {
  const t = text.toLowerCase();
  if (!q) return 1;
  if (t.startsWith(q)) return 3;
  if (t.includes(q)) return 2;
  // Subsequence match ("lgs" -> "logarithmic scale").
  let i = 0;
  for (const ch of t) if (ch === q[i]) i++;
  return i === q.length ? 1 : 0;
}

type PaletteRow = { kind: 'cmd'; cmd: Command } | { kind: 'symbol'; r: SymbolSearchResult } | { kind: 'layout'; m: LayoutMeta };

export function CommandPalette({ adapter, storage, extraCommands }: { adapter: DataAdapter; storage: LayoutStorage; extraCommands?: Command[] }): JSX.Element {
  const api = useTerminalApi();
  const open = useTerminal((s) => s.paletteOpen);
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const [symbols, setSymbols] = useState<SymbolSearchResult[]>([]);
  const [layouts, setLayouts] = useState<LayoutMeta[]>([]);
  const listId = useId();
  const listRef = useRef<HTMLDivElement | null>(null);
  const commands = useMemo(() => buildCommands(api, extraCommands), [api, extraCommands]);

  useEffect(() => {
    if (!open) return;
    setQ('');
    setSel(0);
    void storage.list().then(setLayouts);
  }, [open, storage]);
  useEffect(() => {
    if (!open || q.trim().length < 1) {
      setSymbols([]);
      return;
    }
    const t = setTimeout(() => void adapter.searchSymbols(q, { limit: 6 }).then(setSymbols), 80);
    return () => clearTimeout(t);
  }, [q, open, adapter]);

  const query = q.trim().toLowerCase();
  const rows: PaletteRow[] = useMemo(() => {
    const cmdRows = commands
      .map((c) => ({ c, sc: Math.max(score(c.label, query), score(c.keywords ?? '', query), score(c.group, query) > 1 ? 1 : 0) }))
      .filter((x) => x.sc > 0)
      .sort((a, b) => b.sc - a.sc)
      .slice(0, query ? 40 : 14)
      .map((x): PaletteRow => ({ kind: 'cmd', cmd: x.c }));
    const lay = layouts.filter((m) => query && m.name.toLowerCase().includes(query)).slice(0, 5).map((m): PaletteRow => ({ kind: 'layout', m }));
    const sym = symbols.map((r): PaletteRow => ({ kind: 'symbol', r }));
    return [...sym, ...cmdRows, ...lay];
  }, [commands, query, layouts, symbols]);

  const run = (row: PaletteRow): void => {
    const st = api.getState();
    st.setUi({ paletteOpen: false });
    if (row.kind === 'cmd') row.cmd.run();
    else if (row.kind === 'symbol') {
      st.updateChart({ symbol: row.r.symbol, compare: [] });
      st.pushRecentSymbol(row.r.symbol);
    } else void st.openLayout(row.m.id);
  };

  useEffect(() => {
    listRef.current?.querySelector(`[data-index="${sel}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [sel]);

  return (
    <Modal open={open} onOpenChange={(o) => api.getState().setUi({ paletteOpen: o })} title="Quick search">
      <div className="relative border-b border-line p-3">
        <IconCommand className="pointer-events-none absolute left-6 top-1/2 -translate-y-1/2 text-muted" size={20} />
        <input
          autoFocus
          className="nv-input h-10 pl-10"
          placeholder="Type a command, symbol, interval, setting or layout"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setSel(0);
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setSel((v) => Math.min(rows.length - 1, v + 1));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setSel((v) => Math.max(0, v - 1));
            } else if (e.key === 'Enter') {
              e.preventDefault();
              const r = rows[sel];
              if (r) run(r);
            }
          }}
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-activedescendant={rows[sel] ? `${listId}-${sel}` : undefined}
          aria-label="Quick search"
          data-testid="palette-input"
        />
      </div>
      <div ref={listRef} id={listId} role="listbox" className="max-h-[50vh] overflow-y-auto p-1">
        {rows.length === 0 && <div className="p-6 text-center text-muted">No matches.</div>}
        {rows.map((row, i) => {
          const label = row.kind === 'cmd' ? row.cmd.label : row.kind === 'symbol' ? `${row.r.ticker} — ${row.r.name}` : `Open layout: ${row.m.name}`;
          const group = row.kind === 'cmd' ? row.cmd.group : row.kind === 'symbol' ? 'Symbol' : 'Layout';
          return (
            <div
              key={`${row.kind}-${i}`}
              id={`${listId}-${i}`}
              data-index={i}
              role="option"
              aria-selected={i === sel}
              onMouseEnter={() => setSel(i)}
              onClick={() => run(row)}
              className={cn('flex h-10 cursor-pointer items-center gap-2.5 rounded-sm px-3', i === sel && 'bg-hover')}
            >
              <span className="flex w-7 justify-center text-muted">{row.kind === 'cmd' ? row.cmd.icon : row.kind === 'symbol' ? <IconSearch size={17} /> : <IconFolder size={17} />}</span>
              <span className="flex-1 truncate">
                <Highlight text={label} query={q} />
              </span>
              <span className="text-[13px] text-muted">{group}</span>
              {row.kind === 'cmd' && row.cmd.shortcut && <Kbd>{shortcutLabel(row.cmd.shortcut)}</Kbd>}
            </div>
          );
        })}
      </div>
    </Modal>
  );
}

export const SHORTCUTS: ReadonlyArray<{ group: string; items: Array<[string, string]> }> = [
  {
    group: 'General',
    items: [
      ['Ctrl+K', 'Quick search / command palette'],
      ['/', 'Symbol search'],
      ['Ctrl+I', 'Indicators'],
      ['Type a letter', 'Symbol search pre-filled'],
      ['Type a number', 'Change interval'],
      ['Ctrl+S', 'Save layout'],
      ['.', 'Open layout'],
      ['Ctrl+Z / Ctrl+Y', 'Undo / redo'],
      ['?', 'This cheat sheet'],
      ['Shift+F', 'Fullscreen'],
      ['Alt+S', 'Download snapshot'],
      ['Alt+A', 'Alerts'],
      ['Alt+W', 'Watchlist'],
      ['Space / Shift+→', 'Replay: play-pause / next bar'],
    ],
  },
  {
    group: 'Chart',
    items: [
      ['Wheel', 'Zoom (anchored to the live bar)'],
      ['Ctrl+Wheel', 'Zoom at the cursor'],
      ['Shift+Wheel', 'Scroll in time'],
      ['← →', 'Scroll'],
      ['↑ ↓ / + −', 'Zoom'],
      ['End', 'Go to live'],
      ['Home', 'Go to the first bar'],
      ['Alt+R', 'Reset chart view'],
      ['Alt+G', 'Go to date'],
      ['Alt+I', 'Invert price scale'],
      ['Double-click the chart', 'Hide / show all indicators'],
      ['Double-click an axis', 'Reset that axis'],
      ['Drag an axis', 'Scale that axis'],
    ],
  },
  {
    group: 'Drawing',
    items: [
      ['Alt+T', 'Trend line'],
      ['Alt+H', 'Horizontal line'],
      ['Alt+J', 'Horizontal ray'],
      ['Alt+V', 'Vertical line'],
      ['Alt+C', 'Cross line'],
      ['Alt+F', 'Fib retracement'],
      ['Alt+Shift+R', 'Rectangle'],
      ['Shift+drag', 'Quick measure'],
      ['Ctrl+drag', 'Box select drawings'],
      ['Shift while drawing', 'Snap angle to 45°'],
      ['Alt while drawing', 'Bypass the magnet'],
      ['Del', 'Delete selected drawings'],
      ['Ctrl+C / Ctrl+V / Ctrl+D', 'Copy, paste, clone drawings'],
      ['Double-click', 'Edit text / open settings'],
      ['Enter / Esc', 'Finish / cancel multi-point drawing'],
    ],
  },
];

export function ShortcutsDialog(): JSX.Element {
  const api = useTerminalApi();
  const open = useTerminal((s) => s.shortcutsOpen);
  return (
    <Modal open={open} onOpenChange={(o) => api.getState().setUi({ shortcutsOpen: o })} title="Keyboard shortcuts" wide>
      <div className="grid gap-6 overflow-y-auto p-4 md:grid-cols-2">
        {SHORTCUTS.map((g) => (
          <section key={g.group}>
            <h3 className="nv-label px-0">{g.group}</h3>
            <dl className="divide-y divide-line">
              {g.items.map(([k, d]) => (
                <div key={k} className="flex items-center justify-between py-1.5">
                  <dt className="text-muted">{d}</dt>
                  <dd>
                    <Kbd>{shortcutLabel(k)}</Kbd>
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </Modal>
  );
}

/** Pick a date (and time) in the chart's display zone and scroll there. */
export function GoToDateDialog({ displayZone }: { displayZone: string }): JSX.Element {
  const api = useTerminalApi();
  const open = useTerminal((s) => s.goToDateOpen);
  const today = new Date().toISOString().slice(0, 10);
  const [date, setDate] = useState(today);
  const [time, setTime] = useState('09:30');
  return (
    <Modal open={open} onOpenChange={(o) => api.getState().setUi({ goToDateOpen: o })} title="Go to date">
      <form
        className="flex flex-col gap-3 p-4"
        onSubmit={(e) => {
          e.preventDefault();
          const [y, m, d] = date.split('-').map(Number) as [number, number, number];
          const [hh, mm] = time.split(':').map(Number) as [number, number];
          const local = Date.UTC(y, m - 1, d, hh || 0, mm || 0);
          const utc = new TimeZoneResolver(displayZone).fromLocal(local);
          api.getState().requestDate(utc);
          api.getState().setUi({ goToDateOpen: false });
        }}
      >
        <div className="flex gap-2">
          <label className="flex flex-1 flex-col gap-1">
            <span className="text-muted">Date</span>
            <input type="date" className="nv-input" value={date} max={today} onChange={(e) => setDate(e.target.value)} required data-testid="goto-date" />
          </label>
          <label className="flex w-32 flex-col gap-1">
            <span className="text-muted">Time</span>
            <input type="time" className="nv-input" value={time} onChange={(e) => setTime(e.target.value)} />
          </label>
        </div>
        <div className="text-[14px] text-muted">Interpreted in {displayZone}.</div>
        <button type="submit" className="h-10 self-end rounded-sm bg-accent px-4 text-accent-fg">
          Go to date
        </button>
      </form>
    </Modal>
  );
}
