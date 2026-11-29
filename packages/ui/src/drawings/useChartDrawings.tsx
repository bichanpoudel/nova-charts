import type { Chart } from '@nova-charts/core';
import { DrawingManager, getTool, registerBuiltInTools, type Drawing } from '@nova-charts/drawings';
import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react';
import { drawingRegistry } from '../chart/registry';
import { activeChart, useTerminal, useTerminalApi } from '../state/store';
import type { ChartSlot } from '../state/types';
import { DrawingToolbar } from './DrawingToolbar';

interface Editing {
  id: string;
  x: number;
  y: number;
  text: string;
}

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
  const [selection, setSelection] = useState<Drawing[]>([]);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const [editing, setEditing] = useState<Editing | null>(null);

  const refreshSelection = useCallback(() => {
    const m = mgrRef.current;
    if (!m) return;
    setSelection(m.selectedDrawings());
    const b = m.selectionBounds();
    setPos((prev) => {
      // Keep the toolbar clear of the drawing and its handles: above it, or below when there is no room.
      const next = b ? { x: Math.round(b.x), y: Math.round(b.y - 60 >= 8 ? b.y - 60 : b.y + b.h + 16) } : null;
      return prev && next && prev.x === next.x && prev.y === next.y ? prev : next;
    });
  }, []);

  const openEditor = useCallback((id: string) => {
    const m = mgrRef.current;
    const d = m?.getDrawings().find((x) => x.id === id);
    if (!m || !d || d.locked) return;
    const p = m.toScreen(d.points[0]!, d.paneIndex);
    setEditing({ id, x: p.x, y: p.y, text: d.style.text });
  }, []);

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
      m.on('toolChange', ({ tool }) => {
        const s = api.getState();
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

  const commitText = (): void => {
    const m = mgrRef.current;
    if (!m || !editing) return;
    const { id, text } = editing;
    setEditing(null);
    m.update([id], (d) => ({ ...d, style: { ...d.style, text } }), 'text');
  };

  const m = mgrRef.current;
  const overlay = (
    <>
      {m && selection.length > 0 && pos && !editing && <DrawingToolbar mgr={m} drawings={selection} x={pos.x} y={pos.y} chartId={slot.id} onEditText={openEditor} />}
      {editing && (
        <textarea
          autoFocus
          aria-label="Drawing text"
          className="nv-input absolute z-[3] h-auto min-h-[34px] w-56 resize py-1.5 shadow-lg"
          style={{ left: editing.x, top: editing.y - 17 }}
          value={editing.text}
          onChange={(e) => setEditing({ ...editing, text: e.target.value })}
          onBlur={commitText}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Escape') setEditing(null);
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              commitText();
            }
          }}
          onFocus={(e) => e.currentTarget.select()}
          data-testid="drawing-text-editor"
        />
      )}
    </>
  );
  return { overlay, mgrRef };
}
