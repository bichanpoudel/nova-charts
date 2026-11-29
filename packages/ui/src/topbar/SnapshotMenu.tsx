import * as Menu from '@radix-ui/react-dropdown-menu';
import { chartRegistry, drawingRegistry } from '../chart/registry';
import { IconBell, IconCamera, IconCopy, IconDownload, IconExternal } from '../icons';
import { cn, MenuContent, MenuItem, MenuLabel, MenuSep, Tip } from '../primitives';
import { activeChart, useTerminal, useTerminalApi } from '../state/store';

/** Composite the whole grid at 2x for export. */
export function snapshotCanvas(chartIds: string[], includeDrawings = true): HTMLCanvasElement | null {
  // Temporarily hide drawings for the capture when asked.
  const restore: Array<() => void> = [];
  if (!includeDrawings) {
    for (const id of chartIds) {
      const m = drawingRegistry.get(id);
      if (!m) continue;
      const prev = m.hideAll;
      m.hideAll = true;
      restore.push(() => {
        m.hideAll = prev;
        chartRegistry.get(id)?.requestRedraw('drawings');
      });
    }
  }
  try {
    return capture(chartIds);
  } finally {
    restore.forEach((r) => r());
  }
}

function capture(chartIds: string[]): HTMLCanvasElement | null {
  const shots = chartIds.map((id) => {
    const chart = chartRegistry.get(id);
    return chart ? { shot: chart.takeScreenshot({ pixelRatio: Math.max(2, window.devicePixelRatio || 1) }), el: chart.root } : null;
  });
  const ok = shots.filter((s): s is NonNullable<typeof s> => s !== null);
  if (ok.length === 0) return null;
  if (ok.length === 1) return ok[0]!.shot;
  const rects = ok.map((s) => s.el.getBoundingClientRect());
  const minX = Math.min(...rects.map((r) => r.left));
  const minY = Math.min(...rects.map((r) => r.top));
  const maxX = Math.max(...rects.map((r) => r.right));
  const maxY = Math.max(...rects.map((r) => r.bottom));
  const k = ok[0]!.shot.width / rects[0]!.width;
  const out = document.createElement('canvas');
  out.width = Math.round((maxX - minX) * k);
  out.height = Math.round((maxY - minY) * k);
  const ctx = out.getContext('2d')!;
  ok.forEach((s, i) => {
    const r = rects[i]!;
    ctx.drawImage(s.shot, Math.round((r.left - minX) * k), Math.round((r.top - minY) * k));
  });
  return out;
}

export function SnapshotMenu(): JSX.Element {
  const api = useTerminalApi();
  const layout = useTerminal((s) => s.layout);
  const chart = useTerminal(activeChart);
  const includeDrawings = useTerminal((s) => s.prefs.snapshotIncludeDrawings);
  const s = api.getState();
  const ids = layout.charts.map((c) => c.id);
  const fileName = `${chart.symbol.replace(':', '_')}_${chart.interval}_${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.png`;

  const withCanvas = (fn: (c: HTMLCanvasElement) => void): void => {
    const c = snapshotCanvas(ids, includeDrawings);
    if (!c) s.notify('Nothing to capture yet', 'error');
    else fn(c);
  };

  return (
    <Menu.Root>
      <Tip label="Snapshot" shortcut="Alt+S">
        <Menu.Trigger asChild>
          <button type="button" className="inline-flex h-10 w-10 items-center justify-center rounded-sm hover:bg-hover" aria-label="Snapshot" data-testid="snapshot-menu">
            <IconCamera />
          </button>
        </Menu.Trigger>
      </Tip>
      <MenuContent align="end" className="w-64">
        <MenuItem
          icon={<IconDownload size={20} />}
          onSelect={() =>
            withCanvas((c) => {
              const a = document.createElement('a');
              a.download = fileName;
              a.href = c.toDataURL('image/png');
              a.click();
              s.notify('Image downloaded', 'success');
            })
          }
        >
          Download image
        </MenuItem>
        <MenuItem
          icon={<IconCopy size={20} />}
          onSelect={() =>
            withCanvas((c) =>
              c.toBlob((blob) => {
                if (!blob || !navigator.clipboard || typeof ClipboardItem === 'undefined') {
                  s.notify('Copying images is not supported in this browser', 'error');
                  return;
                }
                navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]).then(
                  () => s.notify('Image copied to clipboard', 'success'),
                  () => s.notify('Clipboard permission denied', 'error'),
                );
              }),
            )
          }
        >
          Copy image
        </MenuItem>
        <MenuItem
          icon={<IconCopy size={20} />}
          onSelect={() => {
            const st = api.getState();
            const ranges = ids.map((id) => chartRegistry.get(id)?.timeScale().getVisibleTimeRange() ?? null);
            const snap = { kind: 'snapshot', createdAt: new Date().toISOString(), layout: JSON.parse(st.exportLayout()) as unknown, visibleRanges: ranges };
            void navigator.clipboard?.writeText(JSON.stringify(snap, null, 2)).then(
              () => s.notify('Snapshot JSON copied', 'success'),
              () => s.notify('Clipboard permission denied', 'error'),
            );
          }}
        >
          Copy snapshot JSON
        </MenuItem>
        <MenuItem
          icon={<IconExternal size={20} />}
          onSelect={() =>
            withCanvas((c) =>
              c.toBlob((b) => {
                if (b) window.open(URL.createObjectURL(b), '_blank', 'noopener');
              }),
            )
          }
        >
          Open image in new tab
        </MenuItem>
        <MenuSep />
        <MenuLabel>Options</MenuLabel>
        <Menu.CheckboxItem className="nv-item" checked={includeDrawings} onCheckedChange={(v) => s.setPrefs({ snapshotIncludeDrawings: v === true })}>
          <span className="w-7 text-center text-accent">{includeDrawings ? '✓' : ''}</span>
          Include drawings
        </Menu.CheckboxItem>
      </MenuContent>
    </Menu.Root>
  );
}

export function NotificationsMenu(): JSX.Element {
  const api = useTerminalApi();
  const notices = useTerminal((s) => s.notices);
  const unread = notices.filter((n) => !n.read).length;
  return (
    <Menu.Root onOpenChange={(o) => !o && api.getState().markNoticesRead()}>
      <Tip label={unread ? `Notifications (${unread} new)` : 'Notifications'}>
        <Menu.Trigger asChild>
          <button type="button" className="relative inline-flex h-10 w-10 items-center justify-center rounded-sm hover:bg-hover" aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}>
            <IconBell />
            {unread > 0 && <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-accent" aria-hidden="true" />}
          </button>
        </Menu.Trigger>
      </Tip>
      <MenuContent align="end" className="w-80">
        <MenuLabel>Notifications</MenuLabel>
        {notices.length === 0 && <div className="px-3 py-6 text-center text-muted">You’re all caught up.</div>}
        {notices.slice(0, 20).map((n) => (
          <div key={n.id} className="flex gap-2 rounded-sm px-2 py-1.5">
            <span className={cn('mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full', n.kind === 'error' ? 'bg-down' : n.kind === 'success' ? 'bg-up' : 'bg-accent', n.read && 'opacity-30')} />
            <span className="flex-1">{n.text}</span>
            <span className="text-[13px] text-muted">{new Date(n.time).toLocaleTimeString()}</span>
          </div>
        ))}
      </MenuContent>
    </Menu.Root>
  );
}
