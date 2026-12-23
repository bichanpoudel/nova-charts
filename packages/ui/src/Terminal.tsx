import { BRAND } from '@nova-charts/core';
import type { DataAdapter, SymbolInfo } from '@nova-charts/data';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { StoreApi } from 'zustand';
import { BottomBar } from './BottomBar';
import { resolveDisplayZone } from './time-zone';

import { ErrorBoundary } from './ErrorBoundary';
import { PhoneBar } from './PhoneBar';
import { ChartView } from './chart/ChartView';
import { chartRegistry, drawingRegistry } from './chart/registry';
import { CommandPalette, GoToDateDialog, ShortcutsDialog } from './dialogs';
import { type Command } from './commands';

import { Tip, TooltipProvider } from './primitives';
import { cn } from './utils';

import { LocalLayoutStorage, type LayoutStorage } from './state/storage';
import { activeChart, createTerminalStore, gridShape, restoreLastLayout, StoreContext, useTerminal, useTerminalApi, type TerminalState } from './state/store';
import { applyUiTokens } from './tokens-css';
import { applyColorTheme } from './color-themes';
import { IntervalTypeBox } from './topbar/IntervalMenu';
import { OpenLayoutDialog } from './topbar/LayoutMenus';
import { layoutThumbnail } from './topbar/thumbnail';

import { snapshotCanvas } from './topbar/snapshot';

import { SymbolSearchDialog } from './topbar/SymbolSearch';
import { TopBar } from './TopBar';
import { allTools } from '@nova-charts/drawings';
import { DrawingSettingsDialog } from './drawings/DrawingSettings';
import { FavoritesBar, LeftToolbar } from './drawings/LeftToolbar';
import { toolShortcut } from './drawings/tool-shortcut';

import { IndicatorSettingsDialog, IndicatorsDialog } from './indicators/IndicatorDialogs';
import { useScriptRegistry } from './indicators/scripts';
import { AppDialogHost } from './AppDialog';
import { BrandMark, IconChevronRight } from './icons';
import { RightSidebar } from './RightSidebar';
import { isSafeSymbol, isValidInterval } from './state/sanitize';
import { ChartSettingsDialog } from './ChartSettings';
import { AlertEngine, AlertsDialog } from './alerts';
import { PapayaEditor } from './indicators/PapayaEditor';

export interface TerminalProps {
  adapter: DataAdapter;
  /** Layout persistence. Defaults to localStorage. */
  storage?: LayoutStorage;
  /** Brand slot at the left of the top bar. `null` hides it. Defaults to the configured product name. */
  brand?: ReactNode;
  /** Initial symbol/interval when no layout is restored (deep links override). */
  initialSymbol?: string;
  initialInterval?: string;
  /** Read `?symbol=&interval=&layout=` from the URL. Default true. */
  deepLinks?: boolean;
  /**
   * Small "Nova Charts · open source" link inside each chart (bottom left). Default true;
   * the MIT licence does not require it, so set false to remove it.
   */
  attribution?: boolean;
  /** Extra commands for the command palette. */
  commands?: Command[];
  /** Access to the terminal store (automation, embedding). */
  onReady?: (api: StoreApi<TerminalState>) => void;
  className?: string;
}

/** Below this width the rails close and open over the chart instead of beside it. */
const PHONE_WIDTH = 640;

function isTyping(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  if (!el) return false;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
}

function Shell({ adapter, storage, brand, commands, attribution = true }: { adapter: DataAdapter; storage: LayoutStorage; brand: ReactNode; commands?: Command[]; attribution?: boolean }): JSX.Element {
  useScriptRegistry();
  const api = useTerminalApi();
  const layout = useTerminal((s) => s.layout);
  const theme = useTerminal((s) => s.prefs.theme);
  const leftToolbar = useTerminal((s) => s.prefs.leftToolbar);
  const rightSidebar = useTerminal((s) => s.prefs.rightSidebar);
  const clockZone = useTerminal((s) => s.prefs.clockZone);
  const toast = useTerminal((s) => s.toast);
  const compact = useTerminal((s) => s.compact);
  const overlay = useTerminal((s) => s.overlay);
  const chart = useTerminal(activeChart);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [info, setInfo] = useState<SymbolInfo | null>(null);

  // Measure the terminal itself, not the window: it may be embedded in a narrow column.
  useLayoutEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const sync = (w: number): void => {
      const next = w > 0 && w < PHONE_WIDTH;
      if (next !== api.getState().compact) api.getState().setUi({ compact: next, overlay: null });
    };
    sync(el.clientWidth);
    const ro = new ResizeObserver(([e]) => e && sync(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, [api]);

  const colorTheme = useTerminal((s) => s.prefs.colorTheme);
  useLayoutEffect(() => {
    applyUiTokens(theme);
    applyColorTheme(theme, colorTheme);
  }, [theme, colorTheme]);

  useEffect(() => {
    let alive = true;
    adapter.resolveSymbol(chart.symbol).then(
      (i) => alive && setInfo(i),
      () => alive && setInfo(null),
    );
    return () => {
      alive = false;
    };
  }, [adapter, chart.symbol]);

  const toggleFullscreen = useCallback(() => {
    const el = rootRef.current;
    if (!el) return;
    if (document.fullscreenElement) void document.exitFullscreen();
    else if (el.requestFullscreen) void el.requestFullscreen().catch(() => setFullscreen((f) => !f));
    else setFullscreen((f) => !f);
  }, []);
  useEffect(() => {
    const on = (): void => setFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', on);
    return () => document.removeEventListener('fullscreenchange', on);
  }, []);

  // Global keyboard shortcuts.
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const s = api.getState();
      const mod = e.ctrlKey || e.metaKey;
      const dialogOpen = s.search.open || s.paletteOpen || s.shortcutsOpen || s.goToDateOpen || s.layoutsOpen || s.intervalBox !== null || !!document.querySelector('[role="dialog"],[role="menu"]');
      if (mod && (e.key === 'k' || e.key === 'K')) {
        e.preventDefault();
        s.setUi({ paletteOpen: !s.paletteOpen });
        return;
      }
      if (mod && !e.altKey && !e.shiftKey && e.code === 'KeyI' && !isTyping(e.target)) {
        e.preventDefault();
        s.setUi({ indicatorsOpen: !s.indicatorsOpen });
        return;
      }
      // Keys typed before the interval box took focus belong to it.
      if (s.intervalBox !== null && !isTyping(e.target) && /^[0-9a-zA-Z]$/.test(e.key) && !mod && !e.altKey) {
        e.preventDefault();
        s.setUi({ intervalBox: s.intervalBox + e.key });
        return;
      }
      if (dialogOpen || isTyping(e.target)) return;
      const chartId = activeChart(s).id;
      // Drawing edits work wherever focus is (e.g. after clicking the floating toolbar).
      const mgr = drawingRegistry.get(chartId);
      if (mgr && !(e.target as HTMLElement)?.closest?.('.nova-chart')) {
        const sel = mgr.getSelection();
        // Esc cancels an armed tool even when focus is on a rail button.
        if (e.key === 'Escape' && (s.armedAction || s.activeTool)) {
          mgr.setTool(null);
          s.setActiveTool(null);
          return;
        }
        if ((e.key === 'Delete' || e.key === 'Backspace') && sel.length) {
          e.preventDefault();
          mgr.remove(sel);
          return;
        }
        if (mod && e.key.toLowerCase() === 'c' && sel.length) {
          mgr.copy();
          return;
        }
        if (mod && e.key.toLowerCase() === 'd' && sel.length) {
          e.preventDefault();
          mgr.duplicate();
          return;
        }
        if (mod && e.key.toLowerCase() === 'v') {
          mgr.paste();
          return;
        }
      }
      // Drawing tool shortcuts (Alt+T trend line, Alt+H horizontal …), user-editable.
      if (e.altKey && !mod) {
        const combo = `Alt+${e.shiftKey ? 'Shift+' : ''}${e.code.replace(/^Key|^Digit/, '')}`;
        const tool = allTools().find((t) => toolShortcut(t, s.prefs.toolShortcuts) === combo);
        if (tool) {
          e.preventDefault();
          s.setActiveTool(tool.mode === 'cursor' ? null : tool.type);
          s.setPrefs({ lastTool: { ...s.prefs.lastTool, [tool.category]: tool.type } });
          return;
        }
      }
      if (mod && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void s.save(layoutThumbnail(chartId)).then((ok) => ok && s.notify('Layout saved', 'success'));
      } else if (mod && !e.shiftKey && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        s.undo();
      } else if (mod && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))) {
        e.preventDefault();
        s.redo();
      } else if (mod) {
        return;
      } else if (e.shiftKey && e.key === 'F') {
        e.preventDefault();
        toggleFullscreen();
      } else if (e.altKey && e.code === 'KeyS') {
        e.preventDefault();
        const c = snapshotCanvas(s.layout.charts.map((x) => x.id), s.prefs.snapshotIncludeDrawings);
        if (c) {
          const a = document.createElement('a');
          a.download = `${BRAND.storagePrefix}-snapshot.png`;
          a.href = c.toDataURL('image/png');
          a.click();
        }
      } else if (e.altKey && e.code === 'KeyW') {
        e.preventDefault();
        s.togglePanel('watchlist');
      } else if (e.altKey && e.code === 'KeyA') {
        e.preventDefault();
        s.setUi({ alertDialog: {} });
      } else if (s.replay?.phase === 'on' && e.code === 'Space') {
        e.preventDefault();
        s.setReplay({ playing: !s.replay.playing });
      } else if (s.replay?.phase === 'on' && e.shiftKey && e.key === 'ArrowRight') {
        e.preventDefault();
        s.setReplay({ index: s.replay.index + 1, playing: false });
      } else if (e.altKey && e.code === 'KeyG') {
        e.preventDefault();
        s.setUi({ goToDateOpen: true });
      } else if (e.altKey && e.code === 'KeyI') {
        e.preventDefault();
        s.updateChart({ inverted: !activeChart(s).inverted });
      } else if (e.altKey && e.code === 'KeyR') {
        // The focused chart handles Alt+R itself; this covers focus elsewhere.
        if (!(e.target as HTMLElement)?.closest?.('.nova-chart')) {
          e.preventDefault();
          chartRegistry.get(chartId)?.resetScales();
        }
      } else if (e.altKey) {
        return;
      } else if (e.key === '/') {
        e.preventDefault();
        s.openSearch('symbol');
      } else if (e.key === '?') {
        e.preventDefault();
        s.setUi({ shortcutsOpen: true });
      } else if (e.key === '.') {
        e.preventDefault();
        s.setUi({ layoutsOpen: true });
      } else if (/^[a-zA-Z]$/.test(e.key) && !e.shiftKey) {
        e.preventDefault();
        s.openSearch('symbol', e.key.toUpperCase());
      } else if (/^[0-9]$/.test(e.key)) {
        e.preventDefault();
        s.setUi({ intervalBox: e.key });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [api, toggleFullscreen]);

  const { rows, cols } = gridShape(layout.grid);
  const displayZone = clockZone === 'local' ? Intl.DateTimeFormat().resolvedOptions().timeZone : resolveDisplayZone(clockZone, info);

  return (
    <div ref={rootRef} className={cn('nv-terminal flex h-full min-h-0 flex-col bg-bg text-fg', fullscreen && 'fixed inset-0 z-40')} data-testid="terminal">
      <TopBar brand={brand} storage={storage} fullscreen={fullscreen} onToggleFullscreen={toggleFullscreen} />
      <div className="relative flex min-h-0 flex-1">
        {(compact ? overlay === 'tools' : leftToolbar) && <LeftToolbar />}
        <div className="relative flex min-h-0 min-w-0 flex-1">
        <main
          className="grid min-h-0 min-w-0 flex-1 gap-px bg-line"
          style={{ gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))`, gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
          aria-label="Charts"
        >
          {layout.charts.map((c, i) => (
            <ErrorBoundary key={c.id} name="This chart">
              <ChartView slot={c} index={i} active={i === layout.active} showFrame={layout.charts.length > 1} adapter={adapter} theme={theme} attribution={attribution && i === 0} />
            </ErrorBoundary>
          ))}
        </main>
        {/* Tab on the chart's left edge that hides or shows the drawing toolbar. */}
        {!compact && <Tip label={leftToolbar ? 'Hide drawings toolbar' : 'Show drawings toolbar'} side="right">
          <button
            type="button"
            onClick={() => api.getState().setPrefs({ leftToolbar: !leftToolbar })}
            aria-label={leftToolbar ? 'Hide drawings toolbar' : 'Show drawings toolbar'}
            aria-pressed={leftToolbar}
            className="group absolute bottom-[42px] left-0 z-[5] h-9 w-6 text-muted hover:text-fg"
            data-testid="toggle-left-toolbar"
          >
            {/* The tab looks 16px wide; the button around it is a full 24px target. */}
            <span className="flex h-full w-4 items-center justify-center rounded-r-md border border-l-0 border-line bg-surface/90 group-hover:bg-hover">
              <IconChevronRight size={12} className={leftToolbar ? 'rotate-180' : ''} />
            </span>
          </button>
        </Tip>}
        {/* Matching tab on the right edge brings the sidebar back once hidden. */}
        {!compact && !rightSidebar && (
          <Tip label="Show sidebar" side="left">
            <button
              type="button"
              onClick={() => api.getState().setPrefs({ rightSidebar: true })}
              aria-label="Show sidebar"
              className="group absolute bottom-[42px] right-0 z-[5] flex h-9 w-6 justify-end text-muted hover:text-fg"
              data-testid="toggle-right-sidebar"
            >
              <span className="flex h-full w-4 items-center justify-center rounded-l-md border border-r-0 border-line bg-surface/90 group-hover:bg-hover">
                <IconChevronRight size={12} className="rotate-180" />
              </span>
            </button>
          </Tip>
        )}
        </div>
        <ErrorBoundary name="The sidebar">
          <RightSidebar adapter={adapter} />
        </ErrorBoundary>
      </div>
      <ErrorBoundary name="The script editor">
        <PapayaEditor />
      </ErrorBoundary>
      <FavoritesBar />
      <DrawingSettingsDialog />
      <IndicatorsDialog />
      <IndicatorSettingsDialog />
      <AppDialogHost />
      <ChartSettingsDialog />
      <AlertsDialog />
      <AlertEngine adapter={adapter} />
      <BottomBar info={info} />
      {compact && <PhoneBar />}
      <SymbolSearchDialog adapter={adapter} />
      <CommandPalette adapter={adapter} storage={storage} {...(commands ? { extraCommands: commands } : {})} />
      <ShortcutsDialog />
      <GoToDateDialog displayZone={displayZone} />
      <OpenLayoutDialog storage={storage} />
      <IntervalTypeBox />
      <div aria-live="polite" className={cn('pointer-events-none fixed right-4 z-[80] max-w-[calc(100vw-32px)]', compact ? 'bottom-28' : 'bottom-12')}>
        {toast && (
          <div
            role="status"
            data-testid="toast"
            className={cn('rounded-md border bg-raised px-3 py-2 text-[15px] shadow-lg', toast.kind === 'error' ? 'border-down' : toast.kind === 'success' ? 'border-up' : 'border-line')}
          >
            {toast.text}
          </div>
        )}
      </div>
    </div>
  );
}

/** The complete trading terminal: top bar, chart grid, bottom bar and dialogs. */
export function Terminal({ adapter, storage, brand, initialSymbol, initialInterval, deepLinks = true, commands, onReady, className, attribution = true }: TerminalProps): JSX.Element {
  const [store] = useState(() => {
    const st = storage ?? new LocalLayoutStorage();
    const params = deepLinks && typeof location !== 'undefined' ? new URLSearchParams(location.search) : null;
    // URL parameters are untrusted: ignore anything that is not a plausible symbol / interval.
    const qs = params?.get('symbol');
    const qi = params?.get('interval');
    const symbol = isSafeSymbol(qs) ? qs : initialSymbol;
    const interval = isValidInterval(qi) ? qi : initialInterval;
    return {
      storage: st,
      api: createTerminalStore(st, { ...(symbol ? { symbol } : {}), ...(interval ? { interval } : {}) }),
      params,
    };
  });
  const [ready, setReady] = useState(false);

  useEffect(() => {
    void (async () => {
      const { params, api, storage: st } = store;
      const lid = params?.get('layout');
      const layoutId = lid && /^[A-Za-z0-9_-]{1,64}$/.test(lid) ? lid : null;
      if (layoutId) await api.getState().openLayout(layoutId);
      else if (await restoreLastLayout(api, st)) {
        // Deep-linked symbol/interval apply to the restored layout's active chart (not an undo step).
        const sym = isSafeSymbol(params?.get('symbol')) ? params?.get('symbol') : null;
        const iv = isValidInterval(params?.get('interval')) ? params?.get('interval') : null;
        if (sym || iv) {
          const s = api.getState();
          const charts = s.layout.charts.map((c, i) => (i === s.layout.active ? { ...c, ...(sym ? { symbol: sym } : {}), ...(iv ? { interval: iv } : {}) } : c));
          api.setState({ layout: { ...s.layout, charts } });
        }
      }
      setReady(true);
      onReady?.(api);
    })();
    // Runs once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <StoreContext.Provider value={store.api}>
      <TooltipProvider delayDuration={350} skipDelayDuration={150}>
        <div className={cn('h-full', className)}>
          {ready ? <Shell adapter={adapter} storage={store.storage} attribution={attribution} brand={brand === undefined ? <span role="img" className="flex items-center px-1" title={BRAND.name} aria-label={BRAND.name}><BrandMark size={28} /></span> : brand} {...(commands ? { commands } : {})} /> : null}
        </div>
      </TooltipProvider>
    </StoreContext.Provider>
  );
}
