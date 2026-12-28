import { resolveDisplayZone } from './time-zone';
import * as Menu from '@radix-ui/react-dropdown-menu';
import { COMMON_TIME_ZONES, TimeZoneResolver } from '@nova-charts/core';
import type { SymbolInfo } from '@nova-charts/data';
import { useEffect, useState, type JSX } from 'react';
import { RANGES } from './chart/ranges';
import { chartRegistry } from './chart/registry';
import { useSelectedRange } from './chart/use-selected-range';
import { IconCalendar, IconChevronDown } from './icons';
import { MenuContent, MenuItem, MenuLabel, MenuSep, Tip } from './primitives';
import { cn } from './utils';
import { activeChart, useTerminal, useTerminalApi } from './state/store';

const BAR_BUTTON = 'h-8 min-w-8 rounded-sm px-2 text-[14px] transition-colors disabled:opacity-40';
const BAR_ON = 'bg-accent/15 text-accent';
const BAR_OFF = 'text-muted hover:bg-hover hover:text-fg';

function zoneLabel(zone: string, info: SymbolInfo | null): string {
  if (zone === 'exchange') return info ? `Exchange (${info.timezone})` : 'Exchange';
  if (zone === 'local') return 'Local';
  return zone;
}

function Clock({ info }: { info: SymbolInfo | null }): JSX.Element {
  const api = useTerminalApi();
  const zone = useTerminal((s) => s.prefs.clockZone);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const tz = resolveDisplayZone(zone, info);
  const local = new TimeZoneResolver(tz).toLocal(now);
  const text = new Date(local).toISOString().slice(11, 19);
  const offsetMin = Math.round((local - now) / 60_000);
  const off = `UTC${offsetMin >= 0 ? '+' : '−'}${String(Math.floor(Math.abs(offsetMin) / 60)).padStart(2, '0')}:${String(Math.abs(offsetMin) % 60).padStart(2, '0')}`;
  return (
    <Menu.Root>
      <Tip label="Time zone of the chart">
        <Menu.Trigger asChild>
          <button type="button" className="inline-flex h-8 items-center gap-1 rounded-sm px-2 text-[14px] tabular-nums transition-colors hover:bg-hover" aria-label={`Clock ${text}, time zone ${tz}`} data-testid="clock">
            {text} <span className="text-muted">({off})</span>
            <IconChevronDown size={14} />
          </button>
        </Menu.Trigger>
      </Tip>
      <MenuContent align="end" className="w-72">
        <MenuLabel>Time zone</MenuLabel>
        {['exchange', 'UTC', 'local'].map((z) => (
          <MenuItem key={z} checked={zone === z} onSelect={() => api.getState().setPrefs({ clockZone: z })}>
            {zoneLabel(z, info)}
          </MenuItem>
        ))}
        <MenuSep />
        {COMMON_TIME_ZONES.filter((z) => z !== 'UTC').map((z) => (
          <MenuItem key={z} checked={zone === z} onSelect={() => api.getState().setPrefs({ clockZone: z })}>
            {z}
          </MenuItem>
        ))}
      </MenuContent>
    </Menu.Root>
  );
}

function Toggle({ label, pressed, onClick, tip, disabled }: { label: string; pressed: boolean; onClick(): void; tip: string; disabled?: boolean }): JSX.Element {
  return (
    <Tip label={tip} side="top">
      <button
        type="button"
        aria-pressed={pressed}
        disabled={disabled}
        onClick={onClick}
        className={cn(BAR_BUTTON, pressed ? BAR_ON : BAR_OFF)}
      >
        {label}
      </button>
    </Tip>
  );
}

export function BottomBar({ info }: { info: SymbolInfo | null }): JSX.Element {
  const api = useTerminalApi();
  const chart = useTerminal(activeChart);
  const compact = useTerminal((s) => s.compact);
  const range = useSelectedRange(chart);
  const s = api.getState();
  const [auto, setAuto] = useState(true);
  useEffect(() => {
    const c = chartRegistry.get(chart.id);
    if (!c) return;
    const sync = (): void => setAuto(c.priceScale('right').isAutoScale());
    sync();
    return c.on('priceScaleChange', sync);
  }, [chart.id]);
  // Re-subscribe when charts are (re)created.
  const [, force] = useState(0);
  useEffect(() => chartRegistry.subscribe(() => force((n) => n + 1)), []);

  const hasExtended = !!info?.extendedSession;
  return (
    <footer className={cn('flex shrink-0 items-center gap-0.5 overflow-x-auto whitespace-nowrap border-t border-line bg-surface px-1.5 [&>*]:shrink-0', compact ? 'h-11 [&_button]:h-10 [&_button]:min-w-10' : 'h-10')} aria-label="Chart status bar" data-testid="bottombar">
      {/* On phones scripts live in the Panels tab. */}
      {!compact && (
        <>
          <PapayaTab />
          <div className="mx-1 h-4 w-px bg-line" />
        </>
      )}
      <div role="group" aria-label="Date range" className="flex items-center gap-0.5">
        {RANGES.map((r) => (
          <Tip key={r.id} label={`${r.label} (${r.interval} bars)`} side="top">
            <button type="button" aria-pressed={range === r.id} className={cn(BAR_BUTTON, range === r.id ? BAR_ON : BAR_OFF)} onClick={() => s.requestRange(r.id)} data-testid={`range-${r.id}`}>
              {r.id}
            </button>
          </Tip>
        ))}
      </div>
      <Tip label="Go to date" shortcut="Alt+G" side="top">
        <button type="button" className="inline-flex h-9 w-9 items-center justify-center rounded-sm text-muted transition-colors hover:bg-hover hover:text-fg" aria-label="Go to date" onClick={() => s.setUi({ goToDateOpen: true })} data-testid="goto-date-button">
          <IconCalendar size={20} />
        </button>
      </Tip>
      <div className="!shrink flex-1" />
      <Clock info={info} />
      <div className="mx-1 h-4 w-px bg-line" />
      {/* Session hours only matter for symbols that have pre/post market. */}
      <div role="radiogroup" aria-label="Session" className={cn('flex items-center gap-0.5', !hasExtended && 'hidden')}>
        {(['regular', 'extended'] as const).map((k) => (
          <Tip key={k} label={k === 'regular' ? 'Regular trading hours' : hasExtended ? 'Extended hours (pre and post market, shaded)' : 'No extended hours for this symbol'} side="top">
            <button
              type="button"
              role="radio"
              aria-checked={(k === 'extended') === chart.extendedHours}
              disabled={k === 'extended' && !hasExtended}
              onClick={() => s.updateChart({ extendedHours: k === 'extended' })}
              className={cn(BAR_BUTTON, (k === 'extended') === chart.extendedHours ? BAR_ON : BAR_OFF)}
              data-testid={`session-${k}`}
            >
              {k === 'regular' ? 'RTH' : 'ETH'}
            </button>
          </Tip>
        ))}
      </div>
      <div className={cn('mx-1 h-4 w-px bg-line', !hasExtended && 'hidden')} />
      <div role="group" aria-label="Price scale" className="flex items-center gap-0.5">
      <Toggle label="Auto" tip="Auto-fit price scale" pressed={auto} onClick={() => chartRegistry.get(chart.id)?.priceScale('right').setAutoScale(!auto)} />
      <Toggle label="Log" tip="Logarithmic scale" pressed={chart.scaleMode === 'log'} onClick={() => s.updateChart({ scaleMode: chart.scaleMode === 'log' ? 'normal' : 'log' })} />
      <Toggle label="%" tip="Percent scale" pressed={chart.scaleMode === 'percent'} onClick={() => s.updateChart({ scaleMode: chart.scaleMode === 'percent' ? 'normal' : 'percent' })} />
      <Toggle label="Lock" tip="Lock price-to-bar ratio" pressed={chart.lockRatio} onClick={() => s.updateChart({ lockRatio: !chart.lockRatio })} />
      </div>
    </footer>
  );
}

function PapayaTab(): JSX.Element {
  const api = useTerminalApi();
  const open = useTerminal((s) => s.editorOpen);
  return (
    <Tip label="Write your own indicators (Pine Script–compatible syntax)" side="top">
      <button
        type="button"
        className={cn('h-8 rounded-sm px-2 text-[14px] font-medium transition-colors', open ? BAR_ON : 'text-fg hover:bg-hover')}
        onClick={() => api.getState().setUi({ editorOpen: !open })}
        aria-pressed={open}
        data-testid="papaya-tab"
      >
        Papaya Script
      </button>
    </Tip>
  );
}
