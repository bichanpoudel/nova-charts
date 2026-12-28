import { buildCommands, SHORTCUTS, type Command } from './commands';
import { paletteGroups, recentCommands, rememberCommand, type PaletteRow } from './palette';
import { TimeZoneResolver } from '@nova-charts/core';
import type { DataAdapter, SymbolSearchResult } from '@nova-charts/data';
import { useEffect, useId, useMemo, useRef, useState, type JSX } from 'react';
import { IconFolder, IconSearch } from './icons';
import { Highlight, Kbd, KeyHints, Modal } from './primitives';
import { cn, shortcutLabel } from './utils';
import type { LayoutMeta, LayoutStorage } from './state/storage';
import { useTerminal, useTerminalApi } from './state/store';


const PALETTE_HINTS = [
  { keys: ['↑', '↓'], label: 'move' },
  { keys: ['Enter'], label: 'run' },
  { keys: ['Esc'], label: 'close' },
];

export function CommandPalette({ adapter, storage, extraCommands }: { adapter: DataAdapter; storage: LayoutStorage; extraCommands?: Command[] }): JSX.Element {
  const api = useTerminalApi();
  const open = useTerminal((s) => s.paletteOpen);
  const [q, setQ] = useState('');
  /** Highlighted row by key, so results that arrive late do not move the highlight. null: the first row. */
  const [selKey, setSelKey] = useState<string | null>(null);
  const [symbols, setSymbols] = useState<SymbolSearchResult[]>([]);
  const [layouts, setLayouts] = useState<LayoutMeta[]>([]);
  const [recent, setRecent] = useState<string[]>([]);
  const listId = useId();
  const listRef = useRef<HTMLDivElement | null>(null);
  // Rebuilt on open: tools and scripts can be registered after the terminal mounts.
  const commands = useMemo(() => (open ? buildCommands(api, extraCommands) : []), [api, extraCommands, open]);

  useEffect(() => {
    if (!open) return;
    setQ('');
    setSelKey(null);
    setRecent(recentCommands());
    void storage.list().then(setLayouts);
  }, [open, storage]);
  /** The query the symbol results belong to. */
  const [symbolsFor, setSymbolsFor] = useState('');
  useEffect(() => {
    if (!open || q.trim().length < 1) {
      setSymbols([]);
      return;
    }
    let live = true;
    const done = (r: typeof symbols): void => {
      if (!live) return;
      setSymbols(r);
      setSymbolsFor(q);
    };
    // A failed search counts as answered, with nothing.
    const t = setTimeout(() => void adapter.searchSymbols(q, { limit: 6 }).then(done, () => done([])), 80);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [q, open, adapter]);

  const groups = useMemo(() => paletteGroups({ query: q, commands, symbols, layouts, recent }), [q, commands, symbols, layouts, recent]);
  const rows = useMemo(() => groups.flatMap((g) => g.rows), [groups]);
  const sel = Math.max(0, rows.findIndex((r) => r.key === selKey));
  const current = rows[sel];
  const move = (to: number): void => setSelKey(rows[Math.max(0, Math.min(rows.length - 1, to))]?.key ?? null);

  const run = (row: PaletteRow): void => {
    const st = api.getState();
    st.setUi({ paletteOpen: false });
    if (row.kind === 'cmd') {
      rememberCommand(row.cmd.id);
      row.cmd.run();
    } else if (row.kind === 'symbol') {
      st.updateChart({ symbol: row.r.symbol, compare: [] });
      st.pushRecentSymbol(row.r.symbol);
    } else void st.openLayout(row.m.id);
  };

  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    // Bring the heading into view with the first row.
    if (sel === 0) list.scrollTop = 0;
    else list.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [sel, groups]);

  return (
    <Modal open={open} onOpenChange={(o) => api.getState().setUi({ paletteOpen: o })} title="Quick search" className="h-[min(560px,76vh)]">
      <div className="relative shrink-0 border-b border-line">
        <IconSearch className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted" size={20} />
        <input
          autoFocus
          className="nv-search"
          placeholder="Command, symbol, indicator, interval or layout"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setSelKey(null);
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              move(sel + 1);
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              move(sel - 1);
            } else if (e.key === 'Enter') {
              e.preventDefault();
              if (current) run(current);
            }
          }}
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-activedescendant={current ? `${listId}-${sel}` : undefined}
          aria-label="Quick search"
          data-testid="palette-input"
        />
      </div>
      {rows.length === 0 && (!q.trim() || symbolsFor === q) && (
        <div className="flex flex-1 flex-col items-center justify-center gap-1 p-6 text-center" data-testid="palette-empty">
          <div role="status">
            <div className="font-medium">Nothing matches “{q.trim()}”</div>
            <div className="mt-1 text-[14px] text-muted">Try fewer letters, or part of a word such as “trend” or “log”.</div>
          </div>
          <button
            type="button"
            className="nv-btn mt-3"
            onClick={() => {
              api.getState().setUi({ paletteOpen: false });
              api.getState().openSearch('symbol', q.trim());
            }}
          >
            Look for it in symbol search
          </button>
        </div>
      )}
      <div ref={listRef} id={listId} role="listbox" aria-label="Quick search results" className={cn('min-h-0 flex-1 overflow-y-auto px-2 pb-2', rows.length === 0 && 'hidden')}>
        {groups.map((g) => (
          <div key={g.title} role="group" aria-label={g.title}>
            <div className="nv-label" aria-hidden="true">
              {g.title}
            </div>
            {g.rows.map((row) => {
              const on = row === current;
              return (
                <div
                  key={row.key}
                  id={`${listId}-${rows.indexOf(row)}`}
                  role="option"
                  aria-selected={on}
                  onMouseMove={() => on || setSelKey(row.key)}
                  onClick={() => run(row)}
                  className="nv-row"
                  data-testid="palette-row"
                  data-key={row.key}
                >
                  <span className="flex w-6 shrink-0 justify-center text-muted">{row.kind === 'cmd' ? row.cmd.icon : row.kind === 'symbol' ? <IconSearch size={18} /> : <IconFolder size={18} />}</span>
                  <span className="min-w-0 flex-1 truncate">
                    <Highlight text={row.label} query={q} />
                  </span>
                  {row.kind === 'symbol' && <span className="shrink-0 text-[13px] text-muted">{row.r.exchange}</span>}
                  {row.kind === 'cmd' && row.cmd.group === 'Add indicator' && <span className="shrink-0 text-[13px] text-muted">{row.cmd.keywords}</span>}
                  {row.kind === 'cmd' && row.cmd.shortcut && <Kbd>{shortcutLabel(row.cmd.shortcut)}</Kbd>}
                </div>
              );
            })}
          </div>
        ))}
      </div>
      <KeyHints hints={PALETTE_HINTS} />
    </Modal>
  );
}

export function ShortcutsDialog(): JSX.Element {
  const api = useTerminalApi();
  const open = useTerminal((s) => s.shortcutsOpen);
  return (
    <Modal open={open} onOpenChange={(o) => api.getState().setUi({ shortcutsOpen: o })} title="Keyboard shortcuts" wide>
      <div className="grid gap-x-10 gap-y-4 overflow-y-auto px-4 pb-4 pt-2 md:grid-cols-2" tabIndex={0} role="region" aria-label="Shortcut list">
        {SHORTCUTS.map((g) => (
          <section key={g.group}>
            <h3 className="nv-label px-0">{g.group}</h3>
            <dl className="divide-y divide-line">
              {g.items.map(([k, d]) => (
                <div key={k} className="flex items-center justify-between gap-4 py-1.5">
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
            <input type="date" autoFocus className="nv-input h-10" value={date} max={today} onChange={(e) => setDate(e.target.value)} required data-testid="goto-date" />
          </label>
          <label className="flex w-32 flex-col gap-1">
            <span className="text-muted">Time</span>
            <input type="time" className="nv-input h-10" value={time} onChange={(e) => setTime(e.target.value)} />
          </label>
        </div>
        <div className="text-[14px] text-muted">Time zone: {displayZone}</div>
        <button type="submit" className="nv-btn-primary self-end">
          Go to date
        </button>
      </form>
    </Modal>
  );
}
