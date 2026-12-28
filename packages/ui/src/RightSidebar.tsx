import type { DataAdapter } from '@nova-charts/data';
import { AlarmClock, CalendarDays, ScanSearch, ChevronsRight, HelpCircle, ListOrdered, SquareCode, Table2 } from 'lucide-react';
import type { ReactNode, JSX } from 'react';
import { LazyPanel } from './lazy/LazyView';
import { parts } from './lazy/parts';
import { Tip } from './primitives';
import { cn } from './utils';
import { useTerminal, useTerminalApi } from './state/store';
import type { RightPanelId } from './state/types';

const NO_PROPS = {};

const PANELS: ReadonlyArray<{ id: RightPanelId; label: string; shortcut?: string; icon: ReactNode }> = [
  { id: 'watchlist', label: 'Watchlist', shortcut: 'Alt+W', icon: <ListOrdered size={22} strokeWidth={1.5} aria-hidden /> },
  { id: 'alerts', label: 'Alerts', icon: <AlarmClock size={22} strokeWidth={1.5} aria-hidden /> },
  { id: 'data', label: 'Data window', icon: <Table2 size={22} strokeWidth={1.5} aria-hidden /> },
  { id: 'events', label: 'News and events', icon: <CalendarDays size={22} strokeWidth={1.5} aria-hidden /> },
  { id: 'analyzer', label: 'Chart Analyzer', icon: <ScanSearch size={22} strokeWidth={1.5} aria-hidden /> },
  { id: 'scripts', label: 'Papaya Script', icon: <SquareCode size={22} strokeWidth={1.5} aria-hidden /> },
];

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
          {panel === 'watchlist' && <LazyPanel name="Watchlist" part={parts.watchlist} with={{ adapter }} onClose={s.closePanel} />}
          {panel === 'alerts' && <LazyPanel name="Alerts" part={parts.alertsPanel} with={NO_PROPS} onClose={s.closePanel} />}
          {panel === 'events' && <LazyPanel name="News and events" part={parts.eventsPanel} with={{ adapter }} onClose={s.closePanel} />}
          {panel === 'data' && <LazyPanel name="Data window" part={parts.dataPanel} with={NO_PROPS} onClose={s.closePanel} />}
          {panel === 'scripts' && <LazyPanel name="Papaya Script" part={parts.scriptsPanel} with={NO_PROPS} onClose={s.closePanel} />}
          {panel === 'analyzer' && <LazyPanel name="Chart Analyzer" part={parts.analyzerPanel} with={NO_PROPS} onClose={s.closePanel} />}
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
