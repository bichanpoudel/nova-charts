import { CHART_STYLES } from '@nova-charts/core';
import { allIndicators } from '@nova-charts/indicators';
import { type ReactNode } from 'react';
import { allTools, registerBuiltInTools } from '@nova-charts/drawings';
import { RANGES } from './chart/ranges';
import { chartRegistry } from './chart/registry';
import { ToolIcon } from './drawings/LeftToolbar';
import {
  ChartTypeIcon,
  IconCalendar,
  IconClock,
  IconCode,
  IconFit,
  IconFolder,
  IconGrid,
  IconIndicators,
  IconInvert,
  IconKeyboard,
  IconLive,
  IconMagnet,
  IconPlus,
  IconRedo,
  IconReset,
  IconSave,
  IconScale,
  IconSearch,
  IconTheme,
  IconUndo,
  IconZoom,
} from './icons';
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
  const leaveRange = (): void => s().leaveRange(activeChart(s()).id);
  const cmds: Command[] = [
    { id: 'symbol', label: 'Change symbol…', group: 'Chart', icon: <IconSearch size={20} />, shortcut: '/', run: () => s().openSearch('symbol') },
    { id: 'compare', label: 'Compare or add symbol…', group: 'Chart', icon: <IconPlus size={20} />, run: () => s().openSearch('compare') },
    { id: 'reset', label: 'Reset chart view', group: 'Chart', icon: <IconReset size={20} />, shortcut: 'Alt+R', run: () => {
      leaveRange();
      chartRegistry.get(chartId())?.resetScales();
    } },
    { id: 'live', label: 'Go to live', group: 'Chart', icon: <IconLive size={20} />, shortcut: 'End', run: () => chartRegistry.get(chartId())?.timeScale().scrollToRealtime() },
    { id: 'fit', label: 'Fit all data', group: 'Chart', icon: <IconFit size={20} />, run: () => {
      leaveRange();
      chartRegistry.get(chartId())?.timeScale().fitContent();
    } },
    { id: 'indicators', label: 'Indicators…', group: 'Chart', icon: <IconIndicators size={20} />, shortcut: 'Ctrl+I', keywords: 'study studies rsi macd', run: () => s().setUi({ indicatorsOpen: true }) },
    { id: 'papaya', label: 'Papaya Script editor', group: 'Chart', icon: <IconCode size={20} />, keywords: 'pine script code custom indicator', run: () => s().setUi({ editorOpen: true }) },
    { id: 'goto', label: 'Go to date…', group: 'Chart', icon: <IconCalendar size={20} />, shortcut: 'Alt+G', run: () => s().setUi({ goToDateOpen: true }) },
    { id: 'log', label: 'Price scale: logarithmic', group: 'Scale', icon: <IconScale size={20} />, keywords: 'log', run: () => s().updateChart({ scaleMode: 'log' }) },
    { id: 'pct', label: 'Price scale: percent', group: 'Scale', icon: <IconScale size={20} />, run: () => s().updateChart({ scaleMode: 'percent' }) },
    { id: 'idx', label: 'Price scale: indexed to 100', group: 'Scale', icon: <IconScale size={20} />, run: () => s().updateChart({ scaleMode: 'indexed' }) },
    { id: 'lin', label: 'Price scale: regular', group: 'Scale', icon: <IconScale size={20} />, run: () => s().updateChart({ scaleMode: 'normal' }) },
    { id: 'inv', label: 'Invert price scale', group: 'Scale', icon: <IconInvert size={20} />, shortcut: 'Alt+I', run: () => s().updateChart({ inverted: !activeChart(s()).inverted }) },
    { id: 'undo', label: 'Undo', group: 'Edit', icon: <IconUndo size={20} />, shortcut: 'Ctrl+Z', run: () => s().undo() },
    { id: 'redo', label: 'Redo', group: 'Edit', icon: <IconRedo size={20} />, shortcut: 'Ctrl+Y', run: () => s().redo() },
    { id: 'save', label: 'Save layout', group: 'Layout', icon: <IconSave size={20} />, shortcut: 'Ctrl+S', run: () => void s().save().then((ok) => ok && s().notify('Layout saved', 'success')) },
    { id: 'open', label: 'Open layout…', group: 'Layout', shortcut: '.', icon: <IconFolder size={20} />, run: () => s().setUi({ layoutsOpen: true }) },
    { id: 'new', label: 'New layout', group: 'Layout', icon: <IconPlus size={20} />, run: () => s().newLayout() },
    { id: 'theme', label: 'Toggle dark / light theme', group: 'View', icon: <IconTheme size={20} />, run: () => s().setPrefs({ theme: s().prefs.theme === 'dark' ? 'light' : 'dark' }) },
    { id: 'shortcuts', label: 'Keyboard shortcuts', group: 'Help', icon: <IconKeyboard size={20} />, shortcut: '?', run: () => s().setUi({ shortcutsOpen: true }) },
    { id: 'anchor-live', label: 'Zoom anchor: live edge', group: 'Settings', icon: <IconZoom size={20} />, run: () => s().setPrefs({ zoomAnchor: 'live' }) },
    { id: 'anchor-cursor', label: 'Zoom anchor: cursor', group: 'Settings', icon: <IconZoom size={20} />, run: () => s().setPrefs({ zoomAnchor: 'cursor' }) },
    { id: 'anchor-center', label: 'Zoom anchor: screen centre', group: 'Settings', icon: <IconZoom size={20} />, run: () => s().setPrefs({ zoomAnchor: 'center' }) },
  ];
  for (const g of INTERVAL_GROUPS) for (const iv of g.items) cmds.push({ id: `iv-${iv}`, label: `Interval: ${intervalLongName(iv)}`, group: 'Interval', keywords: iv, icon: <IconClock size={20} />, run: () => s().updateChart({ interval: iv }) });
  for (const st of CHART_STYLES) cmds.push({ id: `st-${st.id}`, label: `Chart type: ${st.label}`, group: 'Chart type', icon: <ChartTypeIcon type={st.id} size={20} />, run: () => s().updateChart({ style: st.id }) });
  for (const r of RANGES) cmds.push({ id: `rg-${r.id}`, label: `Range: ${r.label}`, group: 'Range', keywords: r.id, icon: <IconCalendar size={20} />, run: () => s().requestRange(r.id) });
  for (const t of allTools()) {
    if (t.mode) continue;
    cmds.push({ id: `draw-${t.type}`, label: `Draw: ${t.label}`, group: 'Drawing', keywords: t.type, icon: <ToolIcon path={t.icon} size={20} />, ...(t.shortcut ? { shortcut: t.shortcut } : {}), run: () => s().setActiveTool(t.type) });
  }
  cmds.push({ id: 'magnet', label: 'Cycle magnet (off / weak / strong)', group: 'Drawing', icon: <IconMagnet size={20} />, run: () => s().setPrefs({ magnet: s().prefs.magnet === 'off' ? 'weak' : s().prefs.magnet === 'weak' ? 'strong' : 'off' }) });
  for (const g of GRID_PRESETS) cmds.push({ id: `grid-${g.id}`, label: `Layout grid: ${g.label}`, group: 'Layout', icon: <IconGrid size={20} />, run: () => s().setGrid(g.id) });
  for (const d of allIndicators()) cmds.push({ id: `ind-${d.id}`, label: `Indicator: ${d.name}`, group: 'Add indicator', keywords: d.short, icon: <IconIndicators size={20} />, run: () => { s().addIndicator(d.id); s().notify(`Added ${d.name}`, 'success'); } });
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
