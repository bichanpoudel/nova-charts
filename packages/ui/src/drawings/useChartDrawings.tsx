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
  /** 'point': the text sits at the anchor, vertically centred (text tools); 'box': top-left of the drawing (bubbles). */
  at: 'point' | 'box';
  /** Size of the drawn text box, so the editor covers it. */
  minW: number;
  minH: number;
  text: string;
  font: string;
  size: number;
}

let measureCanvas: HTMLCanvasElement | null = null;
/** Width of the widest line in a font (the editor grows with the text, like typing on the chart). */
function textWidth(text: string, font: string): number {
  measureCanvas ??= document.createElement('canvas');
  const ctx = measureCanvas.getContext('2d');
  if (!ctx) return text.length * 8;
  ctx.font = font;
  return Math.max(0, ...text.split('\n').map((l) => ctx.measureText(l).width));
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
  const editorRef = useRef<HTMLTextAreaElement | null>(null);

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
    const size = Math.max(12, d.style.fontSize);
    const font = `${d.style.italic ? 'italic ' : ''}${d.style.bold ? '600 ' : ''}${size}px ${m.chart.getTheme().fontFamily}`;
    // Sit exactly over the drawn text, whichever side of the anchor the tool draws it on.
    const b = m.textBounds(id);
    setEditing({ id, x: b ? b.x : p.x, y: b ? b.y : p.y, at: b ? 'box' : 'point', minW: b ? b.w : 0, minH: b ? b.h : 0, text: d.style.text, font, size });
  }, []);

  // Focus once the click that opened the editor is over: two-click tools finish on pointer
  // down, and the browser's own focus change for that click would otherwise blur (and close) it.
  const editingId = editing?.id;
  useEffect(() => {
    if (!editingId) return;
    const raf = requestAnimationFrame(() => {
      const el = editorRef.current;
      if (!el) return;
      el.focus();
      el.select();
    });
    return () => cancelAnimationFrame(raf);
  }, [editingId]);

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
      {editing && (() => {
        const lines = editing.text.split('\n').length;
        const lineH = editing.size * 1.3;
        const w = Math.ceil(Math.max(60, editing.minW, textWidth(editing.text || ' ', editing.font) + 22));
        const h = Math.ceil(Math.max(editing.minH, lines * lineH + 14));
        const left = editing.at === 'point' ? editing.x - 8 : editing.x;
        const top = editing.at === 'point' ? editing.y - h / 2 : editing.y;
        return (
          <div className="absolute z-[3]" style={{ left: Math.max(4, left), top: Math.max(4, top) }}>
            <textarea
              ref={editorRef}
              aria-label="Drawing text"
              rows={lines}
              wrap="off"
              spellCheck={false}
              className="block resize-none overflow-hidden rounded-sm border border-accent bg-raised px-[7px] py-1.5 text-fg shadow-lg outline-none"
              style={{ width: w, height: h, font: editing.font, lineHeight: `${lineH}px` }}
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
              data-testid="drawing-text-editor"
            />
            <div className="pointer-events-none mt-1 whitespace-nowrap rounded-sm bg-raised px-1.5 py-0.5 text-[12px] text-muted">Enter to finish · Shift+Enter new line · Esc cancel</div>
          </div>
        );
      })()}
    </>
  );
  return { overlay, mgrRef };
}
