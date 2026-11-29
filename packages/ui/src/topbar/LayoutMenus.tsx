import * as Menu from '@radix-ui/react-dropdown-menu';
import { useEffect, useRef, useState } from 'react';
import { chartRegistry } from '../chart/registry';
import { IconChevronDown, IconCopy, IconDownload, IconEdit, IconFolder, IconGrid, IconPlus, IconSave, IconSearch, IconStar, IconTrash, IconUpload } from '../icons';
import { cn, MenuContent, MenuItem, MenuLabel, MenuSep, Modal, Tip } from '../primitives';
import type { LayoutMeta, LayoutStorage } from '../state/storage';
import { GRID_PRESETS, gridShape, useTerminal, useTerminalApi } from '../state/store';
import type { GridId } from '../state/types';
import { askConfirm, askText } from '../AppDialog';

function GridGlyph({ rows, cols }: { rows: number; cols: number }): JSX.Element {
  return (
    <span className="grid h-4 w-7 gap-[2px]" style={{ gridTemplateRows: `repeat(${rows},1fr)`, gridTemplateColumns: `repeat(${cols},1fr)` }} aria-hidden="true">
      {Array.from({ length: rows * cols }, (_, i) => (
        <span key={i} className="rounded-[1px] border border-current opacity-80" />
      ))}
    </span>
  );
}

export function LayoutGridMenu(): JSX.Element {
  const api = useTerminalApi();
  const grid = useTerminal((s) => s.layout.grid);
  const [rows, setRows] = useState(2);
  const [cols, setCols] = useState(2);
  const shape = gridShape(grid);
  return (
    <Menu.Root>
      <Tip label="Layout grid">
        <Menu.Trigger asChild>
          <button type="button" className="inline-flex h-10 items-center gap-1 rounded-sm px-1.5 hover:bg-hover" aria-label="Layout grid" data-testid="grid-menu">
            {grid === '1' ? <IconGrid /> : <GridGlyph {...shape} />}
          </button>
        </Menu.Trigger>
      </Tip>
      <MenuContent align="end" className="w-60">
        <MenuLabel>Charts on screen</MenuLabel>
        {GRID_PRESETS.map((g) => (
          <MenuItem key={g.id} onSelect={() => api.getState().setGrid(g.id)} icon={<GridGlyph rows={g.rows} cols={g.cols} />} checked={grid === g.id}>
            {g.label}
          </MenuItem>
        ))}
        <MenuSep />
        <MenuLabel>Custom grid</MenuLabel>
        <div className="flex items-center gap-2 px-2 pb-2" onKeyDown={(e) => e.stopPropagation()}>
          <input type="number" min={1} max={4} value={rows} onChange={(e) => setRows(+e.target.value)} className="nv-input h-9 w-14" aria-label="Rows" />
          ×
          <input type="number" min={1} max={4} value={cols} onChange={(e) => setCols(+e.target.value)} className="nv-input h-9 w-14" aria-label="Columns" />
          <Menu.Item asChild>
            <button type="button" className="h-9 rounded-sm bg-accent px-2 text-accent-fg" onClick={() => api.getState().setGrid(`custom:${Math.min(4, Math.max(1, rows))}x${Math.min(4, Math.max(1, cols))}` as GridId)}>
              Apply
            </button>
          </Menu.Item>
        </div>
      </MenuContent>
    </Menu.Root>
  );
}

/** Small JPEG of the active chart for the layout list. */
export function layoutThumbnail(chartId: string | undefined): string | undefined {
  const chart = chartRegistry.get(chartId);
  if (!chart) return undefined;
  try {
    const shot = chart.takeScreenshot();
    const w = 240;
    const h = Math.round((shot.height / shot.width) * w) || 135;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    c.getContext('2d')?.drawImage(shot, 0, 0, w, h);
    return c.toDataURL('image/jpeg', 0.7);
  } catch {
    return undefined;
  }
}

function download(name: string, text: string, type = 'application/json'): void {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export function LayoutNameMenu({ storage }: { storage: LayoutStorage }): JSX.Element {
  const api = useTerminalApi();
  const name = useTerminal((s) => s.layout.name);
  const status = useTerminal((s) => s.saveStatus);
  const autosave = useTerminal((s) => s.prefs.autosave);
  const recentIds = useTerminal((s) => s.prefs.recentLayouts);
  const layoutId = useTerminal((s) => s.layout.id);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(name);
  const [recent, setRecent] = useState<LayoutMeta[]>([]);
  const fileInput = useRef<HTMLInputElement | null>(null);
  const s = api.getState();
  const thumb = (): string | undefined => {
    const st = api.getState();
    return layoutThumbnail(st.layout.charts[st.layout.active]?.id);
  };
  useEffect(() => setDraft(name), [name]);

  const refreshRecent = (): void => {
    void storage.list().then((all) => setRecent(recentIds.map((id) => all.find((m) => m.id === id)).filter((m): m is LayoutMeta => !!m && m.id !== layoutId)));
  };

  const statusText = status === 'saved' ? 'Saved' : status === 'saving' ? 'Saving…' : 'Unsaved';
  return (
    <div className="flex items-center">
      {editing ? (
        <input
          autoFocus
          className="nv-input h-9 w-40"
          value={draft}
          aria-label="Layout name"
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => {
            s.rename(draft);
            setEditing(false);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
            if (e.key === 'Escape') {
              setDraft(name);
              setEditing(false);
            }
          }}
        />
      ) : (
        <Tip label="Rename layout (double-click)">
          <button type="button" className="h-10 max-w-[160px] truncate rounded-sm px-2 text-[15px] hover:bg-hover" onDoubleClick={() => setEditing(true)} onClick={() => setEditing(true)} data-testid="layout-name">
            {name}
          </button>
        </Tip>
      )}
      <span className={cn('px-1 text-[13px]', status === 'unsaved' ? 'text-warn' : 'text-muted')} aria-live="polite" data-testid="save-status">
        {statusText}
      </span>
      <Menu.Root onOpenChange={(o) => o && refreshRecent()}>
        <Tip label="Layout menu">
          <Menu.Trigger asChild>
            <button type="button" className="inline-flex h-10 w-8 items-center justify-center rounded-sm hover:bg-hover" aria-label="Layout menu" data-testid="layout-menu">
              <IconChevronDown size={18} />
            </button>
          </Menu.Trigger>
        </Tip>
        <MenuContent align="end" className="w-64">
          <MenuItem icon={<IconSave size={20} />} shortcut="Ctrl+S" onSelect={() => void s.save(thumb()).then(() => s.notify('Layout saved', 'success'))}>
            Save
          </MenuItem>
          <MenuItem icon={<IconSave size={20} />} onSelect={async () => {
            const n = await askText('Save layout as', `${name} 2`);
            if (n) void s.saveAs(n, thumb());
          }}>
            Save as…
          </MenuItem>
          <MenuItem icon={<IconEdit size={20} />} onSelect={() => setEditing(true)}>
            Rename
          </MenuItem>
          <MenuItem icon={<IconCopy size={20} />} onSelect={() => void s.copyLayout()}>
            Make a copy
          </MenuItem>
          <MenuItem icon={<IconPlus size={20} />} onSelect={() => s.newLayout()}>
            New layout
          </MenuItem>
          <MenuItem icon={<IconFolder size={20} />} shortcut="." onSelect={() => s.setUi({ layoutsOpen: true })}>
            Open layout…
          </MenuItem>
          {recent.length > 0 && (
            <>
              <MenuSep />
              <MenuLabel>Recently used</MenuLabel>
              {recent.slice(0, 5).map((m) => (
                <MenuItem key={m.id} onSelect={() => void s.openLayout(m.id)}>
                  {m.name}
                </MenuItem>
              ))}
            </>
          )}
          <MenuSep />
          <MenuItem icon={<IconUpload size={20} />} onSelect={() => fileInput.current?.click()}>
            Import JSON…
          </MenuItem>
          <MenuItem icon={<IconDownload size={20} />} onSelect={() => download(`${name.replace(/[^\w-]+/g, '_')}.json`, s.exportLayout())}>
            Export JSON
          </MenuItem>
          <MenuSep />
          <Menu.CheckboxItem className="nv-item" checked={autosave} onCheckedChange={(v) => s.setPrefs({ autosave: v === true })}>
            <span className="w-7 text-center text-accent">{autosave ? '✓' : ''}</span>
            Autosave
          </Menu.CheckboxItem>
          <MenuItem icon={<IconTrash size={20} />} onSelect={async () => {
            if (await askConfirm(`Delete layout “${name}”?`, 'This cannot be undone.', { okLabel: 'Delete', danger: true })) void s.deleteLayout(layoutId);
          }}>
            Delete
          </MenuItem>
        </MenuContent>
      </Menu.Root>
      <input
        ref={fileInput}
        type="file"
        accept="application/json,.json"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void f.text().then((t) => s.importLayout(t));
          e.target.value = '';
        }}
      />
    </div>
  );
}

export function OpenLayoutDialog({ storage }: { storage: LayoutStorage }): JSX.Element {
  const api = useTerminalApi();
  const open = useTerminal((s) => s.layoutsOpen);
  const current = useTerminal((s) => s.layout.id);
  const [items, setItems] = useState<LayoutMeta[]>([]);
  const [q, setQ] = useState('');
  const [onlyFav, setOnlyFav] = useState(false);
  const refresh = (): void => void storage.list().then(setItems);
  useEffect(() => {
    if (open) refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const shown = items.filter((m) => (!onlyFav || m.favorite) && (m.name.toLowerCase().includes(q.toLowerCase()) || m.symbol.toLowerCase().includes(q.toLowerCase())));
  return (
    <Modal open={open} onOpenChange={(o) => api.getState().setUi({ layoutsOpen: o })} title="Open layout" wide>
      <div className="flex items-center gap-2 border-b border-line p-3">
        <div className="relative flex-1">
          <IconSearch className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted" size={20} />
          <input className="nv-input pl-8" placeholder="Search layouts" value={q} onChange={(e) => setQ(e.target.value)} autoFocus aria-label="Search layouts" />
        </div>
        <button type="button" aria-pressed={onlyFav} onClick={() => setOnlyFav((v) => !v)} className={cn('inline-flex h-10 items-center gap-1 rounded-sm border border-line px-2', onlyFav && 'text-warn')}>
          <IconStar size={18} fill={onlyFav ? 'currentColor' : 'none'} /> Favourites
        </button>
      </div>
      <div className="grid flex-1 grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-3 overflow-y-auto p-3" data-testid="layout-list">
        {shown.length === 0 && <div className="col-span-full p-8 text-center text-muted">{items.length === 0 ? 'No saved layouts yet. Save one with Ctrl+S.' : 'No layouts match.'}</div>}
        {shown.map((m) => (
          <div key={m.id} className={cn('group relative overflow-hidden rounded-md border bg-bg', m.id === current ? 'border-accent' : 'border-line')}>
            <button type="button" className="block w-full text-left" onClick={() => void api.getState().openLayout(m.id)}>
              <div className="aspect-video w-full bg-hover">{m.thumbnail && <img src={m.thumbnail} alt="" className="h-full w-full object-cover" />}</div>
              <div className="p-2">
                <div className="truncate font-medium">{m.name}</div>
                <div className="truncate text-[13px] text-muted">
                  {m.symbol.split(':')[1] ?? m.symbol} · {m.interval} · {new Date(m.updatedAt).toLocaleString()}
                </div>
              </div>
            </button>
            <button
              type="button"
              aria-label={m.favorite ? `Unfavourite ${m.name}` : `Favourite ${m.name}`}
              aria-pressed={m.favorite}
              className={cn('absolute right-1.5 top-1.5 rounded-sm bg-surface/80 p-1', m.favorite ? 'text-warn' : 'text-muted')}
              onClick={() => void api.getState().toggleFavorite(m.id).then(refresh)}
            >
              <IconStar size={18} fill={m.favorite ? 'currentColor' : 'none'} />
            </button>
          </div>
        ))}
      </div>
    </Modal>
  );
}
