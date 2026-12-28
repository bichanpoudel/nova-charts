import { toolShortcut } from './tool-shortcut';
import { Eye, EyeOff, Search, Lock, LockOpen, Magnet, PencilLine, Ruler, Star, Trash2, ZoomIn, ZoomOut } from 'lucide-react';
import * as Popover from '@radix-ui/react-popover';
import { allTools, CATEGORIES, getTool, toolsIn, type ToolCategoryId, type ToolDefinition } from '@nova-charts/drawings';
import { Fragment, useMemo, useRef, useState, type ReactNode, type JSX } from 'react';
import { chartRegistry, drawingRegistry } from '../chart/registry';
import { IconCheck, IconChevronRight, IconSearch, IconStar } from '../icons';
import { Tip } from '../primitives';
import { cn, moveMenuFocus, shortcutLabel } from '../utils';

import { activeChart, useTerminal, useTerminalApi } from '../state/store';
import { ALL_EMOJI, EMOJI_GROUPS, SYMBOLS } from './emoji';
import { askConfirm } from '../app-dialog-api';

/** Stable empty list: selectors must not return a fresh [] (that loops re-renders). */
const NO_DRAWINGS: readonly never[] = [];

/**
 * A tool icon: `outline|fill|tint` path data on a 24px grid. The tint (zones) is drawn faint
 * underneath, then the outline, then solid fills (anchor dots, candle bodies) on top.
 */
export function ToolIcon({ path, size = 24, fluid }: { path: string; size?: number; fluid?: boolean }): JSX.Element {
  const [outline, fill, tint] = path.split('|');
  return (
    <svg width={size} height={size} className={fluid ? 'h-[var(--ri)] w-[var(--ri)]' : undefined} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.05} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {tint && <path d={tint} fill="currentColor" stroke="none" opacity={0.22} />}
      {outline && <path d={outline} />}
      {fill && <path d={fill} fill="currentColor" stroke="none" />}
    </svg>
  );
}



function Divider(): JSX.Element {
  return <div role="separator" className="my-0.5 h-px w-7 shrink-0 bg-line" />;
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
        className={cn('inline-flex h-[var(--rb,44px)] w-[calc(var(--rb,44px)+4px)] items-center justify-center rounded-md text-fg hover:bg-hover', active && 'bg-accent/15 text-accent hover:bg-accent/20')}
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
    if (def.sticky) s.notify(`${def.label} stays on for more strokes. Press Esc to finish.`, 'info');
    setOpen(false);
  };
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <div className="group relative">
        <Tip label={current ? `${current.label}` : cat.label} shortcut={current ? toolShortcut(current, overrides) : undefined} side="right">
          <button
            type="button"
            aria-label={current ? current.label : cat.label}
            aria-pressed={isActive}
            className={cn('inline-flex h-[var(--rb,44px)] w-[calc(var(--rb,44px)+4px)] items-center justify-center rounded-md text-fg transition-colors hover:bg-hover', isActive && 'bg-accent/15 text-accent hover:bg-accent/20', open && 'bg-hover')}
            onClick={() => {
              if (cat.id === 'stickers' || !current) return setOpen(true);
              // Clicking the armed tool again puts it away.
              if (isActive) {
                drawingRegistry.get(activeChart(api.getState()).id)?.setTool(null);
                api.getState().setActiveTool(null);
                return;
              }
              arm(current);
            }}
            data-testid={`tool-cat-${cat.id}`}
          >
            <ToolIcon path={current?.icon ?? cat.icon} size={28} fluid />
          </button>
        </Tip>
        <Popover.Trigger asChild>
          {/* The fly-out arrow shows on hover, as its own target on the right edge. */}
          <button
            type="button"
            aria-label={cat.label.includes('tools') ? cat.label : `${cat.label} tools`}
            className="absolute -right-1.5 top-1/2 inline-flex h-7 w-3.5 -translate-y-1/2 nv-reveal items-center justify-center rounded-sm text-muted opacity-0 transition-opacity hover:bg-hover hover:text-fg focus-visible:opacity-100 group-hover:opacity-100 data-[state=open]:text-accent data-[state=open]:opacity-100"
            data-testid={`tool-flyout-${cat.id}`}
          >
            <IconChevronRight size={11} />
          </button>
        </Popover.Trigger>
      </div>
      <Popover.Portal>
        <Popover.Content side="right" align="start" sideOffset={8} collisionPadding={8} avoidCollisions className={cn('nv-menu max-h-none p-0', cat.id === 'stickers' ? 'w-[360px]' : 'w-80')}>
          {cat.id === 'stickers' ? <EmojiPicker onPick={() => setOpen(false)} /> : <ToolList cat={cat.id} onPick={arm} />}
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
  const cursorMode = useTerminal((s) => s.prefs.lastTool['cursors']);
  const all = toolsIn(cat);
  const tools = all;
  const groups = useMemo(() => {
    const m = new Map<string, ToolDefinition[]>();
    for (const t of tools) m.set(t.group ?? '', [...(m.get(t.group ?? '') ?? []), t]);
    return [...m];
  }, [tools]);
  const showHeaders = cat !== 'cursors';
  const isCurrent = (t: ToolDefinition): boolean => activeTool === t.type || (cat === 'cursors' && !activeTool && (cursorMode ?? 'cursor-cross') === t.type);
  const toggleFav = (type: string): void => {
    const s = api.getState();
    s.setPrefs({ favoriteTools: favs.includes(type) ? favs.filter((x) => x !== type) : [...favs, type] });
  };
  return (
    <div className="flex max-h-[calc(var(--radix-popover-content-available-height,85vh)-4px)] flex-col">
      <div className="overflow-y-auto py-1" role="menu" onKeyDown={moveMenuFocus}>
        {groups.map(([g, list], gi) => (
          <div key={g || 'all'}>
            {gi > 0 && <div className="mx-3 my-1 h-px bg-line" role="separator" />}
            {showHeaders && g && <div className="nv-label px-4 pt-2">{g}</div>}
            {list.map((t) => {
              const sc = toolShortcut(t, overrides);
              const current = isCurrent(t);
              return (
                <div
                  key={t.type}
                  role="menuitem"
                  tabIndex={0}
                  aria-current={current || undefined}
                  className={cn('nv-item group mx-1 h-9 gap-3 px-3', current && 'bg-accent/15 hover:bg-accent/20')}
                  onClick={() => onPick(t)}
                  onKeyDown={(e) => e.key === 'Enter' && onPick(t)}
                  data-testid={`tool-${t.type}`}
                >
                  <span className={cn('inline-flex shrink-0', current ? 'text-accent' : 'text-fg')}>
                    <ToolIcon path={t.icon} size={24} />
                  </span>
                  <span className="flex-1 truncate">{t.label}</span>
                  {sc && <span className="shrink-0 text-[13px] text-muted">{shortcutLabel(sc)}</span>}
                  {cat !== 'cursors' && (
                    <button
                      type="button"
                      aria-label={favs.includes(t.type) ? `Remove ${t.label} from favourites` : `Add ${t.label} to favourites`}
                      aria-pressed={favs.includes(t.type)}
                      className={cn('rounded-sm p-0.5', favs.includes(t.type) ? 'text-warn' : 'nv-reveal text-muted opacity-0 focus-visible:opacity-100 group-hover:opacity-100')}
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleFav(t.type);
                      }}
                    >
                      <IconStar size={16} fill={favs.includes(t.type) ? 'currentColor' : 'none'} />
                    </button>
                  )}
                </div>
              );
            })}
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
  const [tab, setTab] = useState<'emoji' | 'symbols'>('emoji');
  const [section, setSection] = useState(0);
  const scroller = useRef<HTMLDivElement | null>(null);
  const pick = (e: string): void => {
    const s = api.getState();
    s.setPrefs({ recentEmoji: [e, ...recent.filter((x) => x !== e)].slice(0, 16), lastTool: { ...s.prefs.lastTool, stickers: 'emoji' } });
    // Every chart's next sticker uses the picked emoji.
    for (const c of s.layout.charts) drawingRegistry.get(c.id)?.setToolDefaults('emoji', { params: { emoji: e } });
    s.setActiveTool('emoji');
    onPick();
  };
  const results = q ? [...ALL_EMOJI, ...SYMBOLS].filter(([, n]) => n.includes(q.toLowerCase())) : null;
  const grid = (items: ReadonlyArray<[string, string]>, symbols = false): JSX.Element => (
    <div className="grid grid-cols-8 gap-0.5">
      {items.map(([e, n]) => (
        <button key={e + n} type="button" title={n} aria-label={n} className={cn('h-10 rounded-sm hover:bg-hover', symbols ? 'text-[20px] text-fg' : 'text-[22px]')} onClick={() => pick(e)}>
          {e}
        </button>
      ))}
    </div>
  );
  const jump = (i: number): void => {
    setSection(i);
    scroller.current?.querySelector(`[data-group="${i}"]`)?.scrollIntoView({ block: 'start' });
  };
  return (
    <div className="flex h-[min(70vh,560px)] flex-col">
      <div className="border-b border-line p-2">
        <input autoFocus className="nv-input h-9" placeholder="Search emoji and symbols" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search emoji" />
      </div>
      {tab === 'emoji' && !results && (
        <div className="flex gap-0.5 border-b border-line px-1" role="tablist" aria-label="Emoji groups">
          {EMOJI_GROUPS.map((g, i) => (
            <button key={g.name} type="button" role="tab" aria-selected={section === i} title={g.name} aria-label={g.name} onClick={() => jump(i)} className={cn('h-10 flex-1 border-b-2 text-[18px]', section === i ? 'border-accent' : 'border-transparent opacity-70 hover:opacity-100')}>
              {g.items[0]![0]}
            </button>
          ))}
        </div>
      )}
      <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto p-2">
        {results ? (
          results.length ? grid(results) : <div className="p-4 text-center text-muted">Nothing found.</div>
        ) : tab === 'symbols' ? (
          <>
            <div className="nv-label px-0">Symbols (take the drawing colour)</div>
            {grid(SYMBOLS, true)}
          </>
        ) : (
          <>
            {recent.length > 0 && (
              <>
                <div className="nv-label px-0">Recent</div>
                {grid(recent.map((e) => [e, ALL_EMOJI.find(([x]) => x === e)?.[1] ?? e]))}
              </>
            )}
            {EMOJI_GROUPS.map((g, i) => (
              <div key={g.name} data-group={i}>
                <div className="nv-label px-0">{g.name}</div>
                {grid(g.items)}
              </div>
            ))}
          </>
        )}
      </div>
      <div className="flex justify-center gap-6 border-t border-line" role="tablist" aria-label="Sticker kinds">
        {(['emoji', 'symbols'] as const).map((t) => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={cn('h-10 border-t-2 px-2 font-semibold', tab === t ? 'border-accent text-fg' : 'border-transparent text-muted hover:text-fg')} data-testid={`sticker-tab-${t}`}>
            {t === 'emoji' ? 'Emojis' : 'Symbols'}
          </button>
        ))}
      </div>
    </div>
  );
}

function ActionFlyout({ label, icon, children, active, testId }: { label: string; icon: ReactNode; children: ReactNode; active?: boolean; testId?: string }): JSX.Element {
  return (
    <Popover.Root>
      <Tip label={label} side="right">
        <Popover.Trigger asChild>
          <button type="button" aria-label={label} className={cn('inline-flex h-[var(--rb,44px)] w-[calc(var(--rb,44px)+4px)] items-center justify-center rounded-md hover:bg-hover', active ? 'text-accent' : 'text-fg')} data-testid={testId}>
            {icon}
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
        <span className="flex w-4 shrink-0 justify-center text-accent">{checked && <IconCheck size={16} />}</span>
        <span className="flex-1">{children}</span>
      </button>
    </Popover.Close>
  );
}

/** Search every drawing tool from one place; picking a result arms it. */
function ToolSearch(): JSX.Element {
  const api = useTerminalApi();
  const overrides = useTerminal((s) => s.prefs.toolShortcuts);
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const results = useMemo(() => {
    const needle = q.trim().toLowerCase();
    // The cursor styles live in their own fly-out; everything here draws something.
    const tools = allTools().filter((t) => t.category !== 'cursors');
    return needle ? tools.filter((t) => `${t.label} ${t.group ?? ''}`.toLowerCase().includes(needle)) : tools;
    // Tools are registered when the first chart mounts, after this button: look them up again on open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, open]);
  const pick = (def: ToolDefinition): void => {
    const s = api.getState();
    s.setPrefs({ lastTool: { ...s.prefs.lastTool, [def.category]: def.type } });
    s.setActiveTool(def.type);
    setOpen(false);
    setQ('');
  };
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Tip label="Search tools" side="right">
        <Popover.Trigger asChild>
          <button type="button" aria-label="Search tools" className={cn('inline-flex h-[var(--rb,44px)] w-[calc(var(--rb,44px)+4px)] items-center justify-center rounded-md text-fg hover:bg-hover', open && 'bg-hover')} data-testid="tool-search">
            <Search size={28} strokeWidth={1.05} className="h-[var(--ri)] w-[var(--ri)]" aria-hidden />
          </button>
        </Popover.Trigger>
      </Tip>
      <Popover.Portal>
        <Popover.Content side="right" align="start" sideOffset={8} collisionPadding={8} className="nv-menu flex max-h-[min(560px,calc(100vh-24px))] w-80 flex-col p-0" onKeyDown={moveMenuFocus}>
          <div className="relative border-b border-line p-2">
            <IconSearch size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted" />
            <input
              autoFocus
              className="nv-input h-9 pl-8"
              placeholder="Search tools"
              aria-label="Search tools"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && results[0] && pick(results[0])}
              data-testid="tool-search-input"
            />
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto py-1" role={results.length ? 'menu' : undefined}>
            {results.map((t) => {
              const sc = toolShortcut(t, overrides);
              return (
                <div key={t.type} role="menuitem" tabIndex={0} className="nv-item mx-1 h-9 gap-3 px-3" onClick={() => pick(t)} onKeyDown={(e) => e.key === 'Enter' && pick(t)} data-testid={`search-${t.type}`}>
                  <span className="inline-flex shrink-0 text-fg">
                    <ToolIcon path={t.icon} size={22} />
                  </span>
                  <span className="flex-1 truncate">{t.label}</span>
                  {sc && <span className="shrink-0 text-[13px] text-muted">{shortcutLabel(sc)}</span>}
                </div>
              );
            })}
            {results.length === 0 && <div className="p-4 text-center text-muted">No tools match.</div>}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

export function LeftToolbar(): JSX.Element {
  const api = useTerminalApi();
  const prefs = useTerminal((s) => s.prefs);
  const slot = useTerminal(activeChart);
  const drawings = useTerminal((s) => s.layout.drawings?.[activeChart(s).symbol]) ?? NO_DRAWINGS;
  const nInd = useTerminal((s) => activeChart(s).indicators?.length ?? 0);
  const armed = useTerminal((s) => s.armedAction);
  const compact = useTerminal((s) => s.compact);
  const indicatorsHidden = useTerminal((s) => !!s.indicatorsOff[activeChart(s).id]);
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
    <nav aria-label="Drawing tools" className={cn('flex w-14 shrink-0 flex-col items-center gap-px overflow-y-auto overflow-x-hidden border-r border-line bg-surface py-2 [&>*]:shrink-0', compact && 'absolute inset-y-0 left-0 z-20 shadow-lg')} style={{ ['--rb' as string]: compact ? '42px' : 'clamp(32px, calc((100dvh - 190px) / 20), 38px)', ['--ri' as string]: 'clamp(22px, calc(var(--rb) - 8px), 28px)' }} data-testid="left-toolbar">
      <ToolSearch />
      <Divider />
      {CATEGORIES.map((c, i) => (
        <Fragment key={c.id}>
          <CategoryButton cat={c} />
          {i === 0 && <Divider />}
        </Fragment>
      ))}
      <Divider />
      <RailButton label="Measure (or Shift-drag)" active={armed === 'measure'} onClick={() => mgr()?.startMeasure()} testId="action-measure">
        <Ruler size={28} strokeWidth={1.05} className="h-[var(--ri)] w-[var(--ri)]" aria-hidden />
      </RailButton>
      <RailButton label="Zoom in (drag a box)" active={armed === 'zoom'} onClick={() => mgr()?.startZoomBox()} testId="action-zoom">
        <ZoomIn size={28} strokeWidth={1.05} className="h-[var(--ri)] w-[var(--ri)]" aria-hidden />
      </RailButton>
      <RailButton label="Zoom out" onClick={() => {
        const { id } = activeChart(api.getState());
        api.getState().leaveRange(id);
        chartRegistry.get(id)?.timeScale().zoomAnchored(0.67, 'center');
      }} testId="action-zoom-out">
        <ZoomOut size={28} strokeWidth={1.05} className="h-[var(--ri)] w-[var(--ri)]" aria-hidden />
      </RailButton>
      <Divider />
      <ActionFlyout label={`Magnet: ${prefs.magnet}`} icon={<Magnet size={28} strokeWidth={1.05} className="h-[var(--ri)] w-[var(--ri)]" aria-hidden />} active={prefs.magnet !== 'off'} testId="action-magnet">
        <div className="nv-label">Magnet</div>
        {(['off', 'weak', 'strong'] as const).map((m) => (
          <FlyItem key={m} checked={prefs.magnet === m} onClick={() => s.setPrefs({ magnet: m })} testId={`magnet-${m}`}>
            {m === 'off' ? 'Off' : m === 'weak' ? 'Weak magnet (snaps when close)' : 'Strong magnet (always snaps to OHLC)'}
          </FlyItem>
        ))}
        <div className="px-3 pb-2 text-[13px] text-muted">Hold Alt to bypass the magnet while drawing.</div>
      </ActionFlyout>
      <RailButton label="Stay in drawing mode" active={prefs.stayInDrawingMode} onClick={() => {
          s.setPrefs({ stayInDrawingMode: !prefs.stayInDrawingMode });
          s.notify(prefs.stayInDrawingMode ? 'Tools now deselect after one drawing' : 'Stay in drawing mode: tools stay armed until you press Esc', 'info');
        }} testId="action-stay">
        <PencilLine size={28} strokeWidth={1.05} className="h-[var(--ri)] w-[var(--ri)]" aria-hidden />
      </RailButton>
      <ActionFlyout label="Lock" icon={prefs.lockDrawings ? <Lock size={28} strokeWidth={1.05} className="h-[var(--ri)] w-[var(--ri)]" aria-hidden /> : <LockOpen size={28} strokeWidth={1.05} className="h-[var(--ri)] w-[var(--ri)]" aria-hidden />} active={prefs.lockDrawings} testId="action-lock">
        <div className="nv-label">Lock</div>
        <FlyItem checked={prefs.lockDrawings} onClick={() => s.setPrefs({ lockDrawings: !prefs.lockDrawings })}>
          Lock all drawings
        </FlyItem>
        <div className="px-3 pb-2 text-[13px] text-muted">Locked drawings cannot be moved or edited; they can still be selected.</div>
      </ActionFlyout>
      <ActionFlyout label="Hide" icon={prefs.hideDrawings ? <EyeOff size={28} strokeWidth={1.05} className="h-[var(--ri)] w-[var(--ri)]" aria-hidden /> : <Eye size={28} strokeWidth={1.05} className="h-[var(--ri)] w-[var(--ri)]" aria-hidden />} active={prefs.hideDrawings} testId="action-hide">
        <div className="nv-label">Hide</div>
        <FlyItem checked={prefs.hideDrawings} onClick={() => s.setPrefs({ hideDrawings: !prefs.hideDrawings })} testId="hide-drawings">
          Hide drawings
        </FlyItem>
        <FlyItem checked={indicatorsHidden} disabled={nInd === 0} onClick={() => s.toggleIndicatorsOff(slot.id)} testId="hide-indicators">
          Hide indicators
        </FlyItem>
        <FlyItem
          checked={prefs.hideDrawings && (indicatorsHidden || nInd === 0)}
          onClick={() => {
            const all = prefs.hideDrawings && (indicatorsHidden || nInd === 0);
            s.setPrefs({ hideDrawings: !all });
            if (nInd > 0 && indicatorsHidden === all) s.toggleIndicatorsOff(slot.id);
          }}
          testId="hide-all"
        >
          Hide all
        </FlyItem>
      </ActionFlyout>
      <Divider />
      <ActionFlyout label="Remove" icon={<Trash2 size={28} strokeWidth={1.05} className="h-[var(--ri)] w-[var(--ri)]" aria-hidden />} testId="action-remove">
        <div className="nv-label">Remove</div>
        <FlyItem onClick={remove} testId="remove-drawings">
          Remove {drawings.length} drawing{drawings.length === 1 ? '' : 's'}
        </FlyItem>
        <FlyItem
          disabled={nInd === 0}
          onClick={async () => {
            if (await askConfirm(`Remove ${nInd} indicator${nInd === 1 ? '' : 's'}?`, `All indicators on this chart will be removed. Ctrl+Z undoes it.`, { okLabel: 'Remove', danger: true })) s.updateChart({ indicators: [] });
          }}
          testId="remove-indicators"
        >
          Remove {nInd} indicator{nInd === 1 ? '' : 's'}
        </FlyItem>
        <FlyItem onClick={() => void removeAll()} testId="remove-all">Remove drawings and indicators</FlyItem>
      </ActionFlyout>
      <Divider />
      <RailButton label="Favourites toolbar" active={prefs.favoritesBarVisible} onClick={() => s.setPrefs({ favoritesBarVisible: !prefs.favoritesBarVisible })} testId="action-favorites">
        <Star size={28} strokeWidth={1.05} className="h-[var(--ri)] w-[var(--ri)]" aria-hidden />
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
      {favs.length === 0 && <span className="px-2 text-[14px] text-muted">Star tools in the fly-outs to add them here.</span>}
    </div>
  );
}

