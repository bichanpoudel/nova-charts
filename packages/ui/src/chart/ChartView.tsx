import { BRAND } from '@nova-charts/core';
import { BrandMark } from '../icons';
import * as ContextMenu from '@radix-ui/react-context-menu';
import { BellPlus, CalendarDays, ClipboardPaste, Copy, GitCompareArrows, RotateCcw, Settings } from 'lucide-react';
import {
  applyChartStyle,
  createTheme,
  resolveTheme,
  BarStore,
  chartStyleInfo,
  createChart,
  parseInterval,
  type Bar,
  type Chart,
  type HitRegion,
  type PriceScaleMode,
  type Series,
  type ThemeMode,
} from '@nova-charts/core';
import { extendedHoursPredicate, sliceColumns, type DataAdapter, type SymbolInfo } from '@nova-charts/data';
import type { DrawingManager } from '@nova-charts/drawings';
import { memo, useCallback, useEffect, useRef, useState, type JSX } from 'react';
import { Kbd } from '../primitives';
import { accentFor } from '../color-themes';
import { cn, shortcutLabel } from '../utils';

import { useTerminal, useTerminalApi } from '../state/store';
import type { ChartSlot } from '../state/types';
import { useChartDrawings } from '../drawings/useChartDrawings';
import { useChartIndicators } from '../indicators/useChartIndicators';
import { paintAlertLines } from '../alerts-logic';

import { ReplayBar } from './ReplayBar';
import { EventMarkers } from './events';
import { useSymbolEvents } from './events-data';

import { LiveChartHeader } from './LiveChartHeader';
import { barReadout } from './bar-readout';
import { preloadParts } from '../lazy/parts';
import { COMPARE_COLORS } from './compare-colors';

import { applyRange, barsForRange, rangeInfo } from './ranges';
import { chartRegistry } from './registry';

export interface ChartViewProps {
  slot: ChartSlot;
  index: number;
  active: boolean;
  showFrame: boolean;
  adapter: DataAdapter;
  theme: ThemeMode;
  /** Show the open-source attribution link. */
  attribution?: boolean;
}

/** Bars to load per interval unit when no range was requested. */
function defaultCount(interval: string): number {
  const p = parseInterval(interval);
  if (p.unit === 'W') return 1000;
  if (p.unit === 'M') return 400;
  return p.isDaily ? 2500 : 3000;
}

const hexAlpha = (c: string, a: number): string => {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(c);
  return m ? `rgba(${parseInt(m[1]!, 16)},${parseInt(m[2]!, 16)},${parseInt(m[3]!, 16)},${a})` : c;
};

type LoadState = { kind: 'loading' } | { kind: 'ready' } | { kind: 'error'; message: string } | { kind: 'empty' };

/** A compare overlay on the chart. */
interface CompareSeries {
  series: Series;
  /** The main series load this overlay's data was fetched for. */
  loadedFor: LoadState | null;
}

/** One chart of the grid. Memoised: it renders when its own slot or settings change, not with its neighbours. */
export const ChartView = memo(function ChartView({ slot, index, active, showFrame, adapter, theme, attribution = false }: ChartViewProps): JSX.Element {
  const api = useTerminalApi();
  const zoomAnchor = useTerminal((s) => s.prefs.zoomAnchor);
  const rightOffset = useTerminal((s) => s.prefs.rightOffset);
  const clockZone = useTerminal((s) => s.prefs.clockZone);
  const rangeRequest = useTerminal((s) => s.rangeRequest);
  const dateRequest = useTerminal((s) => s.dateRequest);
  const host = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<Chart | null>(null);
  const mainRef = useRef<Series | null>(null);
  const volRef = useRef<Series | null>(null);
  const rawRef = useRef<BarStore>(new BarStore());
  const crossActive = useRef(false);
  const compareRefs = useRef(new Map<string, CompareSeries>());
  const [info, setInfo] = useState<SymbolInfo | null>(null);
  const [load, setLoad] = useState<LoadState>({ kind: 'loading' });
  // Changes with every crosshair move and tick: only the header follows it.
  const [readout] = useState(barReadout);
  const [styleNote, setStyleNote] = useState<string | null>(null);
  const [countOverride, setCountOverride] = useState<number | null>(null);
  const [attempt, setAttempt] = useState(0);
  const pendingRange = useRef<{ id: ReturnType<typeof rangeInfo>['id']; need: number } | null>(null);
  /** What the bars on the chart were requested as: a range must wait until its own bars are here. */
  const loaded = useRef({ symbol: '', interval: '', count: 0 });
  const pendingDate = useRef<number | null>(null);
  const [menuRegion, setMenuRegion] = useState<{ region: HitRegion; price: number | null; drawingId: string | null } | null>(null);

  // ---- chart lifecycle -----------------------------------------------------------
  useEffect(() => {
    if (!host.current) return;
    const chart = createChart(host.current, {
      theme,
      legend: { visible: false },
      zoom: { anchor: zoomAnchor },
      timeScale: { rightOffset },
      ariaLabel: 'Price chart',
    });
    const main = chart.addSeries('candles');
    const vol = chart.addSeries('volume', {}, { shareDataWith: main });
    const compares = compareRefs.current;
    chartRef.current = chart;
    mainRef.current = main;
    volRef.current = vol;
    chartRegistry.set(slot.id, chart);
    let raf = 0;
    const off = chart.on('crosshairMove', (e) => {
      crossActive.current = e.index !== null;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const st = main.store;
        const j = e.index !== null ? main.indexFor(e.index) : st.length - 1;
        const b = st.at(j >= 0 ? j : st.length - 1) ?? null;
        const prev = j > 0 ? st.close[j - 1]! : null;
        readout.set({ bar: b, prev });
      });
    });
    return () => {
      off();
      cancelAnimationFrame(raf);
      chartRegistry.delete(slot.id);
      chart.destroy();
      chartRef.current = null;
      compares.clear();
    };
    // Created once per slot; options are synced by the effects below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slot.id]);

  const look = useTerminal((s) => s.prefs.chart);
  const colorTheme = useTerminal((s) => s.prefs.colorTheme);
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    const base = resolveTheme(theme);
    const o: Parameters<typeof createTheme>[1] = { fontSize: look.fontSize };
    if (look.upColor) Object.assign(o, { up: look.upColor, volumeUp: hexAlpha(look.upColor, 0.45) });
    if (look.downColor) Object.assign(o, { down: look.downColor, volumeDown: hexAlpha(look.downColor, 0.45) });
    if (look.background) Object.assign(o, { background: look.background });
    const accent = accentFor(theme, colorTheme);
    if (accent) Object.assign(o, { line: accent, areaTop: hexAlpha(accent, 0.3), areaBottom: hexAlpha(accent, 0), paneSeparatorHover: hexAlpha(accent, 0.55) });
    chart.setTheme(createTheme(base, o));
    chart.applyOptions({ grid: { vertical: look.gridVertical, horizontal: look.gridHorizontal }, crosshair: { mode: look.crosshair } });
    mainRef.current?.applyOptions({ priceLineVisible: look.showPriceLine, countdown: look.showCountdown });
    volRef.current?.applyOptions({ visible: look.showVolume });
  }, [theme, look, colorTheme]);
  const events = useSymbolEvents(adapter, look.showEvents ? info : null);
  const drawingsUi = useChartDrawings(chartRef, slot, active);
  const indicatorsUi = useChartIndicators(chartRef, slot, index);
  useEffect(() => chartRef.current?.applyOptions({ zoom: { anchor: zoomAnchor }, timeScale: { rightOffset } }), [zoomAnchor, rightOffset]);
  useEffect(() => {
    const c = chartRef.current;
    if (!c || !info) return;
    c.applyOptions({ timeZone: clockZone === 'exchange' ? info.timezone : clockZone });
  }, [clockZone, info]);

  // ---- styled rendering -------------------------------------------------------------
  const replay = useTerminal((s) => (s.replay?.chartId === slot.id ? s.replay : null));
  const replayRef = useRef(replay);
  replayRef.current = replay;
  const renderStyled = useCallback(() => {
    const main = mainRef.current;
    const full = rawRef.current;
    if (!main || !info) return;
    const r = replayRef.current;
    let raw = full;
    if (r && r.phase === 'on' && r.index < full.length - 1) {
      raw = new BarStore();
      raw.setColumns(sliceColumns(full.toColumnsCopy(), 0, r.index + 1));
    }
    const styled = applyChartStyle(raw, slot.style, { minMove: info.minMove });
    if (!styled) {
      setStyleNote(`${chartStyleInfo(slot.style).label} needs trade-level (order-flow) data, which this data source does not provide. Showing candles instead.`);
      main.setType('candles');
      main.setData(raw.toColumnsCopy());
      return;
    }
    setStyleNote(null);
    main.setType(styled.seriesType);
    main.applyOptions({ precision: info.pricePrecision, ...(styled.boxSize !== undefined ? { boxSize: styled.boxSize } : {}) });
    main.setData(styled.bars === raw ? raw.toColumnsCopy() : styled.bars);
  }, [info, slot.style]);

  const isTransform = slot.style === 'heikin-ashi' || chartStyleInfo(slot.style).nonTimeBased === true;
  // Live bars arrive long after the effect that subscribed: they must use the current style, not that render's.
  const liveStyle = useRef({ renderStyled, isTransform });
  liveStyle.current = { renderStyled, isTransform };

  // ---- data loading ---------------------------------------------------------------------
  useEffect(() => {
    let cancelled = false;
    let sub: string | null = null;
    let raf = 0;
    setLoad({ kind: 'loading' });
    (async () => {
      try {
        const si = await adapter.resolveSymbol(slot.symbol);
        const count = countOverride ?? defaultCount(slot.interval);
        const { bars } = await adapter.getBars(si, slot.interval, 0, Date.now(), { countBack: count, firstRequest: true, extendedHours: slot.extendedHours });
        if (cancelled) return;
        if (bars.length === 0) {
          setInfo(si);
          setLoad({ kind: 'empty' });
          return;
        }
        rawRef.current = new BarStore();
        rawRef.current.setColumns(bars);
        loaded.current = { symbol: slot.symbol, interval: slot.interval, count };
        setInfo(si);
        setLoad({ kind: 'ready' });
        const onBar = (b: Bar): void => {
          rawRef.current.update(b);
          const main = mainRef.current;
          if (!main) return;
          if (replayRef.current?.phase === 'on') return;
          cancelAnimationFrame(raf);
          raf = requestAnimationFrame(() => {
            if (liveStyle.current.isTransform) liveStyle.current.renderStyled();
            if (!crossActive.current) {
              const st = main.store;
              readout.set({ bar: st.last() ?? null, prev: st.length > 1 ? st.close[st.length - 2]! : null });
            }
          });
          if (!liveStyle.current.isTransform) main.update(b);
        };
        sub = adapter.subscribe(si, slot.interval, onBar, { extendedHours: slot.extendedHours });
      } catch (e) {
        if (!cancelled) setLoad({ kind: 'error', message: (e as Error).message });
      }
    })();
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      if (sub) adapter.unsubscribe(sub);
    };
  }, [readout, adapter, slot.symbol, slot.interval, slot.extendedHours, countOverride, attempt]);

  // ---- bar replay --------------------------------------------------------------------
  useEffect(() => {
    if (load.kind !== 'ready') return;
    renderStyled();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [replay?.phase, replay?.index]);
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart || replay?.phase !== 'pick') return;
    return chart.on('click', (e) => {
      const n = rawRef.current.length;
      if (n < 2) return;
      api.getState().setReplay({ chartId: slot.id, phase: 'on', index: Math.max(1, Math.min(n - 2, Math.round(e.index))), playing: false });
    });
  }, [replay?.phase, slot.id, api]);
  useEffect(() => {
    if (!replay || replay.phase !== 'on' || !replay.playing) return;
    const t = setInterval(() => {
      const r = api.getState().replay;
      if (!r || r.chartId !== slot.id) return;
      if (r.index >= rawRef.current.length - 1) api.getState().setReplay({ playing: false });
      else api.getState().setReplay({ index: r.index + 1 });
    }, 1000 / replay.speed);
    return () => clearInterval(t);
  }, [replay?.phase, replay?.playing, replay?.speed, slot.id, api]); // eslint-disable-line react-hooks/exhaustive-deps
  // leaving replay restores the full, live data
  const wasReplaying = useRef(false);
  useEffect(() => {
    if (replay) wasReplaying.current = true;
    else if (wasReplaying.current && load.kind === 'ready') {
      wasReplaying.current = false;
      renderStyled();
      chartRef.current?.timeScale().scrollToRealtime();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [replay]);

  // ---- alert lines ----------------------------------------------------------------------
  const alerts = useTerminal((s) => s.prefs.alerts);
  const alertsRef = useRef(alerts);
  alertsRef.current = alerts;
  const symbolRef = useRef(slot.symbol);
  symbolRef.current = slot.symbol;
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    return chart.addLayerRenderer((ctx, c) => paintAlertLines(ctx, c, alertsRef.current, symbolRef.current));
  }, [slot.id]);
  useEffect(() => chartRef.current?.requestRedraw('drawings'), [alerts, slot.symbol]);

  // Apply style + symbol metadata whenever data or style changes.
  useEffect(() => {
    if (load.kind !== 'ready' || !info) return;
    renderStyled();
    const chart = chartRef.current;
    if (!chart) return;
    volRef.current?.applyOptions({ visible: info.hasVolume && api.getState().prefs.chart.showVolume });
    chart.setBarShading(slot.extendedHours ? extendedHoursPredicate(info) : null);
    chart.applyOptions({ interval: slot.interval.endsWith('T') ? undefined : slot.interval, ariaLabel: `${info.name}, ${slot.interval} chart` });
    const want = pendingRange.current;
    const got = loaded.current;
    // This also runs when the interval changes, while the previous interval's bars are still loaded.
    if (want && got.symbol === slot.symbol && got.interval === rangeInfo(want.id).interval && got.count >= want.need) {
      applyRange(chart, want.id);
      pendingRange.current = null;
    }
    if (pendingDate.current !== null) {
      chart.timeScale().scrollToTime(pendingDate.current);
      pendingDate.current = null;
    }
    const st = mainRef.current?.store;
    if (st && st.length > 0) readout.set({ bar: st.last() ?? null, prev: st.length > 1 ? st.close[st.length - 2]! : null });
  }, [load, info, renderStyled, slot.symbol, slot.extendedHours, slot.interval, api, readout]);

  // The first chart is up (or cannot be): fetch the code of dialogs and panels in the background.
  useEffect(() => {
    if (load.kind !== 'loading') preloadParts();
  }, [load.kind]);

  // ---- scale settings ---------------------------------------------------------------------
  useEffect(() => {
    const c = chartRef.current;
    if (!c) return;
    const ps = c.priceScale('right');
    ps.setMode(slot.scaleMode as PriceScaleMode);
    ps.setInverted(slot.inverted);
    c.setPriceScaleLock(slot.lockRatio);
  }, [slot.scaleMode, slot.inverted, slot.lockRatio]);

  // ---- compare overlays ---------------------------------------------------------------------
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart || load.kind !== 'ready') return;
    const refs = compareRefs.current;
    for (const [sym, c] of refs) {
      if (!slot.compare.includes(sym)) {
        chart.removeSeries(c.series);
        refs.delete(sym);
      }
    }
    slot.compare.forEach((sym, i) => {
      let c = refs.get(sym);
      if (!c) {
        c = { series: chart.addSeries('line', { title: sym.split(':')[1] ?? sym, lineColor: COMPARE_COLORS[i % COMPARE_COLORS.length], lineWidth: 1.5, priceLineVisible: false, countdown: false }), loadedFor: null };
        refs.set(sym, c);
      }
      // Fetch once per load of the main series: a new interval or range needs new overlay bars too.
      if (c.loadedFor === load) return;
      c.loadedFor = load;
      const entry = c;
      void (async () => {
        try {
          const si = await adapter.resolveSymbol(sym);
          const { bars } = await adapter.getBars(si, slot.interval, 0, Date.now(), { countBack: rawRef.current.length || defaultCount(slot.interval) });
          // Removed, or asked again for another interval, while this was on its way.
          if (refs.get(sym) === entry && entry.loadedFor === load) entry.series.setData(bars);
        } catch (e) {
          console.warn(`Could not load ${sym} to compare`, e);
          if (refs.get(sym) !== entry || entry.loadedFor !== load) return;
          // The bars still plotted are from before this load: better none than wrong ones.
          entry.series.setData([]);
          entry.loadedFor = null;
          api.getState().notify(`Could not load ${sym} to compare`, 'error');
        }
      })();
    });
  }, [slot.compare, slot.interval, load, adapter, api]);

  // ---- range / go-to-date requests ----------------------------------------------------------------
  useEffect(() => {
    if (!rangeRequest || rangeRequest.chartId !== slot.id) return;
    const r = rangeInfo(rangeRequest.range);
    const need = barsForRange(r.id);
    pendingRange.current = { id: r.id, need };
    // While another symbol or interval is still loading, the bars on screen are not the ones to zoom.
    const stale = loaded.current.symbol !== slot.symbol || loaded.current.interval !== r.interval;
    if (r.interval !== slot.interval || stale || need > loaded.current.count) {
      setCountOverride(need);
      if (r.interval !== slot.interval) api.getState().updateChart({ interval: r.interval }, index);
    } else if (chartRef.current) {
      applyRange(chartRef.current, r.id);
      pendingRange.current = null;
    }
    // Only react to new requests.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rangeRequest?.nonce]);

  useEffect(() => {
    if (!dateRequest || dateRequest.chartId !== slot.id) return;
    const raw = rawRef.current;
    const t = dateRequest.time;
    if (raw.length > 0 && t < raw.time[0]!) {
      const ms = parseInterval(slot.interval).ms;
      const need = Math.min(200_000, Math.ceil((Date.now() - t) / ms) + 200);
      pendingDate.current = t;
      setCountOverride(need);
    } else chartRef.current?.timeScale().scrollToTime(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dateRequest?.nonce]);

  // Reset the count override when symbol/interval change by the user.
  useEffect(() => {
    // A range still waiting for its bars is dropped when another interval is picked.
    if (pendingRange.current && rangeInfo(pendingRange.current.id).interval !== slot.interval) pendingRange.current = null;
    setCountOverride((c) => (pendingRange.current ? c : null));
  }, [slot.symbol, slot.interval]);

  // ---- context menu ---------------------------------------------------------------------
  const onContextMenu = (e: React.MouseEvent): void => {
    const c = chartRef.current;
    if (!c || !host.current) return;
    const r = host.current.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    const region = c.hitRegion(x, y);
    const pane = c.pane(Math.max(0, region.paneIndex));
    const price = pane && region.kind === 'pane' ? pane.gridScale().yToPrice(y - pane.top) : null;
    const m = drawingsUi.mgrRef.current;
    const drawingId = region.kind === 'pane' && m ? m.hitTest(x, y) : null;
    if (drawingId && m && !m.getSelection().includes(drawingId)) m.setSelection([drawingId]);
    setMenuRegion({ region, price, drawingId });
    api.getState().setActive(index);
  };

  const s = api.getState();
  const setMode = (m: PriceScaleMode): void => s.updateChart({ scaleMode: m }, index);
  const region = menuRegion?.region.kind ?? 'pane';

  return (
    <div
      className={cn('relative min-h-0 min-w-0 overflow-hidden bg-bg', showFrame && 'outline outline-1 -outline-offset-1', showFrame && (active ? 'outline-accent' : 'outline-line'))}
      onPointerDownCapture={() => api.getState().setActive(index)}
      style={{ ['--chart-bg' as string]: look.background ?? resolveTheme(theme).background }}
      data-testid={`chart-${index}`}
      data-active={active || undefined}
    >
      <ContextMenu.Root>
        <ContextMenu.Trigger asChild>
          <div ref={host} className="absolute inset-0" onContextMenu={onContextMenu} />
        </ContextMenu.Trigger>
        <ContextMenu.Portal>
          <ContextMenu.Content className="nv-menu" collisionPadding={8}>
            {menuRegion?.drawingId && drawingsUi.mgrRef.current ? (
              <DrawingMenu id={menuRegion.drawingId} chartId={slot.id} mgr={drawingsUi.mgrRef.current} />
            ) : region === 'price-axis' ? (
              <>
                <ContextMenu.Label className="nv-label">Price scale</ContextMenu.Label>
                {(['normal', 'log', 'percent', 'indexed'] as const).map((m) => (
                  <ContextMenu.Item key={m} className="nv-item" onSelect={() => setMode(m)}>
                    <span className="flex-1">{{ normal: 'Regular', log: 'Logarithmic', percent: 'Percent', indexed: 'Indexed to 100' }[m]}</span>
                    {slot.scaleMode === m && <span className="text-accent">✓</span>}
                  </ContextMenu.Item>
                ))}
                <ContextMenu.Separator className="nv-sep" />
                <ContextMenu.Item className="nv-item" onSelect={() => s.updateChart({ inverted: !slot.inverted }, index)}>
                  <span className="flex-1">Invert scale</span>
                  {slot.inverted && <span className="text-accent">✓</span>}
                </ContextMenu.Item>
                <ContextMenu.Item className="nv-item" onSelect={() => chartRef.current?.priceScale('right').reset()}>
                  Auto-fit price scale
                </ContextMenu.Item>
              </>
            ) : region === 'time-axis' ? (
              <>
                <ContextMenu.Label className="nv-label">Time scale</ContextMenu.Label>
                <ContextMenu.Item className="nv-item" onSelect={() => {
                  api.getState().leaveRange(slot.id);
                  chartRef.current?.timeScale().reset();
                }}>
                  Reset time scale
                </ContextMenu.Item>
                <ContextMenu.Item className="nv-item" onSelect={() => {
                  api.getState().leaveRange(slot.id);
                  chartRef.current?.timeScale().fitContent();
                }}>
                  Fit all data
                </ContextMenu.Item>
                <ContextMenu.Item className="nv-item" onSelect={() => s.setUi({ goToDateOpen: true })}>
                  Go to date…
                </ContextMenu.Item>
              </>
            ) : (
              <>
                {menuRegion?.price !== null && menuRegion?.price !== undefined && info && (
                  <>
                    <ContextMenu.Item className="nv-item" onSelect={() => s.setUi({ alertDialog: { price: +menuRegion.price!.toFixed(info.pricePrecision) } })} data-testid="menu-add-alert">
                      <BellPlus size={18} strokeWidth={1.5} aria-hidden />
                      <span className="flex-1">Add alert at {menuRegion.price.toFixed(info.pricePrecision)}</span>
                      <Kbd>{shortcutLabel('Alt+A')}</Kbd>
                    </ContextMenu.Item>
                    <ContextMenu.Item className="nv-item" onSelect={() => void navigator.clipboard?.writeText(menuRegion.price!.toFixed(info.pricePrecision))}>
                      <Copy size={18} strokeWidth={1.5} aria-hidden />
                      <span className="flex-1">Copy price {menuRegion.price.toFixed(info.pricePrecision)}</span>
                    </ContextMenu.Item>
                    <ContextMenu.Separator className="nv-sep" />
                  </>
                )}
                <ContextMenu.Item className="nv-item" onSelect={() => chartRef.current?.resetScales()}>
                  <RotateCcw size={18} strokeWidth={1.5} aria-hidden />
                  <span className="flex-1">Reset chart view</span>
                  <Kbd>{shortcutLabel('Alt+R')}</Kbd>
                </ContextMenu.Item>
                <ContextMenu.Item className="nv-item" onSelect={() => drawingsUi.mgrRef.current?.paste()}>
                  <ClipboardPaste size={18} strokeWidth={1.5} aria-hidden />
                  <span className="flex-1">Paste drawings</span>
                  <Kbd>{shortcutLabel('Ctrl+V')}</Kbd>
                </ContextMenu.Item>
                <ContextMenu.Separator className="nv-sep" />
                <ContextMenu.Item className="nv-item" onSelect={() => s.openSearch('compare')}>
                  <GitCompareArrows size={18} strokeWidth={1.5} aria-hidden />
                  <span className="flex-1">Compare or add symbol…</span>
                </ContextMenu.Item>
                <ContextMenu.Item className="nv-item" onSelect={() => s.setUi({ goToDateOpen: true })}>
                  <CalendarDays size={18} strokeWidth={1.5} aria-hidden />
                  <span className="flex-1">Go to date…</span>
                  <Kbd>{shortcutLabel('Alt+G')}</Kbd>
                </ContextMenu.Item>
                <ContextMenu.Separator className="nv-sep" />
                <ContextMenu.Item className="nv-item" onSelect={() => s.setUi({ settingsOpen: true })}>
                  <Settings size={18} strokeWidth={1.5} aria-hidden />
                  <span className="flex-1">Settings…</span>
                </ContextMenu.Item>
              </>
            )}
          </ContextMenu.Content>
        </ContextMenu.Portal>
      </ContextMenu.Root>

      {drawingsUi.overlay}
      {replay && <ReplayBar chartId={slot.id} total={rawRef.current.length} />}
      {indicatorsUi.paneLegends}
      {look.showEvents && load.kind === 'ready' && <EventMarkers chart={chartRef.current} events={events} />}
      {attribution && (
        <a
          href={BRAND.homepage}
          target="_blank"
          rel="noopener noreferrer"
          className="group/attr absolute bottom-9 left-3 z-[1] inline-flex h-8 items-center gap-1.5 rounded-md px-1.5 text-[13px] text-muted/60 transition-colors hover:bg-surface/90 hover:text-fg focus-visible:bg-surface/90 focus-visible:text-fg"
          title={`${BRAND.name} is open source (${BRAND.license}). View the code on GitHub.`}
          aria-label={`${BRAND.name}, open source`}
          data-testid="attribution"
        >
          <BrandMark size={22} mono />
          {/* The name only appears on hover or keyboard focus; otherwise just the mark. */}
          <span className="max-w-0 overflow-hidden whitespace-nowrap opacity-0 transition-all duration-200 group-hover/attr:max-w-[220px] group-hover/attr:opacity-100 group-focus-visible/attr:max-w-[220px] group-focus-visible/attr:opacity-100">
            {BRAND.name} · open source
          </span>
        </a>
      )}
      {!indicatorsUi.maximized && <LiveChartHeader
        extra={indicatorsUi.overlayLegend}
        readout={readout}
        volume={
          info?.hasVolume
            ? {
                visible: look.showVolume,
                onToggle: () => api.getState().setPrefs({ chart: { ...api.getState().prefs.chart, showVolume: !look.showVolume } }),
                onSettings: () => api.getState().setUi({ settingsOpen: true }),
              }
            : null
        }
        info={info}
        interval={slot.interval}
        compare={slot.compare}
        onSymbolClick={() => {
          api.getState().setActive(index);
          api.getState().openSearch('symbol');
        }}
        onRemoveCompare={(sym) => s.updateChart({ compare: slot.compare.filter((x) => x !== sym) }, index)}
      />}

      {load.kind === 'loading' && (
        <div className="pointer-events-none absolute inset-x-0 top-14 flex flex-col gap-2 px-4" aria-live="polite" data-testid="chart-loading">
          <span className="sr-only">Loading chart data</span>
          <div className="h-3 w-1/3 animate-pulse rounded bg-hover" />
          <div className="h-3 w-1/4 animate-pulse rounded bg-hover" />
        </div>
      )}
      {load.kind === 'error' && (
        <div role="alert" className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-6 text-center">
          <div className="font-semibold">Couldn’t load {slot.symbol}</div>
          <div className="max-w-sm text-muted">{load.message}</div>
          <div className="mt-1 flex gap-2">
            <button type="button" className="h-9 rounded-md bg-accent px-4 font-medium text-accent-fg hover:bg-accent-hover" onClick={() => setAttempt((n) => n + 1)} data-testid="chart-retry">
              Try again
            </button>
            <button type="button" className="h-9 rounded-md border border-line px-3 hover:bg-hover" onClick={() => api.getState().openSearch('symbol')}>
              Choose another symbol
            </button>
          </div>
        </div>
      )}
      {load.kind === 'empty' && (
        <div role="status" className="absolute inset-0 flex items-center justify-center p-6 text-center text-muted">
          No data for {slot.symbol} at {slot.interval}. Try a different interval.
        </div>
      )}
      {styleNote && (
        <div role="status" className="absolute bottom-10 left-1/2 z-[1] max-w-md -translate-x-1/2 rounded-md border border-line bg-surface px-3 py-2 text-[14px] text-muted shadow-lg">
          {styleNote}
        </div>
      )}
    </div>
  );
});

function DrawingMenu({ id, chartId, mgr }: { id: string; chartId: string; mgr: DrawingManager }): JSX.Element {
  const api = useTerminalApi();
  const d = mgr.getDrawings().find((x) => x.id === id);
  const item = (label: string, fn: () => void, shortcut?: string): JSX.Element => (
    <ContextMenu.Item className="nv-item" onSelect={fn}>
      <span className="flex-1">{label}</span>
      {shortcut && <Kbd>{shortcutLabel(shortcut)}</Kbd>}
    </ContextMenu.Item>
  );
  if (!d) return <ContextMenu.Label className="nv-label">Drawing</ContextMenu.Label>;
  return (
    <>
      <ContextMenu.Label className="nv-label">{d.name || d.type}</ContextMenu.Label>
      {item('Settings…', () => api.getState().setUi({ drawingSettings: { chartId, drawingId: id } }))}
      {item('Clone', () => mgr.duplicate([id]), 'Ctrl+D')}
      {item('Copy', () => mgr.copy([id]), 'Ctrl+C')}
      <ContextMenu.Separator className="nv-sep" />
      {item('Bring to front', () => mgr.bringToFront([id]))}
      {item('Send to back', () => mgr.sendToBack([id]))}
      <ContextMenu.Separator className="nv-sep" />
      {item(d.locked ? 'Unlock' : 'Lock', () => mgr.setLocked([id], !d.locked))}
      {item('Hide', () => mgr.setHidden([id], true))}
      {item('Delete', () => mgr.remove([id]), 'Del')}
    </>
  );
}
