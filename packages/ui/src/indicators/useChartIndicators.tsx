import type { Chart } from '@nova-charts/core';
import { getIndicator, IndicatorManager, onIndicatorsChange, registerBuiltInIndicators, type IndicatorInstance } from '@nova-charts/indicators';
import { useEffect, useMemo, useRef, useState, type MutableRefObject, type JSX } from 'react';
import { IconEyeOff } from '../icons';
import { useTerminal, useTerminalApi } from '../state/store';
import type { ChartSlot } from '../state/types';
import { OverlayLegends, PaneLegends, type PaneActions } from './IndicatorLegends';
import { legendState, reuseRows } from './legend-rows';
import { managers } from './registry';
import { ensureScripts } from './script-loader';

const NONE: IndicatorInstance[] = [];
function sync(mgr: IndicatorManager, list: readonly IndicatorInstance[]): void {
  ensureScripts(list);
  mgr.set(list);
}

/**
 * Owns the chart's IndicatorManager: keeps it in step with `slot.indicators` and
 * renders legends (overlay rows for the chart header, one block per indicator pane).
 * Legend values change with every crosshair move, so they live outside React state and
 * only the legend components follow them.
 */
export function useChartIndicators(chartRef: MutableRefObject<Chart | null>, slot: ChartSlot, index: number): { overlayLegend: JSX.Element | null; paneLegends: JSX.Element | null; maximized: boolean } {
  const api = useTerminalApi();
  const indexRef = useRef(index);
  indexRef.current = index;
  const mgrRef = useRef<IndicatorManager | null>(null);
  const [legends] = useState(legendState);
  const crossIndex = useRef<number | null>(null);
  const off = useTerminal((s) => !!s.indicatorsOff[slot.id]);
  const offRef = useRef(off);
  offRef.current = off;
  const listRef = useRef<readonly IndicatorInstance[]>(NONE);
  listRef.current = slot.indicators ?? NONE;
  const [collapsed, setCollapsed] = useState(false);
  const [maxId, setMaxId] = useState<string | null>(null);

  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    registerBuiltInIndicators();
    const mgr = new IndicatorManager(chart);
    mgrRef.current = mgr;
    managers.set(slot.id, mgr);
    let raf = 0;
    const refresh = (): void => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        legends.rows.set(reuseRows(legends.rows.get(), mgr.legend(crossIndex.current)));
        legends.tops.set(paneTops(chart));
      });
    };
    const offs = [
      chart.on('crosshairMove', (e) => {
        if (crossIndex.current === e.index) return;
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
        setMaxId(mgr.maximizedId());
        refresh();
      }),
    ];
    return () => {
      offs.forEach((f) => f());
      cancelAnimationFrame(raf);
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
    setMaxId(mgr.maximizedId());
    legends.rows.set(reuseRows(legends.rows.get(), mgr.legend(crossIndex.current)));
    // Pane positions are only final after the chart lays out on its next frame.
    const measure = (): void => legends.tops.set(paneTops(chart));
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
  }, [list, chartRef, off, legends]);

  const actions = useMemo<PaneActions>(
    () => ({
      move(id, dir) {
        // Reorder the instance list: swap with the neighbouring pane indicator (overlays keep their place).
        const cur = listRef.current;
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
        api.getState().updateChart({ indicators: next }, indexRef.current);
      },
      toggleMaximize(id) {
        mgrRef.current?.toggleMaximize(id);
        setMaxId(mgrRef.current?.maximizedId() ?? null);
      },
    }),
    [api],
  );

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
  if (total === 0) return { overlayLegend: null, paneLegends: null, maximized: false };
  // A maximized pane hides the others: show only its legend (the header is hidden by the caller).
  const maximized = !!maxId && !!list?.some((i) => i.id === maxId);
  return {
    overlayLegend: <OverlayLegends state={legends} chartId={slot.id} index={index} collapsed={collapsed} onCollapse={setCollapsed} />,
    paneLegends: <PaneLegends state={legends} chartId={slot.id} index={index} maxId={maximized ? maxId : null} actions={actions} />,
    maximized,
  };
}

function paneTops(chart: Chart): number[] {
  const t: number[] = [];
  for (let i = 0; i < chart.paneCount(); i++) t.push(chart.paneTop(i));
  return t;
}
