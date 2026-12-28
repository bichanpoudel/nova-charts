import { memo, type JSX } from 'react';
import { useLiveValue } from '../chart/live-value';
import { IconChevronDown, IconChevronRight } from '../icons';
import { LegendRow, type PaneControls } from './LegendRow';
import type { LegendState } from './legend-rows';

const Row = memo(LegendRow);

/** Legends of indicators drawn on the price pane (inside the chart header). */
export function OverlayLegends({ state, chartId, index, collapsed, onCollapse }: { state: LegendState; chartId: string; index: number; collapsed: boolean; onCollapse: (v: boolean) => void }): JSX.Element | null {
  const overlays = useLiveValue(state.rows).filter((r) => r.overlay);
  if (!overlays.length) return null;
  return (
    <div className="flex flex-col items-start">
      {!collapsed && overlays.map((r) => <Row key={r.id} row={r} chartId={chartId} index={index} />)}
      {overlays.length > 1 || collapsed ? (
        <button
          type="button"
          className="pointer-events-auto mt-0.5 inline-flex h-7 items-center gap-1 rounded-sm px-1 text-[13px] text-muted hover:bg-hover hover:text-fg"
          onClick={() => onCollapse(!collapsed)}
          aria-expanded={!collapsed}
          data-testid="legend-collapse"
        >
          {collapsed ? <IconChevronRight size={16} /> : <IconChevronDown size={16} />}
          {collapsed ? `${overlays.length} indicators` : 'Collapse'}
        </button>
      ) : null}
    </div>
  );
}

export interface PaneActions {
  move(id: string, dir: -1 | 1): void;
  toggleMaximize(id: string): void;
}

const PaneRow = memo(
  function PaneRow({ canUp, canDown, maximized, actions, ...rest }: Omit<Parameters<typeof LegendRow>[0], 'pane'> & Omit<PaneControls, 'move' | 'maximize'> & { actions: PaneActions }): JSX.Element {
    const { id } = rest.row;
    return <LegendRow {...rest} pane={{ canUp, canDown, maximized, move: (dir) => actions.move(id, dir), maximize: () => actions.toggleMaximize(id) }} />;
  },
);

/** One legend per indicator pane, at the pane's top. While a pane is maximized only its legend shows. */
export function PaneLegends({ state, chartId, index, maxId, actions }: { state: LegendState; chartId: string; index: number; maxId: string | null; actions: PaneActions }): JSX.Element | null {
  const panes = useLiveValue(state.rows).filter((r) => !r.overlay);
  const tops = useLiveValue(state.tops);
  const order = [...panes].sort((a, b) => a.paneIndex - b.paneIndex).map((r) => r.id);
  return (
    <>
      {panes
        .filter((r) => !maxId || r.id === maxId)
        .map((r) => {
          const at = order.indexOf(r.id);
          return (
            <div key={r.id} className="nv-halo pointer-events-none absolute left-2 z-[1] max-w-[calc(100%-90px)] overflow-hidden" style={{ top: (tops[r.paneIndex] ?? 0) + 4 }}>
              <PaneRow row={r} chartId={chartId} index={index} canUp={at > 0} canDown={at < order.length - 1} maximized={r.id === maxId} actions={actions} />
            </div>
          );
        })}
    </>
  );
}
