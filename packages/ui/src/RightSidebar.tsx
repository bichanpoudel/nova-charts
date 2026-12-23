import type { DataAdapter, SymbolInfo, TimeEventKind } from '@nova-charts/data';
import { AlarmClock, CalendarDays, ScanSearch, ChevronsRight, HelpCircle, ListOrdered, SquareCode, Table2 } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { CONDITION_LABEL } from './alerts-logic';
import { chartRegistry } from './chart/registry';
import { EVENT_STYLE, formatEventDate, safeEventUrl, useSymbolEvents } from './chart/events-data';
import { IconPlus, IconTrash } from './icons';
import { Tip } from './primitives';
import { cn } from './utils';
import { activeChart, useTerminal, useTerminalApi } from './state/store';
import type { RightPanelId } from './state/types';
import { Watchlist } from './Watchlist';
import { DataWindowPanel, ScriptsPanel } from './sidebar/panels';
import { ChartAnalyzerPanel } from './sidebar/ChartAnalyzer';
import { PanelHeader } from './sidebar/PanelHeader';

const PANELS: ReadonlyArray<{ id: RightPanelId; label: string; shortcut?: string; icon: ReactNode }> = [
  { id: 'watchlist', label: 'Watchlist', shortcut: 'Alt+W', icon: <ListOrdered size={22} strokeWidth={1.5} aria-hidden /> },
  { id: 'alerts', label: 'Alerts', icon: <AlarmClock size={22} strokeWidth={1.5} aria-hidden /> },
  { id: 'data', label: 'Data window', icon: <Table2 size={22} strokeWidth={1.5} aria-hidden /> },
  { id: 'events', label: 'News and events', icon: <CalendarDays size={22} strokeWidth={1.5} aria-hidden /> },
  { id: 'analyzer', label: 'Chart Analyzer', icon: <ScanSearch size={22} strokeWidth={1.5} aria-hidden /> },
  { id: 'scripts', label: 'Papaya Script', icon: <SquareCode size={22} strokeWidth={1.5} aria-hidden /> },
];

function AlertsPanel(): JSX.Element {
  const api = useTerminalApi();
  const alerts = useTerminal((s) => s.prefs.alerts);
  const s = api.getState();
  const update = (id: string, patch: { active: boolean }): void => s.setPrefs({ alerts: api.getState().prefs.alerts.map((a) => (a.id === id ? { ...a, ...patch } : a)) });
  return (
    <section className="flex h-full min-h-0 flex-col" aria-label="Alerts" data-testid="alerts-panel">
      <PanelHeader title="Alerts">
        <Tip label="Create alert" shortcut="Alt+A">
          <button type="button" className="inline-flex h-9 w-9 items-center justify-center rounded-md hover:bg-hover" onClick={() => s.setUi({ alertDialog: {} })} aria-label="Create alert" data-testid="alerts-panel-add">
            <IconPlus size={20} />
          </button>
        </Tip>
      </PanelHeader>
      <ul className="nv-scroll min-h-0 flex-1 overflow-y-auto">
        {alerts.length === 0 && (
          <li className="flex flex-col items-center gap-3 px-6 py-10 text-center text-muted">
            No alerts yet.
            <button type="button" className="h-9 rounded-md border border-line px-3 text-fg hover:bg-hover" onClick={() => s.setUi({ alertDialog: {} })}>
              Create alert
            </button>
          </li>
        )}
        {[...alerts].reverse().map((a) => (
          <li key={a.id} className={cn('group flex items-center gap-3 border-b border-line px-3 py-2.5', !a.active && 'opacity-60')} data-testid="alerts-panel-row">
            <button
              type="button"
              role="switch"
              aria-checked={a.active}
              aria-label={a.active ? 'Pause alert' : 'Resume alert'}
              onClick={() => update(a.id, { active: !a.active })}
              className={cn('relative h-5 w-9 shrink-0 rounded-full', a.active ? 'bg-accent' : 'border border-line bg-hover')}
            >
              <span className={cn('absolute top-0.5 h-4 w-4 rounded-full bg-bg transition-[left]', a.active ? 'left-[18px]' : 'left-0.5')} />
            </button>
            <button type="button" className="min-w-0 flex-1 text-left" onClick={() => s.updateChart({ symbol: a.symbol })}>
              <div className="truncate font-medium">{a.symbol.split(':').pop()}</div>
              <div className="truncate text-[13px] text-muted">
                {CONDITION_LABEL[a.condition]} {a.price}
                {a.message ? ` · ${a.message}` : ''}
              </div>
            </button>
            <button type="button" className="inline-flex h-8 w-8 items-center justify-center rounded-md nv-reveal text-muted opacity-0 hover:bg-hover hover:text-down focus-visible:opacity-100 group-hover:opacity-100" aria-label="Delete alert" onClick={() => s.setPrefs({ alerts: api.getState().prefs.alerts.filter((x) => x.id !== a.id) })}>
              <IconTrash size={17} />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

const FILTERS: ReadonlyArray<{ id: 'all' | 'corporate' | 'news'; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'corporate', label: 'Corporate' },
  { id: 'news', label: 'News' },
];

function EventsPanel({ adapter }: { adapter: DataAdapter }): JSX.Element {
  const api = useTerminalApi();
  const slot = useTerminal(activeChart);
  const [info, setInfo] = useState<SymbolInfo | null>(null);
  const [filter, setFilter] = useState<'all' | 'corporate' | 'news'>('all');
  useEffect(() => {
    let live = true;
    void adapter.resolveSymbol(slot.symbol).then(
      (i) => live && setInfo(i),
      () => live && setInfo(null),
    );
    return () => {
      live = false;
    };
  }, [adapter, slot.symbol]);
  const events = useSymbolEvents(adapter, info);
  const list = useMemo(() => {
    const now = Date.now();
    const keep = (k: TimeEventKind): boolean => filter === 'all' || (filter === 'news' ? k === 'news' : k !== 'news');
    return events.filter((e) => keep(e.kind) && e.time <= now + 120 * 86_400_000).slice(-200).reverse();
  }, [events, filter]);
  const go = (t: number): void => {
    const c = chartRegistry.get(activeChart(api.getState()).id);
    c?.timeScale().scrollToTime(t);
  };
  return (
    <section className="flex h-full min-h-0 flex-col" aria-label="News and events" data-testid="events-panel">
      <PanelHeader title={`News and events · ${slot.symbol.split(':').pop()}`} />
      <div className="flex gap-1 border-b border-line px-3 py-2" role="tablist" aria-label="Event filter">
        {FILTERS.map((f) => (
          <button key={f.id} type="button" role="tab" aria-selected={filter === f.id} onClick={() => setFilter(f.id)} className={cn('h-8 rounded-full border px-3 text-[13px]', filter === f.id ? 'border-accent bg-accent/15 text-fg' : 'border-line text-muted hover:text-fg')}>
            {f.label}
          </button>
        ))}
      </div>
      <ul className="nv-scroll min-h-0 flex-1 overflow-y-auto">
        {!adapter.getEvents && <li className="px-6 py-10 text-center text-muted">This data source does not provide events.</li>}
        {adapter.getEvents && list.length === 0 && <li className="px-6 py-10 text-center text-muted">No events for this symbol.</li>}
        {list.map((e, i) => {
          const st = EVENT_STYLE[e.kind] ?? EVENT_STYLE.custom;
          const url = safeEventUrl(e.url);
          return (
            <li key={`${e.time}-${i}`} className="border-b border-line">
              <button type="button" className="flex w-full gap-3 px-3 py-2.5 text-left hover:bg-hover" onClick={() => go(e.time)} data-testid="events-panel-row">
                <span className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-[1.5px] text-[11px] font-bold" style={{ borderColor: st.color, color: st.color }} aria-hidden="true">
                  {st.letter}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[13px] text-muted">
                    {formatEventDate(e.time)} · {st.label}
                    {e.time > Date.now() ? ' · upcoming' : ''}
                  </span>
                  <span className="block leading-6">{e.title}</span>
                  {e.source && <span className="block text-[13px] text-muted">{e.source}</span>}
                </span>
              </button>
              {url && (
                <a className="block px-12 pb-2 text-[13px] text-accent hover:underline" href={url} target="_blank" rel="noopener noreferrer">
                  Read more
                </a>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Right sidebar: an icon rail with panels (watchlist, alerts, object tree, news and events). */
export function RightSidebar({ adapter }: { adapter: DataAdapter }): JSX.Element | null {
  const api = useTerminalApi();
  const open = useTerminal((s) => s.prefs.rightSidebar);
  const panel = useTerminal((s) => s.prefs.rightPanel);
  const alertCount = useTerminal((s) => s.prefs.alerts.filter((a) => a.active).length);
  const compact = useTerminal((s) => s.compact);
  const overlay = useTerminal((s) => s.overlay);
  if (compact ? overlay !== 'panels' : !open) return null;
  const s = api.getState();
  return (
    <div className={compact ? 'absolute inset-0 z-20 flex bg-surface' : 'contents'}>
      {panel && (
        <aside className={cn('flex flex-col border-line bg-surface', compact ? 'min-w-0 flex-1' : 'w-[320px] shrink-0 border-l')} aria-label="Sidebar panel" data-testid="right-panel" data-panel={panel}>
          {panel === 'watchlist' && <Watchlist adapter={adapter} />}
          {panel === 'alerts' && <AlertsPanel />}
          {panel === 'events' && <EventsPanel adapter={adapter} />}
          {panel === 'data' && <DataWindowPanel />}
          {panel === 'scripts' && <ScriptsPanel />}
          {panel === 'analyzer' && <ChartAnalyzerPanel />}
        </aside>
      )}
      <nav aria-label="Sidebar" className="flex w-[52px] shrink-0 flex-col items-center gap-1 border-l border-line bg-surface py-2" data-testid="right-rail">
        {PANELS.map((p) => (
          <Tip key={p.id} label={p.label} shortcut={p.shortcut} side="left">
            <button
              type="button"
              aria-label={p.label}
              aria-pressed={panel === p.id}
              onClick={() => s.togglePanel(p.id)}
              className={cn('relative inline-flex h-10 w-10 items-center justify-center rounded-md transition-colors hover:bg-hover', panel === p.id ? 'bg-accent/15 text-accent' : 'text-fg')}
              data-testid={`rail-${p.id}`}
            >
              {p.icon}
              {p.id === 'alerts' && alertCount > 0 && <span className="absolute right-1 top-1 min-w-4 rounded-full bg-accent px-1 text-[10px] font-semibold leading-4 text-accent-fg">{alertCount}</span>}
            </button>
          </Tip>
        ))}
        <div className="flex-1" />
        <Tip label="Hide sidebar" side="left">
          <button type="button" aria-label="Hide sidebar" className="inline-flex h-9 w-11 items-center justify-center rounded-md text-muted hover:bg-hover hover:text-fg" onClick={() => (compact ? s.closePanel() : s.setPrefs({ rightSidebar: false }))} data-testid="hide-right-sidebar">
            <ChevronsRight size={20} strokeWidth={1.4} aria-hidden />
          </button>
        </Tip>
        <Tip label="Keyboard shortcuts and help" shortcut="?" side="left">
          <button type="button" aria-label="Keyboard shortcuts and help" className="inline-flex h-10 w-10 items-center justify-center rounded-md text-muted hover:bg-hover hover:text-fg" onClick={() => s.setUi({ shortcutsOpen: true })}>
            <HelpCircle size={22} strokeWidth={1.5} aria-hidden />
          </button>
        </Tip>
      </nav>
    </div>
  );
}
