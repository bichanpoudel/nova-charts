import { useState, type ReactNode } from 'react';
import { Modal } from './primitives';
import { cn } from './utils';

import { DEFAULT_PREFS, useTerminal, useTerminalApi } from './state/store';
import type { ChartAppearance } from './state/types';
import { COLOR_THEMES, accentFor } from './color-themes';

type Tab = 'theme' | 'symbol' | 'canvas' | 'status' | 'trading';
const TABS: Array<[Tab, string]> = [
  ['theme', 'Theme'],
  ['symbol', 'Candles'],
  ['canvas', 'Canvas'],
  ['status', 'Status line and scales'],
  ['trading', 'Interaction'],
];

function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }): JSX.Element {
  return (
    <div className="flex items-center justify-between gap-6 border-b border-line/60 py-3 last:border-0">
      <div className="min-w-0">
        <div className="text-[15px]">{label}</div>
        {hint && <div className="mt-0.5 text-[13px] text-muted">{hint}</div>}
      </div>
      <div className="flex shrink-0 items-center gap-2">{children}</div>
    </div>
  );
}

function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }): JSX.Element {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
      className={cn('relative h-7 w-11 rounded-full transition-colors', on ? 'bg-accent' : 'bg-hover border border-line')}
    >
      <span className={cn('absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-[left]', on ? 'left-[22px]' : 'left-0.5')} />
    </button>
  );
}

function ColorField({ value, fallback, onChange, label }: { value: string | null; fallback: string; onChange: (v: string | null) => void; label: string }): JSX.Element {
  return (
    <>
      <input type="color" className="h-10 w-12 cursor-pointer rounded-md border border-line bg-transparent p-1" value={value ?? fallback} onChange={(e) => onChange(e.target.value)} aria-label={label} />
      {value && (
        <button type="button" className="h-10 rounded-md px-2 text-[14px] text-muted hover:bg-hover" onClick={() => onChange(null)}>
          Default
        </button>
      )}
    </>
  );
}

function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: Array<[T, string]>; onChange: (v: T) => void; label: string }): JSX.Element {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-md border border-line p-0.5">
      {options.map(([v, l]) => (
        <button key={v} type="button" role="radio" aria-checked={value === v} onClick={() => onChange(v)} className={cn('h-9 rounded px-3 text-[14px]', value === v ? 'bg-accent text-accent-fg' : 'hover:bg-hover')}>
          {l}
        </button>
      ))}
    </div>
  );
}

/** Chart settings: appearance applied live to every chart, saved with the user's preferences. */
export function ChartSettingsDialog(): JSX.Element {
  const api = useTerminalApi();
  const open = useTerminal((s) => s.settingsOpen);
  const look = useTerminal((s) => s.prefs.chart);
  const theme = useTerminal((s) => s.prefs.theme);
  const colorTheme = useTerminal((s) => s.prefs.colorTheme);
  const [tab, setTab] = useState<Tab>('theme');
  const set = (patch: Partial<ChartAppearance>): void => api.getState().setPrefs({ chart: { ...look, ...patch } });
  const dark = theme === 'dark';
  return (
    <Modal open={open} onOpenChange={(o) => api.getState().setUi({ settingsOpen: o })} title="Chart settings" wide>
      <div className="flex h-[min(520px,calc(100vh-160px))] flex-col sm:flex-row" data-testid="chart-settings">
        <nav className="flex shrink-0 overflow-x-auto border-b border-line p-2 sm:block sm:w-56 sm:border-b-0 sm:border-r" aria-label="Settings sections">
          {TABS.map(([id, label]) => (
            <button key={id} type="button" onClick={() => setTab(id)} className={cn('block shrink-0 whitespace-nowrap rounded-md px-3 py-2 text-left text-[15px] sm:mb-0.5 sm:w-full sm:py-2.5', tab === id ? 'bg-accent/15 text-accent' : 'hover:bg-hover')} data-testid={`settings-tab-${id}`}>
              {label}
            </button>
          ))}
        </nav>
        <div className="min-w-0 flex-1 overflow-y-auto px-4 py-2 sm:px-6">
          {tab === 'theme' && (
            <>
              <Row label="Mode" hint="Light or dark interface and chart">
                <Segmented
                  label="Mode"
                  value={theme}
                  options={[
                    ['light', 'Light'],
                    ['dark', 'Dark'],
                  ]}
                  onChange={(v) => api.getState().setPrefs({ theme: v })}
                />
              </Row>
              <div className="py-3">
                <div className="font-medium">Colour theme</div>
                <div className="mb-3 text-[13px] text-muted">Sets the accent used for buttons, selection and the line and area series.</div>
                <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label="Colour theme">
                  {COLOR_THEMES.map((t) => {
                    const on = (colorTheme ?? 'violet') === t.id;
                    const sw = accentFor(theme, t.id) ?? (dark ? '#8B7CFF' : '#6A55F0');
                    return (
                      <button key={t.id} type="button" role="radio" aria-checked={on} onClick={() => api.getState().setPrefs({ colorTheme: t.id })} className={cn('flex flex-col items-center gap-2 rounded-lg border px-2 py-3 text-[13px]', on ? 'border-accent bg-accent/10' : 'border-line hover:bg-hover')} data-testid={`color-theme-${t.id}`}>
                        <span className="h-8 w-8 rounded-full border border-black/20" style={{ background: sw }} />
                        {t.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}
          {tab === 'symbol' && (
            <>
              <Row label="Up candles" hint="Bodies, wicks and up volume">
                <ColorField label="Up colour" value={look.upColor} fallback="#22ab94" onChange={(v) => set({ upColor: v })} />
              </Row>
              <Row label="Down candles" hint="Bodies, wicks and down volume">
                <ColorField label="Down colour" value={look.downColor} fallback="#f23645" onChange={(v) => set({ downColor: v })} />
              </Row>
              <Row label="Volume" hint="Volume columns at the bottom of the price pane">
                <Toggle label="Show volume" on={look.showVolume} onChange={(v) => set({ showVolume: v })} />
              </Row>
              <Row label="News and events" hint="Earnings, dividends and headlines along the bottom of the chart">
                <Toggle label="Show news and events" on={look.showEvents} onChange={(v) => set({ showEvents: v })} />
              </Row>
            </>
          )}
          {tab === 'canvas' && (
            <>
              <Row label="Background">
                <ColorField label="Background colour" value={look.background} fallback={dark ? '#0f1117' : '#ffffff'} onChange={(v) => set({ background: v })} />
              </Row>
              <Row label="Vertical grid lines">
                <Toggle label="Vertical grid lines" on={look.gridVertical} onChange={(v) => set({ gridVertical: v })} />
              </Row>
              <Row label="Horizontal grid lines">
                <Toggle label="Horizontal grid lines" on={look.gridHorizontal} onChange={(v) => set({ gridHorizontal: v })} />
              </Row>
              <Row label="Text size" hint="Price and time axis labels">
                <Segmented
                  label="Text size"
                  value={String(look.fontSize) as '12' | '13' | '14' | '15'}
                  options={[
                    ['12', 'Small'],
                    ['13', 'Normal'],
                    ['14', 'Large'],
                    ['15', 'Huge'],
                  ]}
                  onChange={(v) => set({ fontSize: Number(v) })}
                />
              </Row>
            </>
          )}
          {tab === 'status' && (
            <>
              <Row label="Last price line" hint="Dotted line and label at the latest price">
                <Toggle label="Last price line" on={look.showPriceLine} onChange={(v) => set({ showPriceLine: v })} />
              </Row>
              <Row label="Bar close countdown" hint="Time left in the current bar, under the price label">
                <Toggle label="Countdown" on={look.showCountdown} onChange={(v) => set({ showCountdown: v })} />
              </Row>
            </>
          )}
          {tab === 'trading' && (
            <>
              <Row label="Crosshair" hint="Free follows your pointer anywhere; Magnet snaps to open, high, low or close">
                <Segmented
                  label="Crosshair mode"
                  value={look.crosshair}
                  options={[
                    ['free', 'Free'],
                    ['magnet', 'Magnet'],
                  ]}
                  onChange={(v) => set({ crosshair: v })}
                />
              </Row>
              <Row label="Double-click on the chart" hint="Hides all indicators; double-click again to show them">
                <span className="text-[14px] text-muted">Always on</span>
              </Row>
            </>
          )}
        </div>
      </div>
      <div className="flex items-center justify-between border-t border-line px-5 py-3">
        <button type="button" className="h-10 rounded-md px-3 text-muted hover:bg-hover" onClick={() => api.getState().setPrefs({ chart: DEFAULT_PREFS.chart })} data-testid="settings-reset">
          Reset to defaults
        </button>
        <button type="button" className="h-10 rounded-md bg-accent px-6 font-medium text-accent-fg hover:bg-accent-hover" onClick={() => api.getState().setUi({ settingsOpen: false })}>
          Done
        </button>
      </div>
    </Modal>
  );
}
