import * as Menu from '@radix-ui/react-dropdown-menu';
import { chartStyleInfo } from '@nova-charts/core';
import { useEffect, useRef, useState, type ReactNode, type JSX } from 'react';
import {
  IconAlert,
  IconCommand,
  IconExitFullscreen,
  IconFolder,
  IconFullscreen,
  IconHelp,
  IconIndicators,
  IconMoon,
  IconMore,
  IconPlus,
  IconRedo,
  IconReplay,
  IconSave,
  IconSearch,
  IconSettings,
  IconSun,
  IconChevronDown,
  IconTrash,
  IconUndo,
} from './icons';
import { BarButton, Divider, MenuContent, MenuItem, MenuLabel, MenuSep, Tip } from './primitives';
import { activeChart, newId, useTerminal, useTerminalApi } from './state/store';
import { ChartTypeMenu } from './topbar/ChartTypeMenu';
import { IntervalMenu } from './topbar/IntervalMenu';
import { LayoutGridMenu, LayoutNameMenu } from './topbar/LayoutMenus';
import { NotificationsMenu, SnapshotMenu } from './topbar/SnapshotMenu';
import type { LayoutStorage } from './state/storage';
import { askText } from './app-dialog-api';

type Tier = 'wide' | 'mid' | 'narrow' | 'tiny';
const tierFor = (w: number): Tier => (w >= 1180 ? 'wide' : w >= 860 ? 'mid' : w >= 560 ? 'narrow' : 'tiny');

/** The ⌄ next to Indicators: indicator templates (saved sets) and chart templates (type and scale). */
function TemplatesMenu(): JSX.Element {
  const api = useTerminalApi();
  const templates = useTerminal((s) => s.prefs.chartTemplates);
  const indTemplates = useTerminal((s) => s.prefs.indicatorTemplates);
  const chart = useTerminal(activeChart);
  const s = api.getState();
  const del = (onDelete: () => void, label: string): JSX.Element => (
    <button
      type="button"
      aria-label={`Delete template ${label}`}
      className="rounded-sm nv-reveal p-0.5 text-muted opacity-0 hover:text-down group-hover:opacity-100 group-data-[highlighted]:opacity-100"
      onPointerDown={(e) => e.stopPropagation()}
      onPointerUp={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onDelete();
      }}
    >
      <IconTrash size={17} />
    </button>
  );
  return (
    <Menu.Root>
      <Tip label="Indicator and chart templates">
        <Menu.Trigger asChild>
          <button type="button" className="-ml-1 inline-flex h-9 w-6 items-center justify-center rounded-sm text-muted hover:bg-hover hover:text-fg data-[state=open]:bg-hover" aria-label="Templates" data-testid="templates-menu">
            <IconChevronDown size={16} />
          </button>
        </Menu.Trigger>
      </Tip>
      <MenuContent className="w-72">
        <MenuLabel>Indicator templates</MenuLabel>
        {indTemplates.length === 0 && <div className="px-3 pb-1 text-[14px] text-muted">Save the indicators on this chart to add them anywhere in one click.</div>}
        {indTemplates.map((t) => (
          <Menu.Item key={t.name} className="nv-item group" onSelect={() => s.updateChart({ indicators: t.indicators.map((i) => ({ ...i, id: newId('i') })) })} data-testid="indicator-template">
            <span className="flex-1 truncate">{t.name}</span>
            <span className="text-[13px] text-muted">{t.indicators.length}</span>
            {del(() => s.setPrefs({ indicatorTemplates: api.getState().prefs.indicatorTemplates.filter((x) => x.name !== t.name) }), t.name)}
          </Menu.Item>
        ))}
        <MenuItem
          icon={<IconPlus size={18} />}
          disabled={!chart.indicators?.length}
          onSelect={async () => {
            const list = activeChart(api.getState()).indicators ?? [];
            const name = await askText('Save indicator template', `Template ${indTemplates.length + 1}`, { label: 'Template name', okLabel: 'Save' });
            if (!name || !list.length) return;
            const indicators = list.map(({ id: _id, ...rest }) => rest);
            s.setPrefs({ indicatorTemplates: [...api.getState().prefs.indicatorTemplates.filter((x) => x.name !== name), { name, indicators }] });
            s.notify(`Template “${name}” saved`, 'success');
          }}
          data-testid="save-indicator-template"
        >
          Save indicator template…
        </MenuItem>
        <MenuSep />
        <MenuLabel>Chart templates</MenuLabel>
        {templates.length === 0 && <div className="px-3 pb-1 text-[14px] text-muted">Save the chart type and scale as a reusable template.</div>}
        {templates.map((t) => (
          <Menu.Item key={t.name} className="nv-item group" onSelect={() => s.updateChart({ style: t.style, scaleMode: t.scaleMode, inverted: t.inverted })}>
            <span className="flex-1 truncate">{t.name}</span>
            <span className="text-[13px] text-muted">{chartStyleInfo(t.style).label}</span>
            {del(() => s.setPrefs({ chartTemplates: templates.filter((x) => x.name !== t.name) }), t.name)}
          </Menu.Item>
        ))}
        <MenuItem
          icon={<IconPlus size={18} />}
          onSelect={async () => {
            const name = await askText('Save chart template', `${chartStyleInfo(chart.style).label} ${chart.scaleMode}`, { label: 'Template name', okLabel: 'Save' });
            if (!name) return;
            s.setPrefs({ chartTemplates: [...templates.filter((x) => x.name !== name), { name, style: chart.style, scaleMode: chart.scaleMode, inverted: chart.inverted }] });
            s.notify(`Template “${name}” saved`, 'success');
          }}
        >
          Save chart template…
        </MenuItem>
      </MenuContent>
    </Menu.Root>
  );
}

export interface TopBarProps {
  brand?: ReactNode;
  storage: LayoutStorage;
  fullscreen: boolean;
  onToggleFullscreen(): void;
}

export function TopBar({ brand, storage, fullscreen, onToggleFullscreen }: TopBarProps): JSX.Element {
  const api = useTerminalApi();
  const chart = useTerminal(activeChart);
  const replayOn = useTerminal((st) => st.replay);
  const sidebarOpen = useTerminal((st) => st.prefs.rightSidebar);
  const theme = useTerminal((s) => s.prefs.theme);
  const canUndo = useTerminal((s) => s.past.length > 0);
  const canRedo = useTerminal((s) => s.future.length > 0);
  const ref = useRef<HTMLDivElement | null>(null);
  const [tier, setTier] = useState<Tier>('wide');
  const s = api.getState();

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => e && setTier(tierFor(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const show = (min: Tier): boolean => {
    const order: Tier[] = ['tiny', 'narrow', 'mid', 'wide'];
    return order.indexOf(tier) >= order.indexOf(min);
  };
  const ticker = chart.symbol.split(':')[1] ?? chart.symbol;

  return (
    <header ref={ref} role="toolbar" aria-label="Chart toolbar" className="nv-topbar flex h-10 shrink-0 items-center gap-0.5 border-line bg-surface px-1.5" data-tier={tier} data-testid="topbar">
      {brand !== undefined && brand !== null && show('narrow') && <div className="mr-1 flex shrink-0 items-center">{brand}</div>}
      <Tip label="Symbol search" shortcut="/">
        <button
          type="button"
          onClick={() => s.openSearch('symbol')}
          className="inline-flex h-8 min-w-[96px] items-center gap-2 rounded-md border border-line bg-bg px-2.5 text-left transition-colors hover:border-muted"
          aria-label={`Symbol search, current symbol ${ticker}`}
          data-testid="symbol-button"
        >
          <IconSearch size={20} className="text-muted" />
          <span className="text-[16px] font-semibold">{ticker}</span>
        </button>
      </Tip>
      <BarButton quiet label="Compare or add symbol" onClick={() => s.openSearch('compare')}>
        <IconPlus />
      </BarButton>
      <Divider />
      <IntervalMenu compact={!show('mid')} />
      <Divider />
      <ChartTypeMenu labelled={show('wide')} />
      {show('mid') && (
        <>
          <Divider />
          <BarButton label="Indicators" shortcut="Ctrl+I" iconOnly={false} onClick={() => s.setUi({ indicatorsOpen: true })} data-testid="indicators-button">
            <IconIndicators size={20} /> {show('wide') && <span className="text-[15px] font-medium">Indicators</span>}
          </BarButton>
          <TemplatesMenu />
          <BarButton quiet label="Alerts" shortcut="Alt+A" onClick={() => s.setUi({ alertDialog: {} })} data-testid="alert-button">
            <IconAlert />
          </BarButton>
          <BarButton quiet label="Bar replay" active={!!replayOn} onClick={() => (replayOn ? s.setReplay(null) : s.setReplay({ chartId: activeChart(s).id, phase: 'pick', playing: false }))} data-testid="replay-button">
            <IconReplay />
          </BarButton>
        </>
      )}
      {show('narrow') && (
        <>
          <Divider />
          <BarButton quiet label="Undo" shortcut="Ctrl+Z" disabled={!canUndo} onClick={() => s.undo()} data-testid="undo">
            <IconUndo />
          </BarButton>
          <BarButton quiet label="Redo" shortcut="Ctrl+Y" disabled={!canRedo} onClick={() => s.redo()} data-testid="redo">
            <IconRedo />
          </BarButton>
        </>
      )}

      <div className="flex-1" />

      {show('narrow') && <LayoutGridMenu />}
      {show('narrow') && <LayoutNameMenu storage={storage} />}
      {show('narrow') && (
        <BarButton quiet label="Quick search" shortcut="Ctrl+K" onClick={() => s.setUi({ paletteOpen: true })} data-testid="palette-button">
          <IconCommand />
        </BarButton>
      )}
      {show('mid') && (
        <BarButton quiet label="Chart settings" onClick={() => s.setUi({ settingsOpen: true })} data-testid="settings-button">
          <IconSettings />
        </BarButton>
      )}
      {show('narrow') && (
        <BarButton quiet label={fullscreen ? 'Exit fullscreen' : 'Fullscreen'} shortcut="Shift+F" onClick={onToggleFullscreen} active={fullscreen}>
          {fullscreen ? <IconExitFullscreen /> : <IconFullscreen />}
        </BarButton>
      )}
      {show('mid') && <SnapshotMenu />}
      {show('mid') && <NotificationsMenu />}
      {show('narrow') && (
        <BarButton quiet label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'} onClick={() => s.setPrefs({ theme: theme === 'dark' ? 'light' : 'dark' })} data-testid="theme-toggle">
          {theme === 'dark' ? <IconSun /> : <IconMoon />}
        </BarButton>
      )}
      {show('mid') && !sidebarOpen && (
        <BarButton quiet label="Keyboard shortcuts and help" shortcut="?" onClick={() => s.setUi({ shortcutsOpen: true })}>
          <IconHelp />
        </BarButton>
      )}

      {!show('mid') && (
        <Menu.Root>
          <Tip label="More">
            <Menu.Trigger asChild>
              <button type="button" className="inline-flex h-10 w-10 items-center justify-center rounded-sm hover:bg-hover" aria-label="More" data-testid="more-menu">
                <IconMore />
              </button>
            </Menu.Trigger>
          </Tip>
          <MenuContent align="end" className="w-60">
            {!show('narrow') && (
              <>
                <MenuItem icon={<IconUndo size={20} />} shortcut="Ctrl+Z" disabled={!canUndo} onSelect={() => s.undo()}>Undo</MenuItem>
                <MenuItem icon={<IconRedo size={20} />} shortcut="Ctrl+Y" disabled={!canRedo} onSelect={() => s.redo()}>Redo</MenuItem>
                <MenuItem icon={<IconCommand size={20} />} shortcut="Ctrl+K" onSelect={() => s.setUi({ paletteOpen: true })}>Quick search</MenuItem>
                <MenuItem icon={<IconFolder size={20} />} shortcut="." onSelect={() => s.setUi({ layoutsOpen: true })}>Open layout…</MenuItem>
                <MenuItem icon={<IconSave size={20} />} shortcut="Ctrl+S" onSelect={() => void s.save().then((ok) => ok && s.notify('Layout saved', 'success'))}>Save layout</MenuItem>
                <MenuItem icon={fullscreen ? <IconExitFullscreen size={20} /> : <IconFullscreen size={20} />} shortcut="Shift+F" onSelect={onToggleFullscreen}>
                  {fullscreen ? 'Exit fullscreen' : 'Fullscreen'}
                </MenuItem>
                <MenuItem icon={theme === 'dark' ? <IconSun size={20} /> : <IconMoon size={20} />} onSelect={() => s.setPrefs({ theme: theme === 'dark' ? 'light' : 'dark' })}>
                  {theme === 'dark' ? 'Light theme' : 'Dark theme'}
                </MenuItem>
                <MenuSep />
              </>
            )}
            <MenuItem icon={<IconIndicators size={20} />} shortcut="Ctrl+I" onSelect={() => s.setUi({ indicatorsOpen: true })}>Indicators</MenuItem>
            <MenuItem icon={<IconAlert size={20} />} onSelect={() => s.setUi({ alertDialog: {} })}>Alerts</MenuItem>
            <MenuItem icon={<IconReplay size={20} />} onSelect={() => s.setReplay({ chartId: activeChart(s).id, phase: 'pick', playing: false })}>Bar replay</MenuItem>
            <MenuItem icon={<IconHelp size={20} />} shortcut="?" onSelect={() => s.setUi({ shortcutsOpen: true })}>Keyboard shortcuts</MenuItem>
            <MenuItem icon={<IconSettings size={20} />} onSelect={() => s.setUi({ settingsOpen: true })}>Chart settings</MenuItem>
          </MenuContent>
        </Menu.Root>
      )}
    </header>
  );
}
