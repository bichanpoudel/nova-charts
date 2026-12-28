import type { Chart } from '@nova-charts/core';
import { DrawingManager, getTool, registerBuiltInTools } from '@nova-charts/drawings';
import { useCallback, useEffect, useRef, useState, type MutableRefObject, type JSX } from 'react';
import { drawingRegistry } from '../chart/registry';
import { activeChart, useTerminal, useTerminalApi } from '../state/store';
import type { ChartSlot } from '../state/types';
import { DrawingOverlay } from './DrawingOverlay';
import { drawingUi } from './drawing-ui';

/**
 * Binds a DrawingManager to a chart view: two-way sync with the layout store
 * (drawings by symbol), tool/magnet/lock/hide prefs, the floating selection
 * toolbar and inline text editing.
 */
export function useChartDrawings(chartRef: MutableRefObject<Chart | null>, slot: ChartSlot, active: boolean): { overlay: JSX.Element | null; mgrRef: MutableRefObject<DrawingManager | null> } {
  const api = useTerminalApi();
  const drawings = useTerminal((s) => s.layout.drawings?.[slot.symbol]);
  const magnet = useTerminal((s) => s.prefs.magnet);
  const stay = useTerminal((s) => s.prefs.stayInDrawingMode);
  const lockAll = useTerminal((s) => s.prefs.lockDrawings);
  const hideAll = useTerminal((s) => s.prefs.hideDrawings);
  const activeTool = useTerminal((s) => s.activeTool);
  const mgrRef = useRef<DrawingManager | null>(null);
  const lastJson = useRef('');
  const symbolRef = useRef(slot.symbol);
  symbolRef.current = slot.symbol;
  // These follow the pointer during pans and drags: only the overlay renders with them.
  const [ui] = useState(drawingUi);

  const refreshSelection = useCallback(() => {
    const m = mgrRef.current;
    if (!m) return;
    const selected = m.selectedDrawings();
    ui.selection.set(selected);
    const b = selected.length ? m.selectionBounds() : null;
    // Keep the toolbar clear of the drawing and its handles: above it, or below when there is no room.
    ui.pos.set(b ? { x: Math.round(b.x), y: Math.round(b.y - 60 >= 8 ? b.y - 60 : b.y + b.h + 16) } : null);
  }, [ui]);

  const openEditor = useCallback((id: string) => {
    const m = mgrRef.current;
    const d = m?.getDrawings().find((x) => x.id === id);
    if (!m || !d || d.locked) return;
    const p = m.toScreen(d.points[0]!, d.paneIndex);
    const size = Math.max(12, d.style.fontSize);
    const font = `${d.style.italic ? 'italic ' : ''}${d.style.bold ? '600 ' : ''}${size}px ${m.chart.getTheme().fontFamily}`;
    // Sit exactly over the drawn text, whichever side of the anchor the tool draws it on.
    const b = m.textBounds(id);
    ui.editing.set({ id, x: b ? b.x : p.x, y: b ? b.y : p.y, at: b ? 'box' : 'point', minW: b ? b.w : 0, minH: b ? b.h : 0, text: d.style.text, font, size });
  }, [ui]);

  // Create / destroy with the chart.
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    registerBuiltInTools();
    const m = new DrawingManager(chart);
    mgrRef.current = m;
    drawingRegistry.set(slot.id, m);
    let raf = 0;
    const offs = [
      m.on('change', ({ drawings: list }) => {
        lastJson.current = JSON.stringify(list);
        api.getState().setDrawings(symbolRef.current, list);
      }),
      m.on('selectionChange', refreshSelection),
      m.on('view', () => {
        cancelAnimationFrame(raf);
        raf = requestAnimationFrame(refreshSelection);
      }),
      m.on('toolChange', ({ tool, oneShot }) => {
        const s = api.getState();
        if (activeChart(s).id === slot.id) s.setArmedAction(oneShot);
        if (tool || !s.activeTool || activeChart(s).id !== slot.id) return;
        // Mode tools (eraser, laser…) leave `tool` null while armed: keep them unless the mode was cancelled.
        const def = getTool(s.activeTool);
        const mode = m.getCursorMode();
        if (def?.mode && (def.mode === mode || (def.mode === 'cursor' && mode === 'cross'))) return;
        s.setActiveTool(null);
      }),
      m.on('editText', ({ id }) => openEditor(id)),
      m.on('openSettings', ({ id }) => api.getState().setUi({ drawingSettings: { chartId: slot.id, drawingId: id } })),
    ];
    // Load what the store has for this symbol.
    const initial = api.getState().layout.drawings?.[symbolRef.current] ?? [];
    lastJson.current = JSON.stringify(initial);
    m.setDrawings(initial);
    return () => {
      cancelAnimationFrame(raf);
      offs.forEach((o) => o());
      drawingRegistry.delete(slot.id);
      m.destroy();
      mgrRef.current = null;
    };
    // Bound to the chart instance (slot id).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slot.id]);

  // Store -> manager (undo/redo, other charts with the same symbol, symbol change).
  useEffect(() => {
    const m = mgrRef.current;
    if (!m) return;
    const json = JSON.stringify(drawings ?? []);
    if (json === lastJson.current) return;
    lastJson.current = json;
    m.setDrawings(drawings ?? []);
    refreshSelection();
  }, [drawings, refreshSelection]);

  useEffect(() => {
    const m = mgrRef.current;
    if (!m) return;
    m.magnet = magnet;
    m.stayInDrawingMode = stay;
    m.lockAll = lockAll;
    m.hideAll = hideAll;
    chartRef.current?.requestRedraw('drawings');
  }, [magnet, stay, lockAll, hideAll, chartRef]);

  useEffect(() => mgrRef.current?.setInterval(slot.interval), [slot.interval]);

  useEffect(() => {
    const m = mgrRef.current;
    if (!m) return;
    if (!active) {
      if (m.getActiveTool()) m.setTool(null);
      return;
    }
    const def = activeTool ? getTool(activeTool) : undefined;
    if (def?.mode) m.setTool(activeTool);
    else if (m.getActiveTool() !== activeTool) m.setTool(activeTool);
    if (activeTool) chartRef.current?.root.focus();
  }, [activeTool, active, chartRef]);

  const overlay = <DrawingOverlay ui={ui} mgrRef={mgrRef} chartId={slot.id} onEditText={openEditor} />;
  return { overlay, mgrRef };
}
