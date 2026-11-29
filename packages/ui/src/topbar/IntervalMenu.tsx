import * as Menu from '@radix-ui/react-dropdown-menu';
import * as Popover from '@radix-ui/react-popover';
import { parseInterval } from '@nova-charts/core';
import { useState } from 'react';
import { IconChevronDown, IconPlus, IconStar } from '../icons';
import { cn, MenuContent, MenuLabel, MenuSep, Modal, Tip } from '../primitives';
import { activeChart, useTerminal, useTerminalApi } from '../state/store';

export const INTERVAL_GROUPS: ReadonlyArray<{ label: string; items: string[] }> = [
  { label: 'Ticks', items: ['1T', '10T', '100T', '1000T'] },
  { label: 'Seconds', items: ['1s', '5s', '10s', '15s', '30s', '45s'] },
  { label: 'Minutes', items: ['1m', '2m', '3m', '5m', '10m', '15m', '30m', '45m'] },
  { label: 'Hours', items: ['1h', '2h', '3h', '4h', '6h', '12h'] },
  { label: 'Days', items: ['1D'] },
  { label: 'Weeks', items: ['1W'] },
  { label: 'Months', items: ['1M', '3M', '6M', '12M'] },
];

const UNIT_NAME: Record<string, [string, string]> = {
  T: ['tick', 'ticks'],
  s: ['second', 'seconds'],
  m: ['minute', 'minutes'],
  h: ['hour', 'hours'],
  D: ['day', 'days'],
  W: ['week', 'weeks'],
  M: ['month', 'months'],
};

export function intervalLongName(iv: string): string {
  try {
    const p = parseInterval(iv);
    const [one, many] = UNIT_NAME[p.unit] ?? ['', ''];
    return `${p.count} ${p.count === 1 ? one : many}`;
  } catch {
    return iv;
  }
}

/** Turn what the user typed ("15", "4h", "1d", "100t") into an interval string. */
export function parseTypedInterval(text: string): string | null {
  const t = text.trim();
  const m = /^(\d+)\s*([tTsSmhHdDwWM]?)$/.exec(t);
  if (!m) return null;
  const n = parseInt(m[1]!, 10);
  if (!n) return null;
  const u = m[2] ?? '';
  const unit = u === '' ? 'm' : u === 't' || u === 'T' ? 'T' : u === 'S' || u === 's' ? 's' : u === 'H' || u === 'h' ? 'h' : u === 'd' || u === 'D' ? 'D' : u === 'w' || u === 'W' ? 'W' : u === 'M' ? 'M' : 'm';
  return `${n}${unit}`;
}

function sortIntervals(list: string[]): string[] {
  return [...list].sort((a, b) => parseInterval(a).ms - parseInterval(b).ms);
}

export function IntervalMenu({ compact }: { compact?: boolean }): JSX.Element {
  const api = useTerminalApi();
  const chart = useTerminal(activeChart);
  const favs = useTerminal((s) => s.prefs.favIntervals);
  const custom = useTerminal((s) => s.prefs.customIntervals);
  const [customOpen, setCustomOpen] = useState(false);
  const [customText, setCustomText] = useState('');
  const s = api.getState();
  const set = (iv: string): void => s.updateChart({ interval: iv });
  const toggleFav = (iv: string): void => {
    s.setPrefs({ favIntervals: favs.includes(iv) ? favs.filter((x) => x !== iv) : sortIntervals([...favs, iv]) });
  };
  const groups = custom.length ? [...INTERVAL_GROUPS, { label: 'Custom', items: custom }] : INTERVAL_GROUPS;
  const customValid = parseTypedInterval(customText);

  return (
    <div className="flex items-center">
      {!compact && (
        <div className="flex items-center" role="group" aria-label="Favourite intervals">
          {favs.map((iv) => (
            <Tip key={iv} label={intervalLongName(iv)}>
              <button
                type="button"
                onClick={() => set(iv)}
                aria-pressed={chart.interval === iv}
                className={cn('h-10 rounded-sm px-1.5 text-[15px] hover:bg-hover', chart.interval === iv ? 'text-accent' : 'text-fg')}
              >
                {iv}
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
              className="inline-flex h-10 items-center gap-0.5 rounded-sm px-1.5 text-[15px] hover:bg-hover"
              aria-label={`Interval: ${intervalLongName(chart.interval)}`}
              data-testid="interval-menu"
            >
              {(compact || !favs.includes(chart.interval)) && <span className="text-accent">{chart.interval}</span>}
              <IconChevronDown size={18} />
            </button>
          </Menu.Trigger>
        </Tip>
        <MenuContent className="w-60">
          {groups.map((g, gi) => (
            <div key={g.label}>
              {gi > 0 && <MenuSep />}
              <MenuLabel>{g.label}</MenuLabel>
              {g.items.map((iv) => (
                <Menu.Item key={iv} className="nv-item group" onSelect={() => set(iv)} data-testid={`interval-${iv}`}>
                  <span className={cn('flex-1', chart.interval === iv && 'text-accent')}>{intervalLongName(iv)}</span>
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
                    className={cn('rounded-sm p-0.5 hover:bg-raised', favs.includes(iv) ? 'text-warn' : 'text-muted opacity-0 group-hover:opacity-100 group-data-[highlighted]:opacity-100')}
                  >
                    <IconStar size={18} fill={favs.includes(iv) ? 'currentColor' : 'none'} />
                  </button>
                </Menu.Item>
              ))}
            </div>
          ))}
          <MenuSep />
          <Menu.Item className="nv-item" onSelect={() => setCustomOpen(true)}>
            <IconPlus size={18} />
            Add custom interval…
          </Menu.Item>
        </MenuContent>
      </Menu.Root>
      <Modal open={customOpen} onOpenChange={setCustomOpen} title="Add custom interval">
        <form
          className="flex flex-col gap-3 p-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!customValid) return;
            if (!custom.includes(customValid)) s.setPrefs({ customIntervals: sortIntervals([...custom, customValid]) });
            set(customValid);
            setCustomOpen(false);
            setCustomText('');
          }}
        >
          <label className="flex flex-col gap-1">
            <span className="text-muted">Interval (e.g. 7m, 90s, 8h, 2D, 250T)</span>
            <input className="nv-input" autoFocus value={customText} onChange={(e) => setCustomText(e.target.value)} aria-invalid={!!customText && !customValid} />
          </label>
          <div className="text-[14px] text-muted">{customValid ? `Adds “${intervalLongName(customValid)}”` : 'Enter a number followed by T, s, m, h, D, W or M'}</div>
          <button type="submit" disabled={!customValid} className="h-10 self-end rounded-sm bg-accent px-4 text-accent-fg disabled:opacity-40">
            Add
          </button>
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
