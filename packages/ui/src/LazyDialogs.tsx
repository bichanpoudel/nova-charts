import type { DataAdapter, SymbolInfo } from '@nova-charts/data';
import { useState, type JSX } from 'react';
import type { Command } from './commands';
import { LazyDialog, LazyPanel } from './lazy/LazyView';
import { parts } from './lazy/parts';
import { useTerminal, useTerminalApi } from './state/store';
import type { LayoutStorage } from './state/storage';
import { resolveDisplayZone } from './time-zone';

const NO_PROPS = {};

/** Dialogs that are downloaded when first opened (or while the browser is idle, whichever comes first). */
export function LazyDialogs({ adapter, storage, info, commands }: { adapter: DataAdapter; storage: LayoutStorage; info: SymbolInfo | null; commands?: Command[] }): JSX.Element {
  const api = useTerminalApi();
  const setUi = api.getState().setUi;
  const search = useTerminal((s) => s.search.open);
  const palette = useTerminal((s) => s.paletteOpen);
  const shortcuts = useTerminal((s) => s.shortcutsOpen);
  const goToDate = useTerminal((s) => s.goToDateOpen);
  const indicators = useTerminal((s) => s.indicatorsOpen);
  const indicatorSettings = useTerminal((s) => s.indicatorSettings !== null);
  const drawingSettings = useTerminal((s) => s.drawingSettings !== null);
  const settings = useTerminal((s) => s.settingsOpen);
  const alerts = useTerminal((s) => s.alertDialog !== null);
  const clockZone = useTerminal((s) => s.prefs.clockZone);
  const displayZone = clockZone === 'local' ? Intl.DateTimeFormat().resolvedOptions().timeZone : resolveDisplayZone(clockZone, info);
  return (
    <>
      <LazyDialog name="Drawing settings" part={parts.drawingSettings} open={drawingSettings} onClose={() => setUi({ drawingSettings: null })} with={NO_PROPS} />
      <LazyDialog name="Indicators" part={parts.indicators} open={indicators} onClose={() => setUi({ indicatorsOpen: false })} with={NO_PROPS} />
      <LazyDialog name="Indicator settings" part={parts.indicatorSettings} open={indicatorSettings} onClose={() => setUi({ indicatorSettings: null })} with={NO_PROPS} />
      <LazyDialog name="Chart settings" part={parts.chartSettings} open={settings} onClose={() => setUi({ settingsOpen: false })} with={NO_PROPS} />
      <LazyDialog name="Alerts" part={parts.alerts} open={alerts} onClose={() => setUi({ alertDialog: null })} with={NO_PROPS} />
      <LazyDialog
        name="Symbol search"
        part={parts.symbolSearch}
        open={search}
        onClose={() => api.getState().closeSearch()}
        onType={(edit) => {
          const { mode, initial } = api.getState().search;
          api.getState().openSearch(mode, edit(initial));
        }}
        with={{ adapter }}
      />
      <LazyDialog name="Quick search" part={parts.palette} open={palette} onClose={() => setUi({ paletteOpen: false })} with={{ adapter, storage, ...(commands ? { extraCommands: commands } : {}) }} />
      <LazyDialog name="Keyboard shortcuts" part={parts.shortcuts} open={shortcuts} onClose={() => setUi({ shortcutsOpen: false })} with={NO_PROPS} />
      <LazyDialog name="Go to date" part={parts.goToDate} open={goToDate} onClose={() => setUi({ goToDateOpen: false })} with={{ displayZone }} />
    </>
  );
}

/** Script editor docked under the charts; mounted from its first opening on, so the draft survives closing it. */
export function LazyEditor(): JSX.Element | null {
  const api = useTerminalApi();
  const open = useTerminal((s) => s.editorOpen);
  const height = useTerminal((s) => (s.editorOpen ? s.prefs.editorHeight : 0));
  const [used, setUsed] = useState(open);
  if (open && !used) setUsed(true);
  if (!used) return null;
  // The empty box has the editor's height: the charts resize once, not again when it arrives.
  return <LazyPanel name="The script editor" part={parts.editor} with={NO_PROPS} fallback={open ? <div className="shrink-0 border-t border-line bg-surface" style={{ height }} /> : null} onClose={() => api.getState().setUi({ editorOpen: false })} />;
}
