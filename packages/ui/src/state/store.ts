import { BRAND } from '@nova-charts/core';
import { createContext, useContext } from 'react';
import { createStore, useStore, type StoreApi } from 'zustand';
import type { LayoutStorage } from './storage';
import { sanitizeLayout } from './sanitize';
import type { Drawing } from '@nova-charts/drawings';
import type { IndicatorInstance } from '@nova-charts/indicators';
import { distinctColors } from '../indicators/distinct-colors';
import type { ChartSlot, GridId, LayoutDoc, Notice, Prefs, RightPanelId, SaveStatus } from './types';

export const GRID_PRESETS: ReadonlyArray<{ id: GridId; label: string; rows: number; cols: number }> = [
  { id: '1', label: '1 chart', rows: 1, cols: 1 },
  { id: '2h', label: '2 charts side by side', rows: 1, cols: 2 },
  { id: '2v', label: '2 charts stacked', rows: 2, cols: 1 },
  { id: '3', label: '3 charts', rows: 1, cols: 3 },
  { id: '4', label: '4 charts', rows: 2, cols: 2 },
  { id: '6', label: '6 charts', rows: 2, cols: 3 },
  { id: '8', label: '8 charts', rows: 2, cols: 4 },
  { id: '16', label: '16 charts', rows: 4, cols: 4 },
];

export function gridShape(grid: GridId): { rows: number; cols: number } {
  const p = GRID_PRESETS.find((g) => g.id === grid);
  if (p) return { rows: p.rows, cols: p.cols };
  const m = /^custom:(\d+)x(\d+)$/.exec(grid);
  if (m) return { rows: Math.min(4, Math.max(1, +m[1]!)), cols: Math.min(4, Math.max(1, +m[2]!)) };
  return { rows: 1, cols: 1 };
}

let idSeq = 0;
export const newId = (p: string): string => `${p}${Date.now().toString(36)}${(idSeq++).toString(36)}`;

export function defaultChart(symbol = 'NOVX:BTCUSD', interval = '1h'): ChartSlot {
  return { id: newId('c'), symbol, interval, style: 'candles', scaleMode: 'normal', inverted: false, lockRatio: false, extendedHours: false, compare: [] };
}

export function newLayoutDoc(name = 'Untitled layout', chart?: Partial<ChartSlot>): LayoutDoc {
  return { version: 1, id: newId('l'), name, grid: '1', charts: [{ ...defaultChart(), ...chart }], active: 0, favorite: false, updatedAt: Date.now() };
}

export const DEFAULT_PREFS: Prefs = {
  theme: 'dark',
  colorTheme: 'blue',
  favIntervals: [],
  favStyles: ['candles', 'line', 'area'],
  recentSymbols: [],
  recentLayouts: [],
  autosave: true,
  clockZone: 'exchange',
  zoomAnchor: 'live',
  rightOffset: 8,
  snapshotIncludeDrawings: true,
  customIntervals: [],
  chartTemplates: [],
  magnet: 'off',
  stayInDrawingMode: false,
  lockDrawings: false,
  hideDrawings: false,
  favoriteTools: ['trend-line', 'horizontal-line', 'fib-retracement', 'rectangle', 'long-position', 'text'],
  favoritesBarVisible: false,
  lastTool: {},
  toolTemplates: {},
  toolShortcuts: {},
  recentEmoji: [],
  scripts: [],
  favoriteIndicators: [],
  indicatorTemplates: [],
  watchlist: [],
  rightSidebar: true,
  rightPanel: null,
  leftToolbar: true,
  alerts: [],
  alertSound: true,
  alertDesktop: false,
  editorHeight: 320,
  chart: { upColor: null, downColor: null, background: null, gridVertical: true, gridHorizontal: true, crosshair: 'free', fontSize: 13, showVolume: true, showPriceLine: true, showCountdown: true, showEvents: true },
};

const OLD_FAV_INTERVALS = '1m,5m,15m,1h,4h,1D';
const PREFS_KEY = `${BRAND.storagePrefix}:prefs`;
const LAST_LAYOUT_KEY = `${BRAND.storagePrefix}:last-layout`;

function loadPrefs(): Prefs {
  try {
    const saved = JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}') as Partial<Prefs>;
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return DEFAULT_PREFS;
    // The old default starred six intervals; treat an untouched list as the new empty default.
    if (Array.isArray(saved.favIntervals) && saved.favIntervals.join() === OLD_FAV_INTERVALS) delete saved.favIntervals;
    if ((saved.rightPanel as string | null) === 'objects') saved.rightPanel = null;
    return { ...DEFAULT_PREFS, ...saved, chart: { ...DEFAULT_PREFS.chart, ...(saved.chart ?? {}) }, scripts: Array.isArray(saved.scripts) ? saved.scripts : [], alerts: Array.isArray(saved.alerts) ? saved.alerts : [] };
  } catch {
    return DEFAULT_PREFS;
  }
}

export type SearchMode = 'symbol' | 'compare';
export type RangeId = '1D' | '5D' | '1M' | '3M' | '6M' | 'YTD' | '1Y' | '5Y' | 'All';

export interface TerminalState {
  layout: LayoutDoc;
  prefs: Prefs;
  saveStatus: SaveStatus;
  past: LayoutDoc[];
  future: LayoutDoc[];
  notices: Notice[];
  toast: Notice | null;
  // Transient UI.
  search: { open: boolean; mode: SearchMode; initial: string };
  paletteOpen: boolean;
  shortcutsOpen: boolean;
  goToDateOpen: boolean;
  layoutsOpen: boolean;
  intervalBox: string | null;
  /** Drawing tool armed on the active chart (null = cursor). */
  activeTool: string | null;
  /** One-shot rail action armed on the active chart (measure, zoom box). */
  armedAction: 'measure' | 'zoom' | null;
  /** Drawing whose settings dialog is open. */
  drawingSettings: { chartId: string; drawingId: string } | null;
  /** Indicators dialog open. */
  indicatorsOpen: boolean;
  /** Chart settings dialog open. */
  settingsOpen: boolean;
  /** Charts whose indicators are temporarily removed from the canvas (double-click). */
  indicatorsOff: Record<string, boolean>;
  toggleIndicatorsOff(chartId: string): void;
  /** Alerts dialog (optionally prefilled with a price). */
  alertDialog: { price?: number } | null;
  /** Bar replay on one chart: picking the start bar, then replaying up to `index`. */
  replay: { chartId: string; phase: 'pick' | 'on'; index: number; playing: boolean; speed: number } | null;
  setReplay(next: Partial<NonNullable<TerminalState['replay']>> | null): void;
  /** Papaya Script editor panel open, and the script it shows. */
  editorOpen: boolean;
  editorScriptId: string | null;
  /** Indicator whose settings dialog is open (on the active chart). */
  indicatorSettings: { chartId: string; indicatorId: string } | null;
  /** The terminal is phone-sized: the rails are closed and open over the chart. */
  compact: boolean;
  /** Rail open over the chart on phone-sized terminals. */
  overlay: 'tools' | 'panels' | null;
  rangeRequest: { chartId: string; range: RangeId; nonce: number } | null;
  dateRequest: { chartId: string; time: number; nonce: number } | null;

  // Layout editing (undoable).
  updateChart(patch: Partial<ChartSlot>, index?: number): void;
  setGrid(grid: GridId): void;
  setActive(index: number): void;
  rename(name: string): void;
  undo(): void;
  redo(): void;
  // Persistence.
  /** Resolves to false (after telling the user) when the storage refused the layout. */
  save(thumbnail?: string): Promise<boolean>;
  saveAs(name: string, thumbnail?: string): Promise<void>;
  copyLayout(): Promise<void>;
  newLayout(): void;
  openLayout(id: string): Promise<void>;
  deleteLayout(id: string): Promise<void>;
  toggleFavorite(id: string): Promise<void>;
  importLayout(json: string): void;
  exportLayout(): string;
  // Prefs and UI.
  setPrefs(patch: Partial<Prefs>): void;
  /** Open a right-sidebar panel (showing the sidebar), or collapse it to the rail when it is already open. */
  togglePanel(id: RightPanelId): void;
  /** Fold the open panel into the rail (on phones: close the sidebar). */
  closePanel(): void;
  pushRecentSymbol(symbol: string): void;
  notify(text: string, kind?: Notice['kind']): void;
  markNoticesRead(): void;
  openSearch(mode?: SearchMode, initial?: string): void;
  closeSearch(): void;
  setUi(patch: Partial<Pick<TerminalState, 'paletteOpen' | 'shortcutsOpen' | 'goToDateOpen' | 'layoutsOpen' | 'intervalBox' | 'drawingSettings' | 'indicatorsOpen' | 'indicatorSettings' | 'editorOpen' | 'editorScriptId' | 'settingsOpen' | 'alertDialog' | 'compact' | 'overlay'>>): void;
  /** Replace the drawings of a symbol (undoable). */
  setDrawings(symbol: string, drawings: Drawing[]): void;
  setActiveTool(type: string | null): void;
  setArmedAction(a: 'measure' | 'zoom' | null): void;
  /** Add an indicator to a chart (default: active). Returns its id. */
  addIndicator(type: string, inputs?: IndicatorInstance['inputs'], index?: number, source?: string): string;
  /** Save (create or update) a Papaya script; charts using it pick up the new source. */
  saveScript(script: { id?: string; name: string; source: string }): string;
  deleteScript(id: string): void;
  updateIndicator(id: string, patch: Partial<Omit<IndicatorInstance, 'id' | 'type'>>, index?: number): void;
  removeIndicator(id: string, index?: number): void;
  requestRange(range: RangeId): void;
  requestDate(time: number): void;
  /** The chart was moved away from its date range: stop marking it. */
  leaveRange(chartId: string): void;
}

const HISTORY_LIMIT = 100;

export function createTerminalStore(storage: LayoutStorage, initial?: Partial<ChartSlot>): StoreApi<TerminalState> {
  let autosaveTimer: ReturnType<typeof setTimeout> | null = null;
  let toastTimer: ReturnType<typeof setTimeout> | null = null;
  let noticeSeq = 0;
  /** Counts layout switches, so a slow load cannot replace a layout opened after it. */
  let openSeq = 0;

  return createStore<TerminalState>()((set, get) => {
    const commit = (next: LayoutDoc): void => {
      const { layout, past } = get();
      set({ layout: next, past: [...past.slice(-HISTORY_LIMIT + 1), layout], future: [], saveStatus: 'unsaved' });
      scheduleAutosave();
    };
    const scheduleAutosave = (): void => {
      if (!get().prefs.autosave) return;
      if (autosaveTimer) clearTimeout(autosaveTimer);
      autosaveTimer = setTimeout(() => {
        autosaveTimer = null;
        void get().save();
      }, 1200);
    };
    /** Save edits still waiting for the autosave timer, before another layout takes their place. */
    const flushAutosave = async (): Promise<void> => {
      if (!autosaveTimer) return;
      clearTimeout(autosaveTimer);
      autosaveTimer = null;
      await persist(get().layout);
    };
    const persist = async (doc: LayoutDoc): Promise<boolean> => {
      set({ saveStatus: 'saving' });
      try {
        await storage.save(doc);
      } catch {
        set({ saveStatus: 'unsaved' });
        get().notify('Layout not saved: storage is full or unavailable. Delete old layouts or export this one.', 'error');
        return false;
      }
      try {
        localStorage.setItem(LAST_LAYOUT_KEY, doc.id);
      } catch {
        // storage unavailable: layout still saved through the adapter
      }
      const prefs = get().prefs;
      const recent = [doc.id, ...prefs.recentLayouts.filter((x) => x !== doc.id)].slice(0, 8);
      get().setPrefs({ recentLayouts: recent });
      // Only mark saved when nothing changed while saving.
      if (get().layout.updatedAt === doc.updatedAt && get().layout.id === doc.id) set({ saveStatus: 'saved' });
      return true;
    };

    return {
      layout: newLayoutDoc('Untitled layout', initial),
      prefs: loadPrefs(),
      saveStatus: 'unsaved',
      past: [],
      future: [],
      notices: [],
      toast: null,
      search: { open: false, mode: 'symbol', initial: '' },
      paletteOpen: false,
      shortcutsOpen: false,
      goToDateOpen: false,
      layoutsOpen: false,
      intervalBox: null,
      activeTool: null,
      armedAction: null,
      drawingSettings: null,
      indicatorsOpen: false,
      editorOpen: false,
      settingsOpen: false,
      alertDialog: null,
      indicatorsOff: {},
      toggleIndicatorsOff(chartId) {
        const cur = get().indicatorsOff;
        set({ indicatorsOff: { ...cur, [chartId]: !cur[chartId] } });
      },
      replay: null,
      setReplay(next) {
        if (next === null) return set({ replay: null });
        const cur = get().replay;
        const chartId = next.chartId ?? cur?.chartId ?? activeChart(get()).id;
        set({ replay: { chartId, phase: 'pick', index: 0, playing: false, speed: 2, ...(cur && cur.chartId === chartId ? cur : {}), ...next } });
      },
      editorScriptId: null,
      indicatorSettings: null,
      compact: false,
      overlay: null,
      rangeRequest: null,
      dateRequest: null,

      updateChart(patch, index) {
        const { layout } = get();
        const i = index ?? layout.active;
        const cur = layout.charts[i];
        if (!cur) return;
        if (Object.entries(patch).every(([k, v]) => JSON.stringify(cur[k as keyof ChartSlot]) === JSON.stringify(v))) return;
        const charts = layout.charts.map((c, k) => (k === i ? { ...c, ...patch } : c));
        commit({ ...layout, charts, updatedAt: Date.now() });
      },
      setGrid(grid) {
        const { layout } = get();
        const { rows, cols } = gridShape(grid);
        const n = rows * cols;
        const base = layout.charts[layout.active] ?? defaultChart();
        const charts = layout.charts.slice(0, n);
        while (charts.length < n) charts.push({ ...base, id: newId('c'), compare: [] });
        commit({ ...layout, grid, charts, active: Math.min(layout.active, n - 1), updatedAt: Date.now() });
      },
      setActive(index) {
        const { layout } = get();
        if (index === layout.active || !layout.charts[index]) return;
        // Focus changes are not undoable steps.
        set({ layout: { ...layout, active: index } });
      },
      rename(name) {
        const n = name.trim();
        if (!n || n === get().layout.name) return;
        commit({ ...get().layout, name: n, updatedAt: Date.now() });
      },
      undo() {
        const { past, layout, future } = get();
        const prev = past[past.length - 1];
        if (!prev) return;
        set({ layout: { ...prev, updatedAt: Date.now() }, past: past.slice(0, -1), future: [layout, ...future], saveStatus: 'unsaved' });
        scheduleAutosave();
      },
      redo() {
        const { past, layout, future } = get();
        const next = future[0];
        if (!next) return;
        set({ layout: { ...next, updatedAt: Date.now() }, past: [...past, layout], future: future.slice(1), saveStatus: 'unsaved' });
        scheduleAutosave();
      },

      async save(thumbnail) {
        const doc = { ...get().layout, ...(thumbnail ? { thumbnail } : {}) };
        if (thumbnail) set({ layout: doc });
        return persist(doc);
      },
      async saveAs(name, thumbnail) {
        const doc: LayoutDoc = { ...get().layout, id: newId('l'), name, favorite: false, updatedAt: Date.now(), ...(thumbnail ? { thumbnail } : {}) };
        openSeq++;
        set({ layout: doc, past: [], future: [] });
        if (await persist(doc)) get().notify(`Saved as “${name}”`, 'success');
      },
      async copyLayout() {
        const name = `${get().layout.name} (copy)`;
        await get().saveAs(name, get().layout.thumbnail);
      },
      newLayout() {
        const active = get().layout.charts[get().layout.active];
        openSeq++;
        void flushAutosave();
        set({ layout: newLayoutDoc('Untitled layout', active ? { symbol: active.symbol, interval: active.interval } : undefined), past: [], future: [], saveStatus: 'unsaved' });
      },
      async openLayout(id) {
        const seq = ++openSeq;
        await flushAutosave();
        const raw = await storage.load(id);
        if (seq !== openSeq) return;
        let doc: LayoutDoc | null;
        try {
          doc = raw ? sanitizeLayout(raw) : null;
        } catch {
          doc = null;
        }
        if (!doc) {
          get().notify('Layout not found', 'error');
          return;
        }
        set({ layout: doc, past: [], future: [], saveStatus: 'saved', layoutsOpen: false });
        try {
          localStorage.setItem(LAST_LAYOUT_KEY, id);
        } catch {
          // storage unavailable
        }
        const recent = [id, ...get().prefs.recentLayouts.filter((x) => x !== id)].slice(0, 8);
        get().setPrefs({ recentLayouts: recent });
      },
      async deleteLayout(id) {
        // A waiting autosave would bring the deleted layout back.
        if (get().layout.id === id && autosaveTimer) {
          clearTimeout(autosaveTimer);
          autosaveTimer = null;
        }
        await storage.remove(id);
        get().setPrefs({ recentLayouts: get().prefs.recentLayouts.filter((x) => x !== id) });
        if (get().layout.id === id) get().newLayout();
        get().notify('Layout deleted', 'info');
      },
      async toggleFavorite(id) {
        const doc = id === get().layout.id ? get().layout : await storage.load(id);
        if (!doc) return;
        const next = { ...doc, favorite: !doc.favorite };
        await storage.save(next);
        if (id === get().layout.id) set({ layout: next });
      },
      importLayout(json) {
        try {
          if (json.length > 20_000_000) throw new Error('The file is too large (20 MB maximum).');
          const doc = sanitizeLayout(JSON.parse(json));
          openSeq++;
          void flushAutosave();
          set({ layout: { ...doc, id: newId('l'), updatedAt: Date.now() }, past: [], future: [], saveStatus: 'unsaved' });
          get().notify(`Imported “${doc.name}”`, 'success');
          scheduleAutosave();
        } catch (e) {
          get().notify(`Import failed: ${(e as Error).message}`, 'error');
        }
      },
      exportLayout() {
        const { thumbnail: _thumb, ...doc } = get().layout;
        return JSON.stringify(doc, null, 2);
      },

      setPrefs(patch) {
        const prefs = { ...get().prefs, ...patch };
        set({ prefs });
        try {
          localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
        } catch {
          // ignore quota / private mode
        }
      },
      togglePanel(id) {
        const p = get().prefs;
        if (get().compact) {
          const close = get().overlay === 'panels' && p.rightPanel === id;
          set({ overlay: close ? null : 'panels' });
          if (!close) get().setPrefs({ rightPanel: id });
          return;
        }
        get().setPrefs(p.rightSidebar && p.rightPanel === id ? { rightPanel: null } : { rightSidebar: true, rightPanel: id });
      },
      closePanel() {
        if (get().compact) set({ overlay: null });
        else get().setPrefs({ rightPanel: null });
      },
      pushRecentSymbol(symbol) {
        const r = [symbol, ...get().prefs.recentSymbols.filter((s) => s !== symbol)].slice(0, 10);
        get().setPrefs({ recentSymbols: r });
      },
      notify(text, kind = 'info') {
        const n: Notice = { id: ++noticeSeq, time: Date.now(), text, kind, read: false };
        set({ notices: [n, ...get().notices].slice(0, 50), toast: n });
        if (toastTimer) clearTimeout(toastTimer);
        toastTimer = setTimeout(() => set({ toast: null }), 3200);
      },
      markNoticesRead() {
        set({ notices: get().notices.map((n) => ({ ...n, read: true })) });
      },
      openSearch(mode = 'symbol', initial = '') {
        set({ search: { open: true, mode, initial } });
      },
      closeSearch() {
        set({ search: { ...get().search, open: false } });
      },
      setUi(patch) {
        set(patch);
      },
      setDrawings(symbol, drawings) {
        const { layout } = get();
        const prev = layout.drawings?.[symbol] ?? [];
        if (prev === drawings || JSON.stringify(prev) === JSON.stringify(drawings)) return;
        commit({ ...layout, drawings: { ...(layout.drawings ?? {}), [symbol]: drawings.map((d) => structuredClone(d)) }, updatedAt: Date.now() });
      },
      setActiveTool(type) {
        // On phones the tools cover the chart: get out of the way once one is picked.
        set({ activeTool: type, ...(type && get().overlay === 'tools' ? { overlay: null } : {}) });
      },
      setArmedAction(a) {
        if (get().armedAction !== a) set({ armedAction: a, ...(a && get().overlay === 'tools' ? { overlay: null } : {}) });
      },
      addIndicator(type, inputs = {}, index, source) {
        const { layout } = get();
        const slot = layout.charts[index ?? layout.active];
        const id = newId('i');
        if (!slot) return id;
        const colors = distinctColors(type, slot.indicators ?? []);
        get().updateChart({ indicators: [...(slot.indicators ?? []), { id, type, inputs: { ...inputs }, ...(colors ? { colors } : {}), ...(source !== undefined ? { source } : {}) }] }, index);
        return id;
      },
      saveScript({ id, name, source }) {
        const sid = id ?? newId('s');
        const prev = get().prefs.scripts;
        const entry = { id: sid, name, source, updatedAt: Date.now() };
        const scripts = prev.some((x) => x.id === sid) ? prev.map((x) => (x.id === sid ? entry : x)) : [...prev, entry];
        get().setPrefs({ scripts });
        // Charts showing this script get the new source (one undoable layout change).
        const { layout } = get();
        const type = `papaya:${sid}`;
        if (layout.charts.some((c) => c.indicators?.some((x) => x.type === type && x.source !== source))) {
          const charts = layout.charts.map((c) => (c.indicators?.some((x) => x.type === type) ? { ...c, indicators: c.indicators.map((x) => (x.type === type ? { ...x, source } : x)) } : c));
          commit({ ...layout, charts, updatedAt: Date.now() });
        }
        return sid;
      },
      deleteScript(id) {
        get().setPrefs({ scripts: get().prefs.scripts.filter((x) => x.id !== id) });
      },
      updateIndicator(id, patch, index) {
        const { layout } = get();
        const slot = layout.charts[index ?? layout.active];
        if (!slot) return;
        get().updateChart({ indicators: (slot.indicators ?? []).map((x) => (x.id === id ? { ...x, ...patch } : x)) }, index);
      },
      removeIndicator(id, index) {
        const { layout } = get();
        const slot = layout.charts[index ?? layout.active];
        if (!slot) return;
        get().updateChart({ indicators: (slot.indicators ?? []).filter((x) => x.id !== id) }, index);
      },
      requestRange(range) {
        const c = get().layout.charts[get().layout.active];
        if (c) set({ rangeRequest: { chartId: c.id, range, nonce: Date.now() } });
      },
      leaveRange(chartId) {
        if (get().rangeRequest?.chartId === chartId) set({ rangeRequest: null });
      },
      requestDate(time) {
        const c = get().layout.charts[get().layout.active];
        if (c) set({ dateRequest: { chartId: c.id, time, nonce: Date.now() } });
      },
    };
  });
}

/** Restore the last opened layout, if any. */
export async function restoreLastLayout(store: StoreApi<TerminalState>, storage: LayoutStorage): Promise<boolean> {
  let id: string | null;
  try {
    id = localStorage.getItem(LAST_LAYOUT_KEY);
  } catch {
    return false;
  }
  if (!id) return false;
  let doc: LayoutDoc;
  try {
    const raw = await storage.load(id);
    if (!raw) return false;
    doc = sanitizeLayout(raw);
  } catch {
    return false;
  }
  store.setState({ layout: doc, saveStatus: 'saved', past: [], future: [] });
  return true;
}

/** Handle to a terminal's store (getState / setState / subscribe). */
export type TerminalApi = StoreApi<TerminalState>;

export const StoreContext = createContext<StoreApi<TerminalState> | null>(null);

export function useTerminal<T>(selector: (s: TerminalState) => T): T {
  const store = useContext(StoreContext);
  if (!store) throw new Error('useTerminal must be used inside <Terminal>');
  return useStore(store, selector);
}

export function useTerminalApi(): StoreApi<TerminalState> {
  const store = useContext(StoreContext);
  if (!store) throw new Error('useTerminalApi must be used inside <Terminal>');
  return store;
}

export function activeChart(s: TerminalState): ChartSlot {
  return (s.layout.charts[s.layout.active] ?? s.layout.charts[0]) as ChartSlot;
}
