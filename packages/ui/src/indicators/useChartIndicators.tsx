import type { Chart } from '@nova-charts/core';
import { IndicatorManager, onIndicatorsChange, registerBuiltInIndicators, type IndicatorInstance, type IndicatorLegendRow } from '@nova-charts/indicators';
import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import { IconClose, IconEye, IconSettings } from '../icons';
import { cn, Tip } from '../primitives';
import { useTerminal, useTerminalApi } from '../state/store';
import type { ChartSlot } from '../state/types';
import { ensureScriptIndicator } from './scripts';

const NONE: IndicatorInstance[] = [];
function sync(mgr: IndicatorManager, list: readonly IndicatorInstance[]): void {
  for (const i of list) if (i.source !== undefined && i.type.startsWith('papaya:')) ensureScriptIndicator(i.type, i.source);
  mgr.set(list);
}

/** Indicator managers by chart slot id (automation, tests). */
const managers = new Map<string, IndicatorManager>();
export const indicatorRegistry = {
  get: (id: string | undefined): IndicatorManager | undefined => (id ? managers.get(id) : undefined),
};

function LegendRow({ row, chartId, index }: { row: IndicatorLegendRow; chartId: string; index: number }): JSX.Element {
  const api = useTerminalApi();
  const s = api.getState();
  const btn = 'inline-flex h-6 w-6 items-center justify-center rounded-sm text-muted hover:bg-hover hover:text-fg';
  return (
    <div className="nv-ind-row group pointer-events-auto flex max-w-full items-center gap-1.5 rounded-sm px-1 text-[13px] leading-5 hover:bg-surface/80" data-testid="indicator-legend" data-indicator={row.id}>
      <span className={cn('whitespace-nowrap', row.hidden ? 'text-muted line-through' : 'text-fg')}>{row.title}</span>
      {!row.hidden &&
        row.values.map((v, i) => (
          <span key={i} className="whitespace-nowrap tabular-nums" style={{ color: v.color }} title={v.title}>
            {v.text}
          </span>
        ))}
      <span className="hidden items-center group-focus-within:flex group-hover:flex">
        <Tip label={row.hidden ? 'Show' : 'Hide'}>
          <button type="button" className={btn} aria-label={`${row.hidden ? 'Show' : 'Hide'} ${row.title}`} onClick={() => s.updateIndicator(row.id, { hidden: !row.hidden }, index)}>
            <IconEye size={16} />
          </button>
        </Tip>
        <Tip label="Settings">
          <button type="button" className={btn} aria-label={`Settings for ${row.title}`} onClick={() => s.setUi({ indicatorSettings: { chartId, indicatorId: row.id } })} data-testid="indicator-settings-button">
            <IconSettings size={16} />
          </button>
        </Tip>
        <Tip label="Remove">
          <button type="button" className={btn} aria-label={`Remove ${row.title}`} onClick={() => s.removeIndicator(row.id, index)} data-testid="indicator-remove">
            <IconClose size={16} />
          </button>
        </Tip>
      </span>
    </div>
  );
}

/**
 * Owns the chart's IndicatorManager: keeps it in step with `slot.indicators` and
 * renders legends (overlay rows for the chart header, one block per indicator pane).
 */
export function useChartIndicators(chartRef: MutableRefObject<Chart | null>, slot: ChartSlot, index: number): { overlayLegend: JSX.Element | null; paneLegends: JSX.Element | null } {
  const api = useTerminalApi();
  const indexRef = useRef(index);
  indexRef.current = index;
  const mgrRef = useRef<IndicatorManager | null>(null);
  const [rows, setRows] = useState<IndicatorLegendRow[]>([]);
  const [tops, setTops] = useState<number[]>([]);
  const crossIndex = useRef<number | null>(null);
  const off = useTerminal((s) => !!s.indicatorsOff[slot.id]);
  const offRef = useRef(off);
  offRef.current = off;
  const listRef = useRef<readonly IndicatorInstance[]>(NONE);
  listRef.current = slot.indicators ?? NONE;
  const raf = useRef(0);

  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    registerBuiltInIndicators();
    const mgr = new IndicatorManager(chart);
    mgrRef.current = mgr;
    managers.set(slot.id, mgr);
    const refresh = (): void => {
      cancelAnimationFrame(raf.current);
      raf.current = requestAnimationFrame(() => {
        setRows(mgr.legend(crossIndex.current));
        const t: number[] = [];
        for (let i = 0; i < chart.paneCount(); i++) t.push(chart.paneTop(i));
        setTops((prev) => (prev.length === t.length && prev.every((v, i) => v === t[i]) ? prev : t));
      });
    };
    const offs = [
      chart.on('crosshairMove', (e) => {
        crossIndex.current = e.index;
        refresh();
      }),
      chart.on('dataChange', refresh),
      chart.on('resize', refresh),
      chart.on('priceScaleChange', refresh),
      // Double-click the chart: clear every indicator off the canvas (panes, lines, legends); again to restore.
      chart.on('doubleClick', () => {
        const s = api.getState();
        if (!(s.layout.charts[indexRef.current]?.indicators ?? []).length) return;
        s.toggleIndicatorsOff(slot.id);
      }),
      // A script was edited or a definition replaced: rebuild affected indicators.
      onIndicatorsChange(() => {
        sync(mgr, offRef.current ? NONE : listRef.current);
        refresh();
      }),
    ];
    return () => {
      offs.forEach((f) => f());
      cancelAnimationFrame(raf.current);
      mgr.destroy();
      managers.delete(slot.id);
      mgrRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slot.id]);

  const list = slot.indicators;
  useEffect(() => {
    const mgr = mgrRef.current;
    const chart = chartRef.current;
    if (!mgr || !chart) return;
    sync(mgr, off ? NONE : (list ?? NONE));
    setRows(mgr.legend(crossIndex.current));
    const t: number[] = [];
    for (let i = 0; i < chart.paneCount(); i++) t.push(chart.paneTop(i));
    setTops(t);
  }, [list, chartRef, off]);

  const overlays = rows.filter((r) => r.overlay);
  const panes = rows.filter((r) => !r.overlay);
  const total = list?.length ?? 0;
  if (off && total > 0) {
    return {
      overlayLegend: (
        <button
          type="button"
          className="pointer-events-auto mt-0.5 inline-flex items-center gap-1.5 rounded-full border border-line bg-surface/90 px-2.5 py-0.5 text-[12px] text-muted hover:text-fg"
          onClick={() => api.getState().toggleIndicatorsOff(slot.id)}
          data-testid="indicators-off-pill"
        >
          <IconEye size={14} /> {total} indicator{total > 1 ? 's' : ''} hidden · show
        </button>
      ),
      paneLegends: null,
    };
  }
  return {
    overlayLegend: overlays.length ? (
      <div className="flex flex-col items-start">
        {overlays.map((r) => (
          <LegendRow key={r.id} row={r} chartId={slot.id} index={index} />
        ))}
      </div>
    ) : null,
    paneLegends: panes.length ? (
      <>
        {panes.map((r) => (
          <div key={r.id} className="pointer-events-none absolute left-2 z-[1]" style={{ top: (tops[r.paneIndex] ?? 0) + 4 }}>
            <LegendRow row={r} chartId={slot.id} index={index} />
          </div>
        ))}
      </>
    ) : null,
  };
}
