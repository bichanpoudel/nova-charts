import type { JSX } from 'react';
import { type IndicatorLegendRow } from '@nova-charts/indicators';
import { IconChevronDown, IconClose, IconExitFullscreen, IconEye, IconEyeOff, IconFullscreen, IconSettings } from '../icons';
import { Tip } from '../primitives';
import { cn } from '../utils';
import { useTerminalApi } from '../state/store';

export interface PaneControls {
  canUp: boolean;
  canDown: boolean;
  maximized: boolean;
  move(dir: -1 | 1): void;
  maximize(): void;
}

export function LegendRow({ row, chartId, index, pane }: { row: IndicatorLegendRow; chartId: string; index: number; pane?: PaneControls }): JSX.Element {
  const api = useTerminalApi();
  const s = api.getState();
  const btn = 'inline-flex h-7 w-7 items-center justify-center rounded-sm text-muted hover:bg-hover hover:text-fg';
  return (
    <div className="nv-ind-row nv-veil group pointer-events-auto flex max-w-full items-center gap-1.5 self-start rounded-sm px-1 text-[14px] leading-6 hover:bg-surface" data-testid="indicator-legend" data-indicator={row.id} data-hidden={row.hidden || undefined}>
      <span className={cn('whitespace-nowrap', row.hidden ? 'text-muted/70' : 'text-fg')}>{row.title}</span>
      {!row.hidden &&
        row.values.map((v, i) =>
          v.hidden ? null : (
            <span key={i} className="whitespace-nowrap tabular-nums" style={{ color: v.color }} title={v.title}>
              {v.text}
            </span>
          ),
        )}
      {/* A hidden indicator keeps its crossed-out eye in view so it is one click to show again. */}
      {row.hidden && (
        <Tip label="Show">
          <button type="button" className={btn} aria-label={`Show ${row.title}`} onClick={() => s.updateIndicator(row.id, { hidden: false }, index)} data-testid="indicator-show">
            <IconEyeOff size={18} />
          </button>
        </Tip>
      )}
      <span className="hidden items-center group-focus-within:flex group-hover:flex">
        {pane && (
          <>
            <Tip label="Move pane up">
              <button type="button" className={btn} disabled={!pane.canUp} aria-label={`Move ${row.title} up`} onClick={() => pane.move(-1)} data-testid="pane-up">
                <IconChevronDown size={18} className="rotate-180" />
              </button>
            </Tip>
            <Tip label="Move pane down">
              <button type="button" className={btn} disabled={!pane.canDown} aria-label={`Move ${row.title} down`} onClick={() => pane.move(1)} data-testid="pane-down">
                <IconChevronDown size={18} />
              </button>
            </Tip>
            <Tip label={pane.maximized ? 'Restore panes' : 'Maximize pane'}>
              <button type="button" className={btn} aria-label={pane.maximized ? 'Restore panes' : `Maximize ${row.title}`} onClick={pane.maximize} data-testid="pane-max">
                {pane.maximized ? <IconExitFullscreen size={17} /> : <IconFullscreen size={17} />}
              </button>
            </Tip>
          </>
        )}
        {!row.hidden && (
          <Tip label="Hide">
            <button type="button" className={btn} aria-label={`Hide ${row.title}`} onClick={() => s.updateIndicator(row.id, { hidden: true }, index)}>
              <IconEye size={18} />
            </button>
          </Tip>
        )}
        <Tip label="Settings">
          <button type="button" className={btn} aria-label={`Settings for ${row.title}`} onClick={() => s.setUi({ indicatorSettings: { chartId, indicatorId: row.id } })} data-testid="indicator-settings-button">
            <IconSettings size={18} />
          </button>
        </Tip>
        <Tip label="Remove">
          <button type="button" className={btn} aria-label={`Remove ${row.title}`} onClick={() => s.removeIndicator(row.id, index)} data-testid="indicator-remove">
            <IconClose size={18} />
          </button>
        </Tip>
      </span>
    </div>
  );
}
