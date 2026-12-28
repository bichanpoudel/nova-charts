import type { Drawing, DrawingManager } from '@nova-charts/drawings';
import { useEffect, useRef, type MutableRefObject, type JSX } from 'react';
import { useLiveValue } from '../chart/live-value';
import { LazyPanel } from '../lazy/LazyView';
import { parts } from '../lazy/parts';
import { textWidth, type DrawingUi } from './drawing-ui';

/** Floating selection toolbar and inline text editor of one chart. */
export function DrawingOverlay({ ui, mgrRef, chartId, onEditText }: { ui: DrawingUi; mgrRef: MutableRefObject<DrawingManager | null>; chartId: string; onEditText: (id: string) => void }): JSX.Element {
  const selection = useLiveValue(ui.selection);
  const pos = useLiveValue(ui.pos);
  const editing = useLiveValue(ui.editing);
  const editorRef = useRef<HTMLTextAreaElement | null>(null);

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

  const commitText = (): void => {
    const m = mgrRef.current;
    const now = ui.editing.get();
    if (!m || !now) return;
    const { id, text } = now;
    ui.editing.set(null);
    m.update([id], (d) => ({ ...d, style: { ...d.style, text } }), 'text');
  };

  const m = mgrRef.current;
  return (
    <>
      {m && selection.length > 0 && pos && !editing && <LazyPanel name="The drawing toolbar" part={parts.drawingToolbar} floating onClose={() => m.setSelection([])} with={{ mgr: m, drawings: selection as Drawing[], x: pos.x, y: pos.y, chartId, onEditText }} />}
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
              onChange={(e) => ui.editing.set({ ...editing, text: e.target.value })}
              onBlur={commitText}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === 'Escape') ui.editing.set(null);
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
}
