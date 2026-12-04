import { INTERVAL_GROUPS, intervalLongName, intervalShortLabel, parseTypedInterval, sortIntervals } from './intervals';
import * as Menu from '@radix-ui/react-dropdown-menu';
import * as Popover from '@radix-ui/react-popover';
import { useState } from 'react';
import { IconChevronDown, IconPlus, IconStar } from '../icons';
import { MenuContent, MenuSep, Modal, Tip } from '../primitives';
import { cn } from '../utils';
import { activeChart, useTerminal, useTerminalApi } from '../state/store';

export function IntervalMenu({ compact }: { compact?: boolean }): JSX.Element {
  const api = useTerminalApi();
  const chart = useTerminal(activeChart);
  const favs = useTerminal((s) => s.prefs.favIntervals);
  const custom = useTerminal((s) => s.prefs.customIntervals);
  const [customOpen, setCustomOpen] = useState(false);
  const [customText, setCustomText] = useState('');
  // Collapsed groups (Ticks and Seconds start folded: rarely used).
  const [folded, setFolded] = useState<Record<string, boolean>>({ Ticks: true, Seconds: true });
  const s = api.getState();
  const set = (iv: string): void => s.updateChart({ interval: iv });
  const toggleFav = (iv: string): void => {
    s.setPrefs({ favIntervals: favs.includes(iv) ? favs.filter((x) => x !== iv) : sortIntervals([...favs, iv]) });
  };
  const groups = custom.length ? [...INTERVAL_GROUPS, { label: 'Custom', items: custom }] : INTERVAL_GROUPS;
  const customValid = parseTypedInterval(customText);

  return (
    <div className="flex items-center">
      {!compact && favs.length > 0 && (
        <div className="flex items-center" role="group" aria-label="Favourite intervals">
          {favs.map((iv) => (
            <Tip key={iv} label={intervalLongName(iv)}>
              <button
                type="button"
                onClick={() => set(iv)}
                aria-pressed={chart.interval === iv}
                className={cn('h-9 min-w-9 rounded-sm px-1.5 text-[15px] hover:bg-hover', chart.interval === iv ? 'font-semibold text-fg' : 'text-fg/75')}
              >
                {intervalShortLabel(iv)}
              </button>
            </Tip>
          ))}
        </div>
      )}
      <Menu.Root>
        <Tip label="Interval" shortcut="Type a number">
          <Menu.Trigger asChild>
            <button
              type="button"
              className="inline-flex h-9 min-w-9 items-center justify-center gap-0.5 rounded-sm px-2 text-[15px] font-semibold hover:bg-hover data-[state=open]:bg-hover"
              aria-label={`Interval: ${intervalLongName(chart.interval)}`}
              data-testid="interval-menu"
            >
              {(compact || !favs.includes(chart.interval)) && <span>{intervalShortLabel(chart.interval)}</span>}
              {!compact && favs.includes(chart.interval) && <IconChevronDown size={16} />}
            </button>
          </Menu.Trigger>
        </Tip>
        <MenuContent className="w-60 py-1">
          {groups.map((g, gi) => {
            const isFolded = !!folded[g.label] && !g.items.includes(chart.interval);
            return (
              <div key={g.label} role="group" aria-label={g.label}>
                {gi > 0 && <MenuSep />}
                <button
                  type="button"
                  className="flex h-8 w-full items-center justify-between rounded-sm px-2 text-[12px] font-semibold uppercase tracking-wide text-muted hover:text-fg"
                  aria-expanded={!isFolded}
                  onClick={(e) => {
                    e.preventDefault();
                    setFolded({ ...folded, [g.label]: !isFolded });
                  }}
                  onPointerDown={(e) => e.stopPropagation()}
                  data-testid={`interval-group-${g.label}`}
                >
                  {g.label}
                  <IconChevronDown size={16} className={cn('transition-transform', !isFolded && 'rotate-180')} />
                </button>
                {!isFolded &&
                  g.items.map((iv) => {
                    const cur = chart.interval === iv;
                    return (
                      <Menu.Item
                        key={iv}
                        className={cn('nv-item group', cur && 'bg-fg font-medium text-bg data-[highlighted]:bg-fg hover:bg-fg')}
                        onSelect={() => set(iv)}
                        data-testid={`interval-${iv}`}
                        aria-current={cur || undefined}
                      >
                        <span className="flex-1">{intervalLongName(iv)}</span>
                        <button
                          type="button"
                          aria-label={favs.includes(iv) ? `Remove ${iv} from favourites` : `Add ${iv} to favourites`}
                          aria-pressed={favs.includes(iv)}
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            toggleFav(iv);
                          }}
                          onPointerDown={(e) => e.stopPropagation()}
                          onPointerUp={(e) => e.stopPropagation()}
                          className={cn('rounded-sm p-0.5', favs.includes(iv) ? 'text-warn' : cn('opacity-0 group-hover:opacity-100 group-data-[highlighted]:opacity-100', cur ? 'text-bg' : 'text-muted'))}
                        >
                          <IconStar size={17} fill={favs.includes(iv) ? 'currentColor' : 'none'} />
                        </button>
                      </Menu.Item>
                    );
                  })}
              </div>
            );
          })}
          <MenuSep />
          <Menu.Item className="nv-item" onSelect={() => setCustomOpen(true)}>
            <IconPlus size={18} />
            Add custom interval…
          </Menu.Item>
        </MenuContent>
      </Menu.Root>
      <Modal open={customOpen} onOpenChange={setCustomOpen} title="Add custom interval">
        <form
          className="flex flex-col gap-3 p-5"
          onSubmit={(e) => {
            e.preventDefault();
            if (!customValid) return;
            if (!custom.includes(customValid)) s.setPrefs({ customIntervals: sortIntervals([...custom, customValid]) });
            set(customValid);
            setCustomOpen(false);
            setCustomText('');
          }}
        >
          <label className="flex flex-col gap-1.5">
            <span className="text-[14px] text-muted">Interval (e.g. 7m, 90s, 8h, 2D, 250T)</span>
            <input className="nv-input h-10" autoFocus value={customText} onChange={(e) => setCustomText(e.target.value)} aria-invalid={!!customText && !customValid} />
          </label>
          <div className="text-[14px] text-muted">{customValid ? `Adds “${intervalLongName(customValid)}”` : 'Enter a number followed by T, s, m, h, D, W or M'}</div>
          <div className="flex justify-end gap-2">
            <button type="button" className="h-10 rounded-md border border-line px-4 hover:bg-hover" onClick={() => setCustomOpen(false)}>
              Cancel
            </button>
            <button type="submit" disabled={!customValid} className="h-10 rounded-md bg-fg px-5 font-medium text-bg disabled:opacity-40">
              Add
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

/** Small box that appears when the user types a number on the chart. Its text lives in the store. */
export function IntervalTypeBox(): JSX.Element | null {
  const api = useTerminalApi();
  const text = useTerminal((s) => s.intervalBox);
  if (text === null) return null;
  const parsed = parseTypedInterval(text);
  const close = (): void => api.getState().setUi({ intervalBox: null });
  return (
    <Popover.Root open onOpenChange={(o) => !o && close()}>
      <Popover.Anchor className="fixed left-1/2 top-1/3" />
      <Popover.Portal>
        <Popover.Content className="nv-menu w-56 p-3" onOpenAutoFocus={(e) => e.preventDefault()}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (parsed) api.getState().updateChart({ interval: parsed });
              close();
            }}
          >
            <label className="flex flex-col gap-1.5">
              <span className="text-[14px] text-muted">Change interval</span>
              <input
                autoFocus
                onFocus={(e) => {
                  const n = e.currentTarget.value.length;
                  e.currentTarget.setSelectionRange(n, n);
                }}
                className="nv-input text-[17px]"
                value={text}
                onChange={(e) => api.getState().setUi({ intervalBox: e.target.value })}
                aria-label="Interval"
                data-testid="interval-box"
              />
            </label>
            <div className="mt-2 text-[14px] text-muted">{parsed ? `${intervalLongName(parsed)} · Enter` : 'Not a valid interval'}</div>
          </form>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
