import * as Popover from '@radix-ui/react-popover';
import { CATEGORIES, getTool, SMART_TOOLS, toolsIn, type ToolCategoryId, type ToolDefinition } from '@nova-charts/drawings';
import { useMemo, useState, type ReactNode } from 'react';
import { chartRegistry, drawingRegistry } from '../chart/registry';
import { IconChevronRight, IconSearch, IconStar } from '../icons';
import { cn, Kbd, shortcutLabel, Tip } from '../primitives';
import { activeChart, useTerminal, useTerminalApi } from '../state/store';
import { ALL_EMOJI, EMOJI_GROUPS } from './emoji';
import { askConfirm } from '../AppDialog';

/** Stable empty list: selectors must not return a fresh [] (that loops re-renders). */
const NO_DRAWINGS: readonly never[] = [];

export function ToolIcon({ path, size = 18 }: { path: string; size?: number }): JSX.Element {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={path} />
    </svg>
  );
}

const ICON = {
  measure: 'M4 20L20 4M7 17l2 2M10 14l2 2M13 11l2 2M16 8l2 2',
  zoom: 'M10.5 10.5m-6 0a6 6 0 1 0 12 0a6 6 0 1 0-12 0M15 15l5 5M8 10.5h5M10.5 8v5',
  magnet: 'M6 4v8a6 6 0 0 0 12 0V4h-4v8a2 2 0 0 1-4 0V4zM6 8h4M14 8h4',
  stay: 'M5 19l3-1L19 7l-2-2L6 16zM14 6l2 2M4 4l3 3',
  tree: 'M4 5h6M4 12h6M4 19h6M14 5h6M16 12h4M16 19h4M14 5v14',
  favorites: 'M12 3.8l2.5 5.2 5.6.7-4.1 3.9 1 5.6L12 16.5l-5 2.7 1-5.6-4.1-3.9 5.6-.7z',
};

/** Effective shortcut for a tool (user override wins; '' disables). */
export function toolShortcut(def: ToolDefinition, overrides: Record<string, string>): string | undefined {
  const o = overrides[def.type];
  if (o !== undefined) return o || undefined;
  return def.shortcut;
}

function RailButton({ label, shortcut, active, onClick, children, testId }: { label: string; shortcut?: string; active?: boolean; onClick?: () => void; children: ReactNode; testId?: string }): JSX.Element {
  return (
    <Tip label={label} shortcut={shortcut} side="right">
      <button
        type="button"
        aria-label={label}
        aria-pressed={active}
        onClick={onClick}
        data-testid={testId}
        className={cn('inline-flex h-[var(--rb,40px)] w-10 items-center justify-center rounded-md text-fg hover:bg-hover', active && 'bg-accent/20 text-accent')}
      >
        {children}
      </button>
    </Tip>
  );
}

/** Category button: main area arms the last tool, the corner chevron opens the fly-out. */
function CategoryButton({ cat }: { cat: (typeof CATEGORIES)[number] }): JSX.Element {
  const api = useTerminalApi();
  const lastTool = useTerminal((s) => s.prefs.lastTool[cat.id]);
  const activeTool = useTerminal((s) => s.activeTool);
  const overrides = useTerminal((s) => s.prefs.toolShortcuts);
  const [open, setOpen] = useState(false);
  const tools = toolsIn(cat.id);
  const current = (lastTool && getTool(lastTool)) || tools[0];
  const isActive = !!activeTool && tools.some((t) => t.type === activeTool);
  const arm = (def: ToolDefinition): void => {
    const s = api.getState();
    s.setPrefs({ lastTool: { ...s.prefs.lastTool, [cat.id]: def.type } });
    s.setActiveTool(def.mode === 'cursor' ? null : def.type);
    setOpen(false);
  };
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <div className="relative">
        <Tip label={current ? `${current.label}` : cat.label} shortcut={current ? toolShortcut(current, overrides) : undefined} side="right">
          <button
            type="button"
            aria-label={current ? current.label : cat.label}
            aria-pressed={isActive}
            className={cn('inline-flex h-[var(--rb,40px)] w-10 items-center justify-center rounded-md text-fg hover:bg-hover', isActive && 'bg-accent/20 text-accent')}
            onClick={() => (cat.id === 'smart' || cat.id === 'stickers' || !current ? setOpen(true) : arm(current))}
            data-testid={`tool-cat-${cat.id}`}
          >
            <ToolIcon path={current?.icon ?? cat.icon} />
          </button>
        </Tip>
        <Popover.Trigger asChild>
          <button type="button" aria-label={`${cat.label} tools`} className="absolute -right-0.5 bottom-0 inline-flex h-3.5 w-3.5 items-center justify-center rounded-sm text-muted hover:text-fg" data-testid={`tool-flyout-${cat.id}`}>
            <IconChevronRight size={10} />
          </button>
        </Popover.Trigger>
      </div>
      <Popover.Portal>
        <Popover.Content side="right" align="start" sideOffset={8} collisionPadding={8} className="nv-menu w-72 p-0">
          {cat.id === 'stickers' ? <EmojiPicker onPick={() => setOpen(false)} /> : cat.id === 'smart' ? <SmartList onDone={() => setOpen(false)} /> : <ToolList cat={cat.id} onPick={arm} />}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function ToolList({ cat, onPick }: { cat: ToolCategoryId; onPick: (d: ToolDefinition) => void }): JSX.Element {
  const api = useTerminalApi();
  const favs = useTerminal((s) => s.prefs.favoriteTools);
  const overrides = useTerminal((s) => s.prefs.toolShortcuts);
  const activeTool = useTerminal((s) => s.activeTool);
  const [q, setQ] = useState('');
  const tools = toolsIn(cat).filter((t) => t.label.toLowerCase().includes(q.toLowerCase()));
  const groups = useMemo(() => {
    const m = new Map<string, ToolDefinition[]>();
    for (const t of tools) m.set(t.group ?? '', [...(m.get(t.group ?? '') ?? []), t]);
    return [...m];
  }, [tools]);
  const toggleFav = (type: string): void => {
    const s = api.getState();
    s.setPrefs({ favoriteTools: favs.includes(type) ? favs.filter((x) => x !== type) : [...favs, type] });
  };
  return (
    <div className="flex max-h-[70vh] flex-col">
      <div className="relative border-b border-line p-2">
        <IconSearch size={16} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted" />
        <input autoFocus className="nv-input h-9 pl-7" placeholder="Search tools" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search tools" />
      </div>
      <div className="overflow-y-auto p-1" role="menu">
        {groups.map(([g, list]) => (
          <div key={g || 'all'}>
            {g && <div className="nv-label">{g}</div>}
            {list.map((t) => (
              <div key={t.type} role="menuitem" tabIndex={0} className={cn('nv-item group', activeTool === t.type && 'text-accent')} onClick={() => onPick(t)} onKeyDown={(e) => e.key === 'Enter' && onPick(t)} data-testid={`tool-${t.type}`}>
                <ToolIcon path={t.icon} size={18} />
                <span className="flex-1 truncate">{t.label}</span>
                {toolShortcut(t, overrides) && <Kbd>{shortcutLabel(toolShortcut(t, overrides)!)}</Kbd>}
                <button
                  type="button"
                  aria-label={favs.includes(t.type) ? `Remove ${t.label} from favourites` : `Add ${t.label} to favourites`}
                  aria-pressed={favs.includes(t.type)}
                  className={cn('rounded-sm p-0.5', favs.includes(t.type) ? 'text-warn' : 'text-muted opacity-0 group-hover:opacity-100')}
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleFav(t.type);
                  }}
                >
                  <IconStar size={14} fill={favs.includes(t.type) ? 'currentColor' : 'none'} />
                </button>
              </div>
            ))}
          </div>
        ))}
        {tools.length === 0 && <div className="p-4 text-center text-muted">No tools match.</div>}
      </div>
    </div>
  );
}

function EmojiPicker({ onPick }: { onPick: () => void }): JSX.Element {
  const api = useTerminalApi();
  const recent = useTerminal((s) => s.prefs.recentEmoji);
  const [q, setQ] = useState('');
  const pick = (e: string): void => {
    const s = api.getState();
    s.setPrefs({ recentEmoji: [e, ...recent.filter((x) => x !== e)].slice(0, 16), lastTool: { ...s.prefs.lastTool, stickers: 'emoji' } });
    // Every chart's next sticker uses the picked emoji.
    for (const c of s.layout.charts) drawingRegistry.get(c.id)?.setToolDefaults('emoji', { params: { emoji: e } });
    s.setActiveTool('emoji');
    onPick();
  };
  const results = q ? ALL_EMOJI.filter(([, n]) => n.includes(q.toLowerCase())) : null;
  const grid = (items: ReadonlyArray<[string, string]>): JSX.Element => (
    <div className="grid grid-cols-8 gap-0.5">
      {items.map(([e, n]) => (
        <button key={e + n} type="button" title={n} aria-label={n} className="h-9 rounded-sm text-[18px] hover:bg-hover" onClick={() => pick(e)}>
          {e}
        </button>
      ))}
    </div>
  );
  return (
    <div className="flex max-h-[70vh] flex-col">
      <div className="border-b border-line p-2">
        <input autoFocus className="nv-input h-9" placeholder="Search emoji and stickers" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search emoji" />
      </div>
      <div className="overflow-y-auto p-2">
        {results ? (
          results.length ? grid(results) : <div className="p-4 text-center text-muted">Nothing found.</div>
        ) : (
          <>
            {recent.length > 0 && (
              <>
                <div className="nv-label px-0">Recent</div>
                {grid(recent.map((e) => [e, ALL_EMOJI.find(([x]) => x === e)?.[1] ?? e]))}
              </>
            )}
            {EMOJI_GROUPS.map((g) => (
              <div key={g.name}>
                <div className="nv-label px-0">{g.name}</div>
                {grid(g.items)}
              </div>
            ))}
          </>
        )}
      </div>
    </div>
  );
}

function SmartList({ onDone }: { onDone: () => void }): JSX.Element {
  const api = useTerminalApi();
  const run = (id: (typeof SMART_TOOLS)[number]['id']): void => {
    const s = api.getState();
    const slot = activeChart(s);
    const chart = chartRegistry.get(slot.id);
    const mgr = drawingRegistry.get(slot.id);
    const main = chart?.mainSeries();
    if (!chart || !mgr || !main || main.store.length < 10) {
      s.notify('Not enough data on this chart yet', 'error');
      return;
    }
    const { from, to } = chart.timeScale().visibleBars();
    const tool = SMART_TOOLS.find((t) => t.id === id)!;
    const list = tool.run({ bars: main.store, from: Math.max(0, from), to: Math.min(main.store.length - 1, to), intervalMs: chart.timeScale().intervalMs });
    if (list.length === 0) {
      s.notify(`${tool.label}: nothing found in the visible range`, 'info');
      onDone();
      return;
    }
    const group = `g${Date.now().toString(36)}`;
    mgr.add(list.map((d) => ({ ...d, group })));
    s.notify(`${tool.label}: added ${list.length} drawing${list.length > 1 ? 's' : ''}`, 'success');
    onDone();
  };
  const calc = toolsIn('smart');
  return (
    <div className="max-h-[70vh] overflow-y-auto p-1" role="menu">
      <div className="nv-label">Analyse visible range</div>
      {SMART_TOOLS.map((t) => (
        <div key={t.id} role="menuitem" tabIndex={0} className="nv-item" onClick={() => run(t.id)} onKeyDown={(e) => e.key === 'Enter' && run(t.id)} data-testid={`smart-${t.id}`}>
          <ToolIcon path={t.icon} size={18} />
          <span className="flex-1">{t.label}</span>
        </div>
      ))}
      <div className="nv-label">Calculators</div>
      {calc.map((t) => (
        <div
          key={t.type}
          role="menuitem"
          tabIndex={0}
          className="nv-item"
          onClick={() => {
            api.getState().setActiveTool(t.type);
            onDone();
          }}
          onKeyDown={(e) => e.key === 'Enter' && api.getState().setActiveTool(t.type)}
        >
          <ToolIcon path={t.icon} size={18} />
          <span className="flex-1">{t.label}</span>
        </div>
      ))}
      <div className="nv-item" aria-disabled="true" data-disabled title="Needs an assistant provider (planned with the AI hook)">
        <ToolIcon path="M4 6h16M4 12h10M4 18h7M17 15l2 2 3-4" size={18} />
        <span className="flex-1">Describe to draw…</span>
        <span className="text-[11px] text-muted">needs assistant</span>
      </div>
      <div className="px-3 pb-2 pt-1 text-[12px] text-muted">Quick measure: hold Shift and drag on the chart.</div>
    </div>
  );
}

function ActionFlyout({ label, icon, children, active, testId }: { label: string; icon: string; children: ReactNode; active?: boolean; testId?: string }): JSX.Element {
  return (
    <Popover.Root>
      <Tip label={label} side="right">
        <Popover.Trigger asChild>
          <button type="button" aria-label={label} className={cn('inline-flex h-[var(--rb,40px)] w-10 items-center justify-center rounded-md hover:bg-hover', active ? 'text-accent' : 'text-fg')} data-testid={testId}>
            <ToolIcon path={icon} />
          </button>
        </Popover.Trigger>
      </Tip>
      <Popover.Portal>
        <Popover.Content side="right" align="start" sideOffset={8} className="nv-menu w-64">
          {children}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function FlyItem({ children, onClick, checked, disabled, testId }: { children: ReactNode; onClick?: () => void; checked?: boolean; disabled?: boolean; testId?: string }): JSX.Element {
  return (
    <Popover.Close asChild>
      <button type="button" className="nv-item w-full text-left" onClick={onClick} disabled={disabled} data-disabled={disabled || undefined} data-testid={testId}>
        <span className="w-4 text-accent">{checked ? '✓' : ''}</span>
        <span className="flex-1">{children}</span>
      </button>
    </Popover.Close>
  );
}

export function LeftToolbar(): JSX.Element {
  const api = useTerminalApi();
  const prefs = useTerminal((s) => s.prefs);
  const slot = useTerminal(activeChart);
  const drawings = useTerminal((s) => s.layout.drawings?.[activeChart(s).symbol]) ?? NO_DRAWINGS;
  const s = api.getState();
  const mgr = (): ReturnType<typeof drawingRegistry.get> => drawingRegistry.get(activeChart(api.getState()).id);
  const removeAll = async (): Promise<void> => {
    const nInd = activeChart(api.getState()).indicators?.length ?? 0;
    const n = drawings.length;
    if (n + nInd === 0) return s.notify('Nothing to remove', 'info');
    if (!(await askConfirm('Remove drawings and indicators?', `${n} drawing${n === 1 ? '' : 's'} and ${nInd} indicator${nInd === 1 ? '' : 's'} on ${slot.symbol} will be removed. Ctrl+Z undoes it.`, { okLabel: 'Remove all', danger: true }))) return;
    s.setDrawings(slot.symbol, []);
    s.updateChart({ indicators: [] });
  };
  const remove = async (): Promise<void> => {
    const n = drawings.length;
    if (n === 0) {
      s.notify('No drawings to remove', 'info');
      return;
    }
    if (!(await askConfirm(`Remove ${n} drawing${n > 1 ? 's' : ''}?`, `All drawings on ${slot.symbol} will be removed. You can undo this with Ctrl+Z.`, { okLabel: 'Remove', danger: true }))) return;
    s.setDrawings(slot.symbol, []);
    s.notify(`Removed ${n} drawing${n > 1 ? 's' : ''} (Ctrl+Z to undo)`, 'success');
  };
  return (
    <nav aria-label="Drawing tools" className="flex w-14 shrink-0 flex-col items-center gap-0.5 overflow-hidden border-r border-line bg-surface py-1.5 [&>*]:shrink-0" style={{ ['--rb' as string]: 'clamp(26px, calc((100dvh - 150px) / 21), 40px)' }} data-testid="left-toolbar">
      {CATEGORIES.map((c) => (
        <CategoryButton key={c.id} cat={c} />
      ))}
      <div className="my-0.5 h-px w-7 shrink-0 bg-line" />
      <RailButton label="Measure (or Shift-drag)" onClick={() => mgr()?.startMeasure()} testId="action-measure">
        <ToolIcon path={ICON.measure} />
      </RailButton>
      <RailButton label="Zoom in (drag a box)" onClick={() => mgr()?.startZoomBox()} testId="action-zoom">
        <ToolIcon path={ICON.zoom} />
      </RailButton>
      <ActionFlyout label={`Magnet: ${prefs.magnet}`} icon={ICON.magnet} active={prefs.magnet !== 'off'} testId="action-magnet">
        <div className="nv-label">Magnet</div>
        {(['off', 'weak', 'strong'] as const).map((m) => (
          <FlyItem key={m} checked={prefs.magnet === m} onClick={() => s.setPrefs({ magnet: m })} testId={`magnet-${m}`}>
            {m === 'off' ? 'Off' : m === 'weak' ? 'Weak magnet (snaps when close)' : 'Strong magnet (always snaps to OHLC)'}
          </FlyItem>
        ))}
        <FlyItem disabled>Snap to indicator values (with indicators)</FlyItem>
        <div className="px-3 pb-2 text-[12px] text-muted">Hold Alt to bypass the magnet while drawing.</div>
      </ActionFlyout>
      <RailButton label="Stay in drawing mode" active={prefs.stayInDrawingMode} onClick={() => s.setPrefs({ stayInDrawingMode: !prefs.stayInDrawingMode })} testId="action-stay">
        <ToolIcon path={ICON.stay} />
      </RailButton>
      <ActionFlyout label="Lock" icon="M5.5 10.5h13v9.5h-13zM8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" active={prefs.lockDrawings} testId="action-lock">
        <div className="nv-label">Lock</div>
        <FlyItem checked={prefs.lockDrawings} onClick={() => s.setPrefs({ lockDrawings: !prefs.lockDrawings })}>
          Lock all drawings
        </FlyItem>
        <FlyItem disabled>Lock all indicators (with indicators)</FlyItem>
        <FlyItem checked={prefs.lockDrawings} onClick={() => s.setPrefs({ lockDrawings: !prefs.lockDrawings })}>
          Lock all
        </FlyItem>
      </ActionFlyout>
      <ActionFlyout label="Hide" icon="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 12m-2.8 0a2.8 2.8 0 1 0 5.6 0M4 4l16 16" active={prefs.hideDrawings} testId="action-hide">
        <div className="nv-label">Hide</div>
        <FlyItem checked={prefs.hideDrawings} onClick={() => s.setPrefs({ hideDrawings: !prefs.hideDrawings })} testId="hide-drawings">
          Hide drawings
        </FlyItem>
        <FlyItem disabled>Hide indicators (with indicators)</FlyItem>
        <FlyItem disabled>Hide positions and orders (with trading)</FlyItem>
        <FlyItem checked={prefs.hideDrawings} onClick={() => s.setPrefs({ hideDrawings: !prefs.hideDrawings })}>
          Hide all
        </FlyItem>
      </ActionFlyout>
      <ActionFlyout label="Remove" icon="M5 7h14M10 7V5h4v2M7 7l1 12.5h8L17 7" testId="action-remove">
        <div className="nv-label">Remove</div>
        <FlyItem onClick={remove} testId="remove-drawings">
          Remove {drawings.length} drawing{drawings.length === 1 ? '' : 's'}
        </FlyItem>
        <FlyItem disabled>Remove indicators (with indicators)</FlyItem>
        <FlyItem onClick={() => void removeAll()} testId="remove-all">Remove drawings and indicators</FlyItem>
      </ActionFlyout>
      <div className="my-0.5 h-px w-7 shrink-0 bg-line" />
      <RailButton label="Object tree" active={prefs.objectTreeOpen} onClick={() => s.setPrefs({ objectTreeOpen: !prefs.objectTreeOpen })} testId="action-tree">
        <ToolIcon path={ICON.tree} />
      </RailButton>
      <RailButton label="Favourites toolbar" active={prefs.favoritesBarVisible} onClick={() => s.setPrefs({ favoritesBarVisible: !prefs.favoritesBarVisible })} testId="action-favorites">
        <ToolIcon path={ICON.favorites} />
      </RailButton>
    </nav>
  );
}

/** Floating, draggable bar with favourite tools. */
export function FavoritesBar(): JSX.Element | null {
  const api = useTerminalApi();
  const visible = useTerminal((s) => s.prefs.favoritesBarVisible);
  const favs = useTerminal((s) => s.prefs.favoriteTools);
  const activeTool = useTerminal((s) => s.activeTool);
  const overrides = useTerminal((s) => s.prefs.toolShortcuts);
  const [pos, setPos] = useState({ x: 64, y: 64 });
  if (!visible) return null;
  return (
    <div className="fixed z-30 flex items-center gap-0.5 rounded-md border border-line bg-raised p-1 shadow-lg" style={{ left: pos.x, top: pos.y }} role="toolbar" aria-label="Favourite drawing tools" data-testid="favorites-bar">
      <span
        className="cursor-grab px-1 text-muted"
        aria-hidden="true"
        onPointerDown={(e) => {
          const sx = e.clientX - pos.x;
          const sy = e.clientY - pos.y;
          const move = (ev: PointerEvent): void => setPos({ x: ev.clientX - sx, y: ev.clientY - sy });
          const up = (): void => {
            window.removeEventListener('pointermove', move);
            window.removeEventListener('pointerup', up);
          };
          window.addEventListener('pointermove', move);
          window.addEventListener('pointerup', up);
        }}
      >
        ⋮⋮
      </span>
      {favs.map((type) => {
        const t = getTool(type);
        if (!t) return null;
        return (
          <RailButton key={type} label={t.label} shortcut={toolShortcut(t, overrides)} active={activeTool === type} onClick={() => api.getState().setActiveTool(activeTool === type ? null : type)}>
            <ToolIcon path={t.icon} />
          </RailButton>
        );
      })}
      {favs.length === 0 && <span className="px-2 text-[13px] text-muted">Star tools in the fly-outs to add them here.</span>}
    </div>
  );
}

