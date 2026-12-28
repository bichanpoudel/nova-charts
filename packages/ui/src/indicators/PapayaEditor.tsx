import { compile, PAPAYA_EXAMPLES, PAPAYA_FUNCTIONS, PAPAYA_VARIABLES, PapayaError, type ScriptMeta } from '@nova-charts/papaya';
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode, type JSX } from 'react';
import { IconClose, IconPlus, IconSave, IconTrash } from '../icons';
import { MenuContent, MenuItem, MenuLabel, MenuRoot, MenuSep, MenuTrigger, Tip } from '../primitives';
import { cn } from '../utils';

import { activeChart, useTerminal, useTerminalApi } from '../state/store';
import { scriptType } from './scripts';

const LINE_H = 20;
const PAD = 8;
const KEYWORDS = ['if', 'else', 'for', 'to', 'by', 'while', 'var', 'varip', 'switch', 'and', 'or', 'not', 'true', 'false', 'na', 'break', 'continue', 'in'];
const COMPLETIONS = [...new Set([...PAPAYA_FUNCTIONS.map((f) => f.name), ...PAPAYA_VARIABLES, ...KEYWORDS])].sort();
const SIGNATURES = new Map(PAPAYA_FUNCTIONS.map((f) => [f.name, f.params]));

const TOKEN =
  /(\/\/.*$)|("(?:[^"\\]|\\.)*"?|'(?:[^'\\]|\\.)*'?)|(#[0-9a-fA-F]{6,8}\b)|(\b\d*\.?\d+(?:[eE][+-]?\d+)?\b)|(\b(?:if|else|for|to|by|while|var|varip|switch|and|or|not|true|false|na|break|continue|in)\b)|(\b[a-z]+\.[A-Za-z_]\w*)|([A-Za-z_]\w*(?=\s*\())/g;
const CLS = ['', 'text-muted italic', 'text-up', 'text-down', 'text-accent', 'font-semibold text-accent', 'text-fg font-medium', 'text-fg underline decoration-dotted decoration-muted/60'];

function highlight(line: string): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  TOKEN.lastIndex = 0;
  for (let m = TOKEN.exec(line); m; m = TOKEN.exec(line)) {
    if (m.index > last) out.push(line.slice(last, m.index));
    const g = m.slice(1).findIndex((x) => x !== undefined) + 1;
    out.push(
      <span key={m.index} className={CLS[g]}>
        {m[0]}
      </span>,
    );
    last = m.index + m[0].length;
    if (m[0].length === 0) TOKEN.lastIndex++;
  }
  if (last < line.length) out.push(line.slice(last));
  return out;
}

type Check = { ok: true; meta: ScriptMeta } | { ok: false; message: string; line: number; col: number };

function check(source: string): Check {
  try {
    return { ok: true, meta: compile(source).meta };
  } catch (e) {
    if (e instanceof PapayaError) return { ok: false, message: e.message.replace(/ \(line \d+, column \d+\)$/, ''), line: e.line, col: e.col };
    return { ok: false, message: e instanceof Error ? e.message : String(e), line: 0, col: 0 };
  }
}

/** Replace a range and keep the browser's undo stack where possible. */
function replaceRange(ta: HTMLTextAreaElement, start: number, end: number, text: string, caret = start + text.length): void {
  ta.focus();
  ta.setSelectionRange(start, end);
  if (!document.execCommand?.('insertText', false, text)) {
    ta.setRangeText(text, start, end, 'end');
    ta.dispatchEvent(new Event('input', { bubbles: true }));
  }
  ta.setSelectionRange(caret, caret);
}

/** Papaya Script editor docked under the charts. */
export function PapayaEditor(): JSX.Element | null {
  const api = useTerminalApi();
  const open = useTerminal((s) => s.editorOpen);
  const scriptId = useTerminal((s) => s.editorScriptId);
  const scripts = useTerminal((s) => s.prefs.scripts);
  const savedHeight = useTerminal((s) => s.prefs.editorHeight);
  // Height while the edge is dragged; saved to the preferences once, on release.
  const [dragHeight, setDragHeight] = useState<number | null>(null);
  const height = dragHeight ?? savedHeight;
  const endResize = useRef<(() => void) | null>(null);
  useEffect(() => () => endResize.current?.(), []);
  const [draft, setDraft] = useState<{ id: string | null; name: string; source: string; saved: string }>(() => ({ id: null, name: 'My indicator', source: PAPAYA_EXAMPLES[0]!.source, saved: '' }));
  const [checked, setChecked] = useState<Check>(() => check(PAPAYA_EXAMPLES[0]!.source));
  const [caret, setCaret] = useState(0);
  const [scrollTop, setScrollTop] = useState(0);
  const [suggest, setSuggest] = useState<{ items: string[]; sel: number; from: number } | null>(null);
  const [showRef, setShowRef] = useState(false);
  const [refQuery, setRefQuery] = useState('');
  const ta = useRef<HTMLTextAreaElement | null>(null);
  const charW = useRef(7.8);

  // Load the requested script.
  useEffect(() => {
    if (!open) return;
    const sc = scripts.find((x) => x.id === scriptId);
    if (sc && sc.id !== draft.id) setDraft({ id: sc.id, name: sc.name, source: sc.source, saved: sc.source });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, scriptId]);

  // Live compile (debounced).
  useEffect(() => {
    const t = setTimeout(() => setChecked(check(draft.source)), 250);
    return () => clearTimeout(t);
  }, [draft.source]);

  useEffect(() => {
    const c = document.createElement('canvas').getContext('2d');
    if (c) {
      c.font = '13px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
      charW.current = c.measureText('0000000000').width / 10;
    }
  }, []);

  const lines = draft.source.split('\n');
  const before = draft.source.slice(0, caret);
  const caretLine = before.split('\n').length - 1;
  const caretCol = caret - before.lastIndexOf('\n') - 1;

  // Signature help: innermost unclosed "name(" before the caret.
  const signature = useMemo(() => {
    let depth = 0;
    let argIndex = 0;
    for (let i = before.length - 1; i >= 0 && before.length - i < 400; i--) {
      const ch = before[i];
      if (ch === ')') depth++;
      else if (ch === ',' && depth === 0) argIndex++;
      else if (ch === '(') {
        if (depth === 0) {
          const m = /([A-Za-z_][\w.]*)\s*$/.exec(before.slice(0, i));
          const params = m ? SIGNATURES.get(m[1]!) : undefined;
          return m && params ? { name: m[1]!, params, argIndex } : null;
        }
        depth--;
      } else if (ch === '\n' && depth === 0) break;
    }
    return null;
  }, [before]);

  const persist = useCallback((): string => {
    const id = api.getState().saveScript({ ...(draft.id ? { id: draft.id } : {}), name: draft.name.trim() || 'Untitled script', source: draft.source });
    setDraft((d) => ({ ...d, id, saved: d.source }));
    api.getState().setUi({ editorScriptId: id });
    return id;
  }, [api, draft]);

  const addToChart = useCallback((): void => {
    // compile now: the live check is debounced and may be stale
    const fresh = check(draft.source);
    setChecked(fresh);
    if (!fresh.ok) {
      api.getState().notify(`Fix the error on line ${fresh.line} first`, 'error');
      return;
    }
    const id = persist();
    const s = api.getState();
    const type = scriptType(id);
    if (!(activeChart(s).indicators ?? []).some((x) => x.type === type)) s.addIndicator(type, {}, undefined, draft.source);
    s.notify(`${fresh.meta.title} is on the chart`, 'success');
  }, [api, draft.source, persist]);

  const updateSuggest = (value: string, pos: number): void => {
    const m = /[A-Za-z_][\w.]*$/.exec(value.slice(0, pos));
    if (!m || m[0].length < 2) return setSuggest(null);
    const w = m[0].toLowerCase();
    const items = COMPLETIONS.filter((c) => c.toLowerCase().startsWith(w) && c.toLowerCase() !== w).slice(0, 8);
    setSuggest(items.length ? { items, sel: 0, from: pos - m[0].length } : null);
  };

  const accept = (item: string): void => {
    const el = ta.current;
    if (!el || !suggest) return;
    const isFn = SIGNATURES.has(item) && !PAPAYA_VARIABLES.includes(item);
    replaceRange(el, suggest.from, el.selectionStart, isFn ? `${item}()` : item, suggest.from + item.length + (isFn ? 1 : 0));
    setSuggest(null);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>): void => {
    const el = e.currentTarget;
    const mod = e.ctrlKey || e.metaKey;
    const { selectionStart: s0, selectionEnd: s1, value } = el;
    if (suggest) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        setSuggest({ ...suggest, sel: (suggest.sel + (e.key === 'ArrowDown' ? 1 : suggest.items.length - 1)) % suggest.items.length });
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        accept(suggest.items[suggest.sel]!);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setSuggest(null);
        return;
      }
    }
    if (mod && e.key.toLowerCase() === 's') {
      e.preventDefault();
      e.stopPropagation();
      persist();
      api.getState().notify('Script saved', 'success');
      return;
    }
    if (mod && e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      addToChart();
      return;
    }
    const lineStart = value.lastIndexOf('\n', s0 - 1) + 1;
    if (mod && e.key === '/') {
      e.preventDefault();
      const end = value.indexOf('\n', s1) === -1 ? value.length : value.indexOf('\n', s1);
      const block = value.slice(lineStart, end).split('\n');
      const allCommented = block.every((l) => /^\s*\/\//.test(l) || !l.trim());
      const next = block.map((l) => (allCommented ? l.replace(/^(\s*)\/\/ ?/, '$1') : l.trim() ? l.replace(/^(\s*)/, '$1// ') : l)).join('\n');
      replaceRange(el, lineStart, end, next, lineStart + next.length);
      return;
    }
    if (e.key === 'Tab') {
      e.preventDefault();
      if (s0 === s1 && !e.shiftKey) return replaceRange(el, s0, s1, '    ');
      const end = value.indexOf('\n', s1) === -1 ? value.length : value.indexOf('\n', s1);
      const block = value.slice(lineStart, end).split('\n');
      const next = block.map((l) => (e.shiftKey ? l.replace(/^ {1,4}/, '') : `    ${l}`)).join('\n');
      replaceRange(el, lineStart, end, next, lineStart + next.length);
      return;
    }
    if (e.key === 'Enter' && !mod) {
      e.preventDefault();
      const cur = value.slice(lineStart, s0);
      let indent = /^\s*/.exec(cur)![0];
      if (/(=>\s*$)|^\s*(if|else|for|while|switch)\b/.test(cur) && !/^\s*\/\//.test(cur)) indent += '    ';
      replaceRange(el, s0, s1, `\n${indent}`);
      return;
    }
    if (e.key === 'Escape') setSuggest(null);
  };

  const startResize = (e: React.PointerEvent): void => {
    const y0 = e.clientY;
    const h0 = height;
    let next = h0;
    let raf = 0;
    endResize.current?.();
    // The charts above resize with every step: at most once a frame.
    const move = (ev: PointerEvent): void => {
      next = Math.max(160, Math.min(window.innerHeight - 200, h0 - (ev.clientY - y0)));
      raf ||= requestAnimationFrame(() => {
        raf = 0;
        setDragHeight(next);
      });
    };
    const stop = (): void => {
      cancelAnimationFrame(raf);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      endResize.current = null;
    };
    const up = (): void => {
      stop();
      setDragHeight(null);
      if (next !== h0) api.getState().setPrefs({ editorHeight: next });
    };
    endResize.current = stop;
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };

  if (!open) return null;
  const dirty = draft.source !== draft.saved;
  const errLine = checked.ok ? -1 : checked.line - 1;
  const refItems = PAPAYA_FUNCTIONS.filter((f) => !refQuery || f.name.includes(refQuery.toLowerCase()));
  const btn = 'inline-flex h-9 items-center gap-1 rounded-sm px-2 text-[14px] hover:bg-hover';

  return (
    <section className="relative flex shrink-0 flex-col border-t border-line bg-surface" style={{ height }} aria-label="Papaya Script editor" data-testid="papaya-editor">
      <div className="absolute inset-x-0 -top-1 z-[2] h-2 cursor-row-resize" onPointerDown={startResize} aria-hidden />
      <header className="flex items-center gap-1 border-b border-line px-2 py-1">
        <span className="px-1 text-[14px] font-semibold text-accent">Papaya Script</span>
        <input
          className="nv-input h-9 w-48 text-[14px]"
          value={draft.name}
          onChange={(e) => setDraft({ ...draft, name: e.target.value })}
          aria-label="Script name"
          data-testid="papaya-name"
        />
        {dirty && <span className="text-[13px] text-muted">unsaved</span>}
        <MenuRoot>
          <MenuTrigger className={btn} data-testid="papaya-open">
            Open…
          </MenuTrigger>
          <MenuContent>
            <MenuLabel>My scripts</MenuLabel>
            {scripts.length === 0 && <MenuItem disabled>No saved scripts yet</MenuItem>}
            {scripts.map((sc) => (
              <MenuItem key={sc.id} onSelect={() => setDraft({ id: sc.id, name: sc.name, source: sc.source, saved: sc.source })}>
                {sc.name}
              </MenuItem>
            ))}
            <MenuSep />
            <MenuLabel>Start from an example</MenuLabel>
            {PAPAYA_EXAMPLES.map((ex) => (
              <MenuItem key={ex.id} onSelect={() => setDraft({ id: null, name: ex.name, source: ex.source, saved: '' })}>
                {ex.name}
              </MenuItem>
            ))}
          </MenuContent>
        </MenuRoot>
        <Tip label="Save" shortcut="Ctrl+S">
          <button type="button" className={btn} onClick={() => persist()} data-testid="papaya-save">
            <IconSave size={18} /> Save
          </button>
        </Tip>
        <Tip label="Save and add to the active chart" shortcut="Ctrl+Enter">
          <button type="button" className="inline-flex h-9 items-center gap-1 rounded-sm bg-accent px-2 text-[14px] font-medium text-accent-fg hover:bg-accent-hover" onClick={addToChart} data-testid="papaya-add">
            <IconPlus size={18} /> Add to chart
          </button>
        </Tip>
        {draft.id && (
          <Tip label="Delete this script">
            <button
              type="button"
              className={btn}
              onClick={() => {
                api.getState().deleteScript(draft.id!);
                setDraft({ id: null, name: 'My indicator', source: PAPAYA_EXAMPLES[0]!.source, saved: '' });
              }}
            >
              <IconTrash size={18} />
            </button>
          </Tip>
        )}
        <span className="flex-1" />
        <button type="button" className={cn(btn, showRef && 'bg-hover')} onClick={() => setShowRef(!showRef)} aria-pressed={showRef}>
          Reference
        </button>
        <Tip label="Close editor">
          <button type="button" className={btn} onClick={() => api.getState().setUi({ editorOpen: false })} aria-label="Close editor">
            <IconClose size={18} />
          </button>
        </Tip>
      </header>
      <div className="flex min-h-0 flex-1">
        <div className="relative min-w-0 flex-1 overflow-hidden font-mono text-[15px]" style={{ lineHeight: `${LINE_H}px` }}>
          {/* gutter */}
          <div className="pointer-events-none absolute inset-y-0 left-0 w-12 select-none border-r border-line bg-bg/40 text-right text-[13px] text-muted" aria-hidden>
            <div style={{ transform: `translateY(${PAD - scrollTop}px)` }}>
              {lines.map((_, i) => (
                <div key={i} className={cn('pr-2', i === errLine && 'bg-down/25 text-down', i === caretLine && 'text-fg')} style={{ height: LINE_H }}>
                  {i + 1}
                </div>
              ))}
            </div>
          </div>
          {/* highlighted copy under a transparent textarea */}
          <pre className="pointer-events-none absolute inset-0 left-12 m-0 overflow-hidden whitespace-pre px-3 text-fg" aria-hidden style={{ paddingTop: PAD }}>
            <div style={{ transform: `translateY(${-scrollTop}px)` }}>
              {lines.map((l, i) => (
                <div key={i} className={cn(i === errLine && 'bg-down/10 underline decoration-down decoration-wavy')} style={{ height: LINE_H }}>
                  {highlight(l)}
                  {'​'}
                </div>
              ))}
            </div>
          </pre>
          <textarea
            ref={ta}
            className="absolute inset-0 left-12 h-full w-[calc(100%-3rem)] resize-none overflow-auto whitespace-pre bg-transparent px-3 text-transparent caret-[var(--nv-text)] outline-none selection:bg-accent/45 selection:text-transparent"
            style={{ paddingTop: PAD, lineHeight: `${LINE_H}px` }}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            wrap="off"
            value={draft.source}
            onChange={(e) => {
              setDraft({ ...draft, source: e.target.value });
              setCaret(e.target.selectionStart);
              updateSuggest(e.target.value, e.target.selectionStart);
            }}
            onSelect={(e) => setCaret(e.currentTarget.selectionStart)}
            onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
            onKeyDown={onKeyDown}
            onBlur={() => setTimeout(() => setSuggest(null), 150)}
            aria-label="Script source"
            data-testid="papaya-source"
          />
          {suggest && (
            <ul
              className="absolute z-[3] min-w-48 rounded-sm border border-line bg-raised py-0.5 text-[14px] shadow-lg"
              style={{ top: PAD + (caretLine + 1) * LINE_H - scrollTop, left: 48 + 12 + caretCol * charW.current }}
              role="listbox"
              data-testid="papaya-suggest"
            >
              {suggest.items.map((it, i) => (
                <li key={it} role="option" aria-selected={i === suggest.sel}>
                  <button
                    type="button"
                    className={cn('flex w-full justify-between gap-4 px-2 py-0.5 text-left', i === suggest.sel && 'bg-hover')}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      accept(it);
                    }}
                  >
                    <span>{it}</span>
                    <span className="text-muted">{SIGNATURES.has(it) ? `(${SIGNATURES.get(it)!.join(', ')})` : ''}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        {showRef && (
          <aside className="flex w-72 shrink-0 flex-col border-l border-line text-[14px]" aria-label="Function reference">
            <input className="nv-input m-2 h-9" placeholder="Search functions" value={refQuery} onChange={(e) => setRefQuery(e.target.value)} />
            <ul className="min-h-0 flex-1 overflow-y-auto px-2 pb-2 font-mono">
              {refItems.map((f) => (
                <li key={f.name}>
                  <button
                    type="button"
                    className="w-full truncate rounded-sm px-1 py-0.5 text-left hover:bg-hover"
                    title="Insert at cursor"
                    onClick={() => {
                      const el = ta.current;
                      if (el) replaceRange(el, el.selectionStart, el.selectionEnd, `${f.name}(`);
                    }}
                  >
                    {f.name}
                    <span className="text-muted">({f.params.join(', ')})</span>
                  </button>
                </li>
              ))}
            </ul>
          </aside>
        )}
      </div>
      <footer className="flex items-center gap-3 border-t border-line px-3 py-1 text-[14px]" role="status" data-testid="papaya-status">
        {checked.ok ? (
          <span className="text-up">
            ✓ Compiles: {checked.meta.title} · {checked.meta.inputs.length} inputs · {checked.meta.plots.length} plots · {checked.meta.overlay ? 'on price' : 'own pane'}
          </span>
        ) : (
          <button
            type="button"
            className="truncate text-left text-down hover:underline"
            onClick={() => {
              const el = ta.current;
              if (!el || !checked.line) return;
              const pos = lines.slice(0, checked.line - 1).reduce((n, l) => n + l.length + 1, 0) + Math.max(0, checked.col - 1);
              el.focus();
              el.setSelectionRange(pos, pos);
              setCaret(pos);
            }}
            data-testid="papaya-error"
          >
            ✕ Line {checked.line}:{checked.col} {checked.message}
          </button>
        )}
        {checked.ok && checked.meta.warnings.length > 0 && <span className="truncate text-muted" title={checked.meta.warnings.join('\n')}>⚠ {checked.meta.warnings[0]}</span>}
        <span className="flex-1" />
        {signature && (
          <span className="truncate font-mono text-muted">
            {signature.name}(
            {signature.params.map((p, i) => (
              <span key={p} className={cn(i === signature.argIndex && 'font-semibold text-fg')}>
                {i ? ', ' : ''}
                {p}
              </span>
            ))}
            )
          </span>
        )}
        <span className="text-muted">
          Ln {caretLine + 1}, Col {caretCol + 1}
        </span>
      </footer>
    </section>
  );
}
