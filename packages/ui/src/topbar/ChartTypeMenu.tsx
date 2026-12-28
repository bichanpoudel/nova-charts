import type { JSX } from 'react';
import * as Menu from '@radix-ui/react-dropdown-menu';
import { CHART_STYLES, chartStyleInfo } from '@nova-charts/core';
import { ChartTypeIcon, IconStar } from '../icons';
import { MenuContent, MenuLabel, MenuSep, Tip } from '../primitives';
import { cn } from '../utils';

import { activeChart, useTerminal, useTerminalApi } from '../state/store';

const GROUPS = [
  ['bars', 'candles', 'hollow-candles', 'volume-candles'],
  ['line', 'line-markers', 'step-line'],
  ['area', 'hlc-area', 'baseline'],
  ['columns', 'high-low'],
  ['heikin-ashi'],
  ['renko', 'kagi', 'line-break', 'range', 'pnf'],
  ['footprint', 'session-volume-profile', 'tpo'],
] as const;

export function ChartTypeMenu({ labelled = false }: { labelled?: boolean }): JSX.Element {
  const api = useTerminalApi();
  const chart = useTerminal(activeChart);
  const favs = useTerminal((s) => s.prefs.favStyles);
  const info = chartStyleInfo(chart.style);
  const s = api.getState();
  return (
    <Menu.Root>
      <Tip label={`Chart type: ${info.label}`}>
        <Menu.Trigger asChild>
          <button type="button" className={cn('inline-flex h-10 items-center justify-center gap-1.5 rounded-sm transition-colors hover:bg-hover data-[state=open]:bg-hover', labelled ? 'px-2' : 'w-10')} aria-label={`Chart type: ${info.label}`} data-testid="chart-type-menu">
            <ChartTypeIcon type={chart.style} size={20} />
            {labelled && <span className="max-w-[130px] truncate text-[15px] font-medium">{info.label}</span>}
          </button>
        </Menu.Trigger>
      </Tip>
      <MenuContent className="w-64">
        <MenuLabel>Chart type</MenuLabel>
        {GROUPS.map((g, gi) => (
          <div key={gi}>
            {gi > 0 && <MenuSep />}
            {g.map((id) => {
              const st = CHART_STYLES.find((x) => x.id === id)!;
              const fav = favs.includes(id);
              return (
                <Menu.Item key={id} className="nv-item group" onSelect={() => s.updateChart({ style: id })} data-testid={`chart-type-${id}`}>
                  <ChartTypeIcon type={id} />
                  <span className={cn('flex-1', chart.style === id && 'text-accent')}>{st.label}</span>
                  {st.requires && <span className="text-[12px] text-muted">needs trades</span>}
                  <button
                    type="button"
                    aria-label={fav ? `Remove ${st.label} from favourites` : `Add ${st.label} to favourites`}
                    aria-pressed={fav}
                    onPointerDown={(e) => e.stopPropagation()}
                    onPointerUp={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      s.setPrefs({ favStyles: fav ? favs.filter((x) => x !== id) : [...favs, id] });
                    }}
                    className={cn('rounded-sm p-0.5', fav ? 'text-warn' : 'nv-reveal text-muted opacity-0 group-hover:opacity-100 group-data-[highlighted]:opacity-100')}
                  >
                    <IconStar size={18} fill={fav ? 'currentColor' : 'none'} />
                  </button>
                </Menu.Item>
              );
            })}
          </div>
        ))}
      </MenuContent>
    </Menu.Root>
  );
}
