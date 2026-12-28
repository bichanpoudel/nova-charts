import { SWATCHES } from './swatches';
import { useLayoutEffect, useRef, useState, type JSX } from 'react';
import * as Menu from '@radix-ui/react-dropdown-menu';
import * as Popover from '@radix-ui/react-popover';
import { ArrowDownUp } from 'lucide-react';
import { getTool, reversePosition, type Drawing, type DrawingManager, type LineDash } from '@nova-charts/drawings';
import { drawingRegistry } from '../chart/registry';
import { IconCopy, IconEdit, IconLock, IconMore, IconSettings, IconTemplates, IconTrash } from '../icons';
import { MenuContent, MenuItem, MenuLabel, MenuSep, Tip } from '../primitives';
import { cn } from '../utils';

import { useTerminal, useTerminalApi } from '../state/store';
import { askText } from '../app-dialog-api';

function Btn({ label, onClick, children, active, testId }: { label: string; onClick?: () => void; children: React.ReactNode; active?: boolean; testId?: string }): JSX.Element {
  return (
    <Tip label={label} side="top">
      <button type="button" aria-label={label} aria-pressed={active} onClick={onClick} data-testid={testId} className={cn('inline-flex h-9 min-w-7 items-center justify-center rounded-sm px-1 hover:bg-hover', active && 'text-accent')}>
        {children}
      </button>
    </Tip>
  );
}

/** Floating toolbar shown above the selected drawing(s). */
export function DrawingToolbar({ mgr, drawings, x, y, chartId, onEditText }: { mgr: DrawingManager; drawings: Drawing[]; x: number; y: number; chartId: string; onEditText: (id: string) => void }): JSX.Element | null {
  const api = useTerminalApi();
  const templates = useTerminal((s) => s.prefs.toolTemplates);
  // Keep the whole bar inside the chart: its width depends on the tool, so measure it.
  const bar = useRef<HTMLDivElement | null>(null);
  const [maxLeft, setMaxLeft] = useState(Infinity);
  useLayoutEffect(() => {
    const el = bar.current;
    const host = el?.offsetParent;
    if (el && host) setMaxLeft(host.clientWidth - el.offsetWidth - 4);
  }, [x, drawings]);
  if (drawings.length === 0) return null;
  const first = drawings[0]!;
  const ids = drawings.map((d) => d.id);
  const def = getTool(first.type);
  const style = first.style;
  const patchStyle = (p: Partial<Drawing['style']>): void => mgr.update(ids, (d) => ({ ...d, style: { ...d.style, ...p } }));
  // Plain text has no line: its colour swatch is the text colour.
  const plainText = drawings.every((d) => d.type === 'text' || d.type === 'anchored-text');
  const setColor = (c: string): void => patchStyle(plainText ? { color: c, textColor: c } : { color: c });
  const locked = drawings.every((d) => d.locked);
  const tpl = templates[first.type] ?? [];
  const s = api.getState();
  return (
    <div
      ref={bar}
      role="toolbar"
      aria-label="Drawing toolbar"
      className="absolute z-[2] flex w-max items-center gap-0.5 rounded-md border border-line bg-raised p-0.5 text-fg shadow-lg"
      style={{ left: Math.max(4, Math.min(x, maxLeft)), top: Math.max(4, y) }}
      onPointerDown={(e) => e.stopPropagation()}
      data-testid="drawing-toolbar"
    >
      <Popover.Root>
        <Tip label="Colour" side="top">
          <Popover.Trigger asChild>
            <button type="button" aria-label="Colour" className="inline-flex h-9 w-9 items-center justify-center rounded-sm hover:bg-hover" data-testid="dt-color">
              <span className="h-4 w-4 rounded-sm border border-line" style={{ background: plainText ? style.textColor || 'var(--nv-text)' : style.color }} />
            </button>
          </Popover.Trigger>
        </Tip>
        <Popover.Portal>
          <Popover.Content side="top" sideOffset={6} className="nv-menu w-auto p-2">
            <div className="grid grid-cols-6 gap-1">
              {SWATCHES.map((c) => (
                <Popover.Close asChild key={c}>
                  <button type="button" aria-label={`Colour ${c}`} className={cn('h-8 w-8 rounded-sm border', c === style.color ? 'border-accent' : 'border-line')} style={{ background: c }} onClick={() => setColor(c)} />
                </Popover.Close>
              ))}
            </div>
            <label className="mt-2 flex items-center gap-2 text-[14px] text-muted">
              Custom
              <input type="color" value={/^#[0-9a-f]{6}$/i.test(style.color) ? style.color : '#5b8cff'} onChange={(e) => setColor(e.target.value)} aria-label="Custom colour" />
            </label>
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
      <Menu.Root>
        <Tip label="Line width" side="top">
          <Menu.Trigger asChild>
            <button type="button" aria-label="Line width" className="inline-flex h-9 items-center gap-1 rounded-sm px-1.5 text-[14px] hover:bg-hover" data-testid="dt-width">
              <span className="inline-block w-4 rounded-full bg-current" style={{ height: Math.max(1, style.width) }} />
              {style.width}px
            </button>
          </Menu.Trigger>
        </Tip>
        <MenuContent className="w-32">
          {[1, 1.5, 2, 3, 4].map((w) => (
            <MenuItem key={w} checked={style.width === w} onSelect={() => patchStyle({ width: w })}>
              {w}px
            </MenuItem>
          ))}
        </MenuContent>
      </Menu.Root>
      <Menu.Root>
        <Tip label="Line style" side="top">
          <Menu.Trigger asChild>
            <button type="button" aria-label="Line style" className="inline-flex h-9 w-10 items-center justify-center rounded-sm hover:bg-hover" data-testid="dt-dash">
              <svg width="18" height="6" aria-hidden="true">
                <line x1="1" y1="3" x2="17" y2="3" stroke="currentColor" strokeWidth="1.5" strokeDasharray={style.dash === 'dashed' ? '4 3' : style.dash === 'dotted' ? '1 3' : undefined} />
              </svg>
            </button>
          </Menu.Trigger>
        </Tip>
        <MenuContent className="w-36">
          {(['solid', 'dashed', 'dotted'] as LineDash[]).map((d) => (
            <MenuItem key={d} checked={style.dash === d} onSelect={() => patchStyle({ dash: d })}>
              {d[0]!.toUpperCase() + d.slice(1)}
            </MenuItem>
          ))}
        </MenuContent>
      </Menu.Root>
      {def?.textEditable && drawings.length === 1 && (
        <Btn label="Edit text" onClick={() => onEditText(first.id)} testId="dt-text">
          <IconEdit size={20} />
        </Btn>
      )}
      {drawings.every((d) => d.type === 'long-position' || d.type === 'short-position') && (
        <Btn label={first.type === 'long-position' ? 'Reverse to short' : 'Reverse to long'} onClick={() => mgr.update(ids, reversePosition, 'reverse')} testId="dt-reverse">
          <ArrowDownUp size={20} strokeWidth={1.6} aria-hidden />
        </Btn>
      )}
      <Menu.Root>
        <Tip label="Templates" side="top">
          <Menu.Trigger asChild>
            <button type="button" aria-label="Drawing templates" className="inline-flex h-9 w-9 items-center justify-center rounded-sm hover:bg-hover">
              <IconTemplates size={20} />
            </button>
          </Menu.Trigger>
        </Tip>
        <MenuContent className="w-56">
          <MenuLabel>{def?.label ?? first.type} templates</MenuLabel>
          {tpl.length === 0 && <div className="px-3 py-1 text-[14px] text-muted">No templates yet.</div>}
          {tpl.map((t) => (
            <MenuItem key={t.name} onSelect={() => mgr.update(ids, (d) => ({ ...d, style: { ...d.style, ...t.style }, params: { ...d.params, ...t.params } }))}>
              {t.name}
            </MenuItem>
          ))}
          <MenuSep />
          <MenuItem
            onSelect={async () => {
              const name = await askText('Save style as template', `${def?.label ?? 'Style'} ${tpl.length + 1}`);
              if (!name) return;
              s.setPrefs({ toolTemplates: { ...templates, [first.type]: [...tpl.filter((x) => x.name !== name), { name, style: { ...first.style }, params: { ...first.params } }] } });
              s.notify(`Template “${name}” saved`, 'success');
            }}
          >
            Save style as template…
          </MenuItem>
          <MenuItem
            onSelect={() => {
              for (const c of s.layout.charts) drawingRegistry.get(c.id)?.setToolDefaults(first.type, { style: { ...first.style, text: '' }, params: { ...first.params } });
              s.notify('New drawings of this tool will use this style', 'info');
            }}
          >
            Use as default for new drawings
          </MenuItem>
        </MenuContent>
      </Menu.Root>
      <Btn label={locked ? 'Unlock' : 'Lock'} active={locked} onClick={() => mgr.setLocked(ids, !locked)} testId="dt-lock">
        <IconLock size={20} />
      </Btn>
      {drawings.length === 1 && (
        <Btn label="Settings" onClick={() => s.setUi({ drawingSettings: { chartId, drawingId: first.id } })} testId="dt-settings">
          <IconSettings size={20} />
        </Btn>
      )}
      <Btn label="Delete" onClick={() => mgr.remove(ids)} testId="dt-delete">
        <IconTrash size={20} />
      </Btn>
      <Menu.Root>
        <Tip label="More" side="top">
          <Menu.Trigger asChild>
            <button type="button" aria-label="More drawing actions" className="inline-flex h-9 w-9 items-center justify-center rounded-sm hover:bg-hover" data-testid="dt-more">
              <IconMore size={20} />
            </button>
          </Menu.Trigger>
        </Tip>
        <MenuContent className="w-56">
          <MenuItem icon={<IconCopy size={18} />} shortcut="Ctrl+D" onSelect={() => mgr.duplicate(ids)}>
            Clone
          </MenuItem>
          <MenuItem shortcut="Ctrl+C" onSelect={() => mgr.copy(ids)}>
            Copy
          </MenuItem>
          <MenuSep />
          <MenuItem onSelect={() => mgr.bringToFront(ids)}>Bring to front</MenuItem>
          <MenuItem onSelect={() => mgr.shiftZ(ids, 1)}>Bring forward</MenuItem>
          <MenuItem onSelect={() => mgr.shiftZ(ids, -1)}>Send backward</MenuItem>
          <MenuItem onSelect={() => mgr.sendToBack(ids)}>Send to back</MenuItem>
          <MenuSep />
          {drawings.length > 1 && <MenuItem onSelect={() => mgr.group(ids)}>Group</MenuItem>}
          {drawings.some((d) => d.group) && <MenuItem onSelect={() => mgr.ungroup(ids)}>Ungroup</MenuItem>}
          <MenuItem onSelect={() => mgr.setHidden(ids, true)}>Hide</MenuItem>
        </MenuContent>
      </Menu.Root>
    </div>
  );
}
