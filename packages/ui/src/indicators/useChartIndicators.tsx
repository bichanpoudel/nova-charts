import type { Chart } from '@nova-charts/core';
import { IndicatorManager, onIndicatorsChange, registerBuiltInIndicators, type IndicatorInstance, type IndicatorLegendRow } from '@nova-charts/indicators';
import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import { getIndicator } from '@nova-charts/indicators';
import { IconChevronDown, IconChevronRight, IconEyeOff } from '../icons';
import { useTerminal, useTerminalApi } from '../state/store';
import type { ChartSlot } from '../state/types';
import { LegendRow, type PaneControls } from './LegendRow';
import { managers } from './registry';
import { ensureScriptIndicator } from './scripts';

const NONE: IndicatorInstance[] = [];
function sync(mgr: IndicatorManager, list: readonly IndicatorInstance[]): void {
  for (const i of list) if (i.source !== undefined && i.type.startsWith('papaya:')) ensureScriptIndicator(i.type, i.source);
  mgr.set(list);
}

/**
 * Owns the chart's IndicatorManager: keeps it in step with `slot.indicators` and
 * renders legends (overlay rows for the chart header, one block per indicator pane).
 */
export function useChartIndicators(chartRef: MutableRefObject<Chart | null>, slot: ChartSlot, index: number): { overlayLegend: JSX.Element | null; paneLegends: JSX.Element | null; maximized: boolean } {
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
  const [collapsed, setCollapsed] = useState(false);
  const [maxId, setMaxId] = useState<string | null>(null);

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
      chart.on('layout', refresh),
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
    // Pane positions are only final after the chart lays out on its next frame.
    const measure = (): void => {
      const t: number[] = [];
      for (let i = 0; i < chart.paneCount(); i++) t.push(chart.paneTop(i));
      setTops((prev) => (prev.length === t.length && prev.every((v, i) => v === t[i]) ? prev : t));
    };
    measure();
    let r2 = 0;
    const r1 = requestAnimationFrame(() => {
      measure();
      r2 = requestAnimationFrame(measure);
    });
    return () => {
      cancelAnimationFrame(r1);
      cancelAnimationFrame(r2);
    };
  }, [list, chartRef, off]);

  const overlays = rows.filter((r) => r.overlay);
  const panes = rows.filter((r) => !r.overlay);
  const total = list?.length ?? 0;
  if (off && total > 0) {
    return {
      overlayLegend: (
        <button
          type="button"
          className="pointer-events-auto mt-0.5 inline-flex h-6 items-center gap-1 rounded-sm px-1 text-[13px] text-muted/70 hover:bg-hover hover:text-fg"
          onClick={() => api.getState().toggleIndicatorsOff(slot.id)}
          title="Indicators are hidden (double-click the chart). Click to show them."
          aria-label={`Show ${total} hidden indicator${total > 1 ? 's' : ''}`}
          data-testid="indicators-off-pill"
        >
          <IconEyeOff size={15} /> {total}
        </button>
      ),
      paneLegends: null,
      maximized: false,
    };
  }
  // A maximized pane hides the others: show only its legend (the header is hidden by the caller).
  const maximized = !!maxId && mgrRef.current?.maximizedId() === maxId && rows.some((r) => r.id === maxId);
  const paneIds = rows.filter((r) => !r.overlay).sort((a, b) => a.paneIndex - b.paneIndex).map((r) => r.id);
  const movePane = (id: string, dir: -1 | 1): void => {
    // Reorder the instance list: swap with the neighbouring pane indicator (overlays keep their place).
    const cur = list ?? NONE;
    const isPane = (i: IndicatorInstance): boolean => getIndicator(i.type)?.overlay === false;
    const order = cur.filter(isPane).map((i) => i.id);
    const at = order.indexOf(id);
    const to = at + dir;
    if (at < 0 || to < 0 || to >= order.length) return;
    [order[at], order[to]] = [order[to]!, order[at]!];
    let k = 0;
    const next = cur.map((i) => {
      if (!isPane(i)) return i;
      const want = order[k++];
      return cur.find((x) => x.id === want) ?? i;
    });
    api.getState().updateChart({ indicators: next }, index);
  };
  const controls = (id: string): PaneControls => {
    const at = paneIds.indexOf(id);
    return {
      canUp: at > 0,
      canDown: at >= 0 && at < paneIds.length - 1,
      maximized: mgrRef.current?.maximizedId() === id,
      move: (dir) => movePane(id, dir),
      maximize: () => {
        mgrRef.current?.toggleMaximize(id);
        setMaxId(mgrRef.current?.maximizedId() ?? null);
        setRows(mgrRef.current?.legend(crossIndex.current) ?? []);
      },
    };
  };
  return {
    overlayLegend: overlays.length ? (
      <div className="flex flex-col items-start">
        {!collapsed && overlays.map((r) => <LegendRow key={r.id} row={r} chartId={slot.id} index={index} />)}
        {overlays.length > 1 || collapsed ? (
          <button
            type="button"
            className="pointer-events-auto mt-0.5 inline-flex h-7 items-center gap-1 rounded-sm px-1 text-[13px] text-muted hover:bg-hover hover:text-fg"
            onClick={() => setCollapsed(!collapsed)}
            aria-expanded={!collapsed}
            data-testid="legend-collapse"
          >
            {collapsed ? <IconChevronRight size={16} /> : <IconChevronDown size={16} />}
            {collapsed ? `${overlays.length} indicators` : 'Collapse'}
          </button>
        ) : null}
      </div>
    ) : null,
    paneLegends: panes.length ? (
      <>
        {panes.filter((r) => !maximized || r.id === maxId).map((r) => (
          <div key={r.id} className="nv-halo pointer-events-none absolute left-2 z-[1] max-w-[calc(100%-90px)] overflow-hidden" style={{ top: (tops[r.paneIndex] ?? 0) + 4 }}>
            <LegendRow row={r} chartId={slot.id} index={index} pane={controls(r.id)} />
          </div>
        ))}
      </>
    ) : null,
    maximized,
  };
}
