import { getTool, type Drawing } from '@nova-charts/drawings';
import { useEffect, useMemo, useState } from 'react';
import { drawingRegistry } from '../chart/registry';
import { IconClose, IconEye, IconLock, IconSearch, IconTrash } from '../icons';
import { cn, Tip } from '../primitives';
import { activeChart, useTerminal, useTerminalApi } from '../state/store';
import { ToolIcon } from './LeftToolbar';

/** Searchable list of every drawing on the active chart's symbol. */
export function ObjectTree(): JSX.Element | null {
  const api = useTerminalApi();
  const open = useTerminal((s) => s.prefs.objectTreeOpen);
  const slot = useTerminal(activeChart);
  const drawings = useTerminal((s) => s.layout.drawings?.[activeChart(s).symbol]);
  const [q, setQ] = useState('');
  const [selection, setSelection] = useState<string[]>([]);
  const [renaming, setRenaming] = useState<string | null>(null);
  const mgr = drawingRegistry.get(slot.id);
  const [, force] = useState(0);
  useEffect(() => drawingRegistry.subscribe(() => force((n) => n + 1)), []);
  useEffect(() => {
    if (!mgr) return;
    setSelection(mgr.getSelection());
    return mgr.on('selectionChange', (e) => setSelection(e.ids));
  }, [mgr]);

  const list = useMemo(() => [...(drawings ?? [])].sort((a, b) => b.z - a.z), [drawings]);
  const label = (d: Drawing): string => d.name || (d.style.text ? `${getTool(d.type)?.label ?? d.type}: ${d.style.text}` : (getTool(d.type)?.label ?? d.type));
  const shown = list.filter((d) => label(d).toLowerCase().includes(q.toLowerCase()));
  const groups = useMemo(() => {
    const out: Array<{ group: string | null; items: Drawing[] }> = [];
    for (const d of shown) {
      const g = d.group ?? null;
      const last = out.find((x) => x.group === g && g !== null);
      if (last) last.items.push(d);
      else out.push({ group: g, items: [d] });
    }
    return out;
  }, [shown]);
  if (!open) return null;

  const row = (d: Drawing, indent: boolean): JSX.Element => {
    const def = getTool(d.type);
    const sel = selection.includes(d.id);
    return (
      <div
        key={d.id}
        role="treeitem"
        aria-selected={sel}
        tabIndex={0}
        className={cn('group flex h-10 items-center gap-1.5 rounded-sm px-2 hover:bg-hover', sel && 'bg-accent/15', indent && 'pl-6', d.hidden && 'opacity-50')}
        onClick={(e) => mgr?.setSelection(e.shiftKey ? [...new Set([...selection, d.id])] : [d.id])}
        onDoubleClick={() => setRenaming(d.id)}
        onKeyDown={(e) => {
          if (e.key === 'Delete') mgr?.remove([d.id]);
          if (e.key === 'F2') setRenaming(d.id);
        }}
        data-testid="tree-row"
      >
        <span className="text-muted">{def && <ToolIcon path={def.icon} size={18} />}</span>
        {renaming === d.id ? (
          <input
            autoFocus
            className="nv-input h-8 flex-1"
            defaultValue={label(d)}
            aria-label="Drawing name"
            onBlur={(e) => {
              mgr?.update([d.id], (x) => ({ ...x, name: e.target.value }), 'rename');
              setRenaming(null);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
              if (e.key === 'Escape') setRenaming(null);
            }}
          />
        ) : (
          <span className="flex-1 truncate">{label(d)}</span>
        )}
        <Tip label={d.hidden ? 'Show' : 'Hide'}>
          <button type="button" aria-label={d.hidden ? `Show ${label(d)}` : `Hide ${label(d)}`} aria-pressed={d.hidden} className="p-0.5 text-muted hover:text-fg" onClick={(e) => { e.stopPropagation(); mgr?.setHidden([d.id], !d.hidden); }}>
            <IconEye size={18} />
          </button>
        </Tip>
        <Tip label={d.locked ? 'Unlock' : 'Lock'}>
          <button type="button" aria-label={d.locked ? `Unlock ${label(d)}` : `Lock ${label(d)}`} aria-pressed={d.locked} className={cn('p-0.5 hover:text-fg', d.locked ? 'text-accent' : 'text-muted')} onClick={(e) => { e.stopPropagation(); mgr?.setLocked([d.id], !d.locked); }}>
            <IconLock size={18} />
          </button>
        </Tip>
        <Tip label="Delete">
          <button type="button" aria-label={`Delete ${label(d)}`} className="p-0.5 text-muted opacity-0 hover:text-down group-hover:opacity-100" onClick={(e) => { e.stopPropagation(); mgr?.remove([d.id]); }}>
            <IconTrash size={18} />
          </button>
        </Tip>
      </div>
    );
  };

  return (
    <aside aria-label="Object tree" className="flex w-64 shrink-0 flex-col border-l border-line bg-surface" data-testid="object-tree">
      <div className="flex h-10 items-center justify-between border-b border-line px-3">
        <span className="font-semibold">Object tree</span>
        <button type="button" aria-label="Close object tree" className="p-1 text-muted hover:text-fg" onClick={() => api.getState().setPrefs({ objectTreeOpen: false })}>
          <IconClose size={18} />
        </button>
      </div>
      <div className="relative p-2">
        <IconSearch size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted" />
        <input className="nv-input h-9 pl-7" placeholder="Search drawings" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search drawings" />
      </div>
      <div className="flex gap-1 px-2 pb-2 text-[14px]">
        <button type="button" className="rounded-sm border border-line px-2 py-0.5 hover:bg-hover disabled:opacity-40" disabled={selection.length === 0} onClick={() => mgr?.shiftZ(selection, 1)}>
          Up
        </button>
        <button type="button" className="rounded-sm border border-line px-2 py-0.5 hover:bg-hover disabled:opacity-40" disabled={selection.length === 0} onClick={() => mgr?.shiftZ(selection, -1)}>
          Down
        </button>
        <button type="button" className="rounded-sm border border-line px-2 py-0.5 hover:bg-hover disabled:opacity-40" disabled={selection.length < 2} onClick={() => mgr?.group(selection)}>
          Group
        </button>
        <button type="button" className="rounded-sm border border-line px-2 py-0.5 hover:bg-hover disabled:opacity-40" disabled={selection.length === 0} onClick={() => mgr?.ungroup(selection)}>
          Ungroup
        </button>
      </div>
      <div role="tree" aria-label={`Drawings on ${slot.symbol}`} className="min-h-0 flex-1 overflow-y-auto px-1 pb-2">
        {list.length === 0 && <div className="p-4 text-center text-muted">No drawings on {slot.symbol.split(':')[1] ?? slot.symbol} yet. Pick a tool on the left.</div>}
        {groups.map((g) =>
          g.group ? (
            <div key={g.group} role="group">
              <div className="flex h-9 items-center gap-1 px-2 text-[14px] text-muted">▾ Group ({g.items.length})</div>
              {g.items.map((d) => row(d, true))}
            </div>
          ) : (
            g.items.map((d) => row(d, false))
          ),
        )}
      </div>
    </aside>
  );
}
