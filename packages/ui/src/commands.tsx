import { CHART_STYLES } from '@nova-charts/core';
import { type ReactNode } from 'react';
import { allTools, registerBuiltInTools } from '@nova-charts/drawings';
import { RANGES } from './chart/ranges';
import { chartRegistry } from './chart/registry';
import { ChartTypeIcon, IconFolder } from './icons';
import { activeChart, GRID_PRESETS, type TerminalState } from './state/store';
import { INTERVAL_GROUPS, intervalLongName } from './topbar/intervals';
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
  cmds.push({ id: 'tree', label: 'Toggle object tree', group: 'Drawing', run: () => s().togglePanel('objects') });
  cmds.push({ id: 'magnet', label: 'Cycle magnet (off / weak / strong)', group: 'Drawing', run: () => s().setPrefs({ magnet: s().prefs.magnet === 'off' ? 'weak' : s().prefs.magnet === 'weak' ? 'strong' : 'off' }) });
  for (const g of GRID_PRESETS) cmds.push({ id: `grid-${g.id}`, label: `Layout grid: ${g.label}`, group: 'Layout', run: () => s().setGrid(g.id) });
  return [...cmds, ...extra];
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
