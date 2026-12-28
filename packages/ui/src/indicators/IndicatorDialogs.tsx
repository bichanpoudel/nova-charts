import { allIndicators, CATEGORY_LABEL, getIndicator, indicatorTitle, resolveInputs, type IndicatorCategory, type IndicatorInstance, type Inputs } from '@nova-charts/indicators';
import * as Popover from '@radix-ui/react-popover';
import * as Tabs from '@radix-ui/react-tabs';
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode, type JSX } from 'react';
import { SWATCHES } from '../drawings/swatches';

import { IconPlus, IconSearch, IconStar } from '../icons';
import { Highlight, KeyHints, Modal } from '../primitives';
import { searchIndicators } from './indicator-search';
import { cn } from '../utils';

import { activeChart, useTerminal, useTerminalApi } from '../state/store';

type Cat = IndicatorCategory | 'all' | 'favorites';
const ORDER: IndicatorCategory[] = ['moving-averages', 'trend', 'bands', 'oscillators', 'momentum', 'volatility', 'volume', 'statistics', 'other', 'scripts'];
const NO_INDICATORS: IndicatorInstance[] = [];
const HINTS = [
  { keys: ['↑', '↓'], label: 'move' },
  { keys: ['Enter'], label: 'add to chart' },
  { keys: ['Esc'], label: 'close' },
];
const catLabel = (c: Cat): string => (c === 'all' ? 'All' : c === 'favorites' ? 'Favourites' : CATEGORY_LABEL[c]);

/** Indicators browser: search, categories, click to add to the active chart. */
export function IndicatorsDialog(): JSX.Element {
  const api = useTerminalApi();
  const open = useTerminal((s) => s.indicatorsOpen);
  const onChart = useTerminal((s) => activeChart(s).indicators) ?? NO_INDICATORS;
  const [q, setQ] = useState('');
  const [cat, setCat] = useState<Cat>('all');
  const [sel, setSel] = useState(0);
  const listRef = useRef<HTMLUListElement | null>(null);
  useEffect(() => {
    listRef.current?.children[sel]?.scrollIntoView({ block: 'nearest' });
  }, [sel]);
  useEffect(() => {
    if (open) {
      setQ('');
      setSel(0);
    }
  }, [open]);
  const all = useMemo(() => allIndicators().sort((a, b) => a.name.localeCompare(b.name)), [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const favs = useTerminal((s) => s.prefs.favoriteIndicators);
  const cats = useMemo(() => ORDER.filter((c) => all.some((d) => d.category === c)), [all]);
  const toggleFav = (id: string): void => {
    const st = api.getState();
    const cur = st.prefs.favoriteIndicators;
    st.setPrefs({ favoriteIndicators: cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id] });
  };
  const matches = useMemo(() => searchIndicators(all, q), [all, q]);
  const favSet = useMemo(() => new Set(favs), [favs]);
  const inCat = (d: (typeof all)[number], c: Cat): boolean => c === 'all' || (c === 'favorites' ? favSet.has(d.id) : d.category === c);
  const list = matches.filter((d) => inCat(d, cat));
  const counts = new Map<string, number>();
  for (const i of onChart) counts.set(i.type, (counts.get(i.type) ?? 0) + 1);
  const add = (type: string): void => {
    const s = api.getState();
    s.addIndicator(type);
    s.notify(`Added ${getIndicator(type)?.name ?? type}`, 'success');
  };
  const pickCat = (c: Cat): void => {
    setCat(c);
    setSel(0);
    listRef.current?.scrollTo({ top: 0 });
  };
  return (
    <Modal open={open} onOpenChange={(o) => api.getState().setUi({ indicatorsOpen: o })} title="Indicators" wide className="h-[min(640px,76vh)]">
      <div className="flex min-h-0 flex-1 flex-col" data-testid="indicators-dialog">
        <div className="relative flex shrink-0 items-center border-b border-line pr-3">
          <IconSearch size={20} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted" />
          <input
            autoFocus
            className="nv-search min-w-0 flex-1"
            placeholder={`Search ${all.length} indicators, by name or RSI, MACD…`}
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setSel(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setSel((v) => Math.max(0, Math.min(list.length - 1, v + 1)));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setSel((v) => Math.max(0, v - 1));
              } else if (e.key === 'Enter' && list[sel]) {
                e.preventDefault();
                add(list[sel].id);
              }
            }}
            aria-label="Search indicators"
            data-testid="indicator-search"
          />
          <button type="button" className="nv-btn h-9 shrink-0 px-3 text-[14px]" onClick={() => api.getState().setUi({ indicatorsOpen: false, editorOpen: true, editorScriptId: null })} data-testid="indicator-new-script">
            <IconPlus size={16} className="text-muted" /> New script
          </button>
        </div>
        <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
          <nav className="flex shrink-0 gap-0.5 overflow-auto border-b border-line p-2 sm:block sm:w-52 sm:border-b-0 sm:border-r" aria-label="Indicator categories">
            {(['all', 'favorites', ...cats] as Cat[]).map((c) => {
              // While searching, the numbers show where the matches are.
              const n = matches.reduce((k, d) => k + (inCat(d, c) ? 1 : 0), 0);
              return (
                <button
                  key={c}
                  type="button"
                  aria-pressed={cat === c}
                  aria-label={`${catLabel(c)} (${n})`}
                  className={cn('flex h-9 shrink-0 items-center gap-2 whitespace-nowrap rounded-md px-3 text-left sm:w-full', cat === c ? 'bg-accent/15 font-medium text-accent' : n === 0 ? 'text-muted hover:bg-hover' : 'text-fg hover:bg-hover')}
                  onClick={() => pickCat(c)}
                >
                  <span className="flex-1">{catLabel(c)}</span>
                  <span className={cn('text-[13px]', cat !== c && 'text-muted')}>{n}</span>
                </button>
              );
            })}
          </nav>
          <ul ref={listRef} className="min-h-0 flex-1 overflow-y-auto p-2" aria-label="Indicators">
            {list.map((d, i) => {
              const fav = favSet.has(d.id);
              const n = counts.get(d.id) ?? 0;
              return (
                <li key={d.id} className="nv-row nv-lazy-row p-0" data-selected={i === sel} onMouseMove={() => i === sel || setSel(i)}>
                  <button
                    type="button"
                    className="flex min-h-10 min-w-0 flex-1 items-center gap-3 self-stretch rounded-md pl-3 text-left outline-offset-[-2px]"
                    onClick={() => add(d.id)}
                    title={d.description}
                    data-testid="indicator-item"
                    data-id={d.id}
                  >
                    <span className="w-[76px] shrink-0 truncate text-[13px] font-semibold text-fg sm:w-24">
                      <Highlight text={d.short} query={q} />
                    </span>
                    <span className="min-w-0 flex-1 truncate text-fg/85">
                      <Highlight text={d.name} query={q} />
                    </span>
                    {n > 0 && (
                      <span className="shrink-0 rounded-sm bg-accent/15 px-1.5 text-[13px] leading-5 text-accent" data-testid="indicator-on-chart">
                        {n > 1 ? `Added ×${n}` : 'Added'}
                      </span>
                    )}
                    <span className={cn('shrink-0 text-[13px] text-muted sm:block sm:w-[84px]', n > 0 && 'hidden')} title={d.overlay ? 'Drawn over the candles' : 'Opens in its own pane under the chart'}>
                      {d.overlay ? 'Over price' : 'Own pane'}
                    </span>
                  </button>
                  <button
                    type="button"
                    className={cn('mr-1 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md outline-offset-[-2px]', fav ? 'text-warn' : 'text-muted/70 hover:text-fg')}
                    onClick={() => toggleFav(d.id)}
                    aria-label={fav ? `Remove ${d.name} from favourites` : `Add ${d.name} to favourites`}
                    aria-pressed={fav}
                    data-testid="indicator-fav"
                  >
                    <IconStar size={17} fill={fav ? 'currentColor' : 'none'} />
                  </button>
                </li>
              );
            })}
            {list.length === 0 && (
              <li className="flex flex-col items-center gap-3 px-6 py-12 text-center text-muted" data-testid="indicator-empty">
                {matches.length > 0 && q.trim() ? (
                  <>
                    No match for “{q.trim()}” in {catLabel(cat)}.
                    <button type="button" className="nv-btn" onClick={() => pickCat('all')}>
                      Show {matches.length} in all indicators
                    </button>
                  </>
                ) : cat === 'favorites' && !q.trim() ? (
                  'Select the star next to an indicator to keep it here.'
                ) : (
                  <>No indicator matches “{q.trim()}”. Try its short name, such as RSI, or write your own with New script.</>
                )}
              </li>
            )}
          </ul>
        </div>
      </div>
      <KeyHints hints={HINTS}>
        <span data-testid="indicators-on-chart">{onChart.length === 0 ? 'None on this chart yet' : `${onChart.length} on this chart`}</span>
      </KeyHints>
    </Modal>
  );
}

const hex = (c: string): string => (/^#[0-9a-f]{6}$/i.test(c) ? c : '#2962ff');
const WIDTHS = [1, 1.5, 2, 3, 4];

/** Colour swatch that opens a palette with line widths, like a trading terminal's style row. */
function PlotStylePicker({ label, color, width, onColor, onWidth }: { label: string; color: string; width: number; onColor: (c: string) => void; onWidth: (w: number) => void }): JSX.Element {
  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <button type="button" aria-label={`${label} colour and width`} className="inline-flex h-9 items-center gap-2 rounded-sm border border-line bg-bg px-2 hover:border-muted" data-testid="plot-style">
          <span className="h-5 w-5 rounded-[3px] border border-line" style={{ background: color }} />
          <span className="inline-block w-5 rounded-full bg-current text-fg" style={{ height: Math.max(1, width) }} />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content side="bottom" align="end" sideOffset={6} className="nv-menu z-[80] w-auto p-3">
          <div className="grid grid-cols-6 gap-1.5">
            {SWATCHES.map((c) => (
              <button key={c} type="button" aria-label={`Colour ${c}`} className={cn('h-7 w-7 rounded-[4px] border', c.toLowerCase() === color.toLowerCase() ? 'border-accent ring-2 ring-accent/40' : 'border-line')} style={{ background: c }} onClick={() => onColor(c)} />
            ))}
          </div>
          <label className="mt-3 flex items-center justify-between gap-2 text-[13px] text-muted">
            Custom colour
            <input type="color" value={hex(color)} onChange={(e) => onColor(e.target.value)} aria-label={`${label} custom colour`} />
          </label>
          <div className="mt-3 text-[13px] text-muted">Thickness</div>
          <div className="mt-1 flex gap-1" role="radiogroup" aria-label={`${label} thickness`}>
            {WIDTHS.map((w) => (
              <button key={w} type="button" role="radio" aria-checked={w === width} aria-label={`${w}px`} className={cn('inline-flex h-8 flex-1 items-center justify-center rounded-sm border', w === width ? 'border-accent bg-accent/15' : 'border-line hover:bg-hover')} onClick={() => onWidth(w)}>
                <span className="inline-block w-5 rounded-full bg-current" style={{ height: w }} />
              </button>
            ))}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function SettingRow({ label, children, htmlFor }: { label: ReactNode; children: ReactNode; htmlFor?: string }): JSX.Element {
  return (
    <div className="flex min-h-11 items-center justify-between gap-4 py-1">
      <label htmlFor={htmlFor} className="text-fg">
        {label}
      </label>
      <div className="flex items-center gap-2">{children}</div>
    </div>
  );
}

/** Inputs, plot styles and visibility for one indicator instance. */
export function IndicatorSettingsDialog(): JSX.Element {
  const api = useTerminalApi();
  const req = useTerminal((s) => s.indicatorSettings);
  const chartIndex = useTerminal((s) => (req ? s.layout.charts.findIndex((c) => c.id === req.chartId) : -1));
  const inst = useTerminal((s) => (req ? s.layout.charts.find((c) => c.id === req.chartId)?.indicators?.find((i) => i.id === req.indicatorId) : undefined));
  const def = inst ? getIndicator(inst.type) : undefined;
  const [inputs, setInputs] = useState<Inputs>({});
  const [colors, setColors] = useState<Record<string, string>>({});
  const [widths, setWidths] = useState<Record<string, number>>({});
  const [plotHidden, setPlotHidden] = useState<Record<string, boolean>>({});
  const [tab, setTab] = useState('inputs');
  useEffect(() => {
    if (inst && def) {
      setInputs(resolveInputs(def, inst.inputs));
      setColors({ ...(inst.colors ?? {}) });
      setWidths({ ...(inst.widths ?? {}) });
      setPlotHidden({ ...(inst.plotHidden ?? {}) });
      setTab(def.inputs.length ? 'inputs' : 'style');
    }
    // Reset the draft only when a different indicator opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [req?.indicatorId]);
  const close = (): void => api.getState().setUi({ indicatorSettings: null });
  const submit = (e: FormEvent): void => {
    e.preventDefault();
    if (!inst) return close();
    const ph = Object.fromEntries(Object.entries(plotHidden).filter(([, v]) => v));
    const patch: Partial<IndicatorInstance> = { inputs, colors, widths, plotHidden: ph };
    api.getState().updateIndicator(inst.id, patch, chartIndex);
    close();
  };
  const tabs = def ? [...(def.inputs.length ? [['inputs', 'Inputs']] : []), ['style', 'Style']] : [];
  return (
    <Modal open={!!inst && !!def} onOpenChange={(o) => !o && close()} title={def ? indicatorTitle(def, inputs) : 'Indicator'} className="w-[min(480px,calc(100vw-24px))]">
      {def && (
        <form onSubmit={submit} className="flex min-h-0 flex-col" data-testid="indicator-settings">
          <Tabs.Root value={tab} onValueChange={setTab} className="flex min-h-0 flex-col">
            <Tabs.List className="flex gap-4 border-b border-line px-5" aria-label="Settings sections">
              {tabs.map(([v, l]) => (
                <Tabs.Trigger key={v} value={v!} className="-mb-px h-11 border-b-2 border-transparent font-medium text-muted hover:text-fg data-[state=active]:border-accent data-[state=active]:text-fg" data-testid={`indicator-tab-${v}`}>
                  {l}
                </Tabs.Trigger>
              ))}
            </Tabs.List>
            <div className="max-h-[56vh] overflow-y-auto px-5 py-3">
              <Tabs.Content value="inputs">
                {def.inputs.map((i) => {
                  const id = `ind-in-${i.key}`;
                  return (
                    <SettingRow key={i.key} label={i.label} htmlFor={id}>
                      {i.kind === 'bool' ? (
                        <input id={id} type="checkbox" checked={!!inputs[i.key]} onChange={(e) => setInputs({ ...inputs, [i.key]: e.target.checked })} />
                      ) : i.kind === 'source' || i.kind === 'select' ? (
                        <select id={id} className="nv-input h-9 w-40" value={String(inputs[i.key])} onChange={(e) => setInputs({ ...inputs, [i.key]: e.target.value })}>
                          {(i.options ?? []).map((o) => (
                            <option key={o} value={o}>
                              {o[0]!.toUpperCase() + o.slice(1)}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          id={id}
                          type="number"
                          className="nv-input h-9 w-40 tabular-nums"
                          value={String(inputs[i.key])}
                          min={i.min}
                          max={i.max}
                          step={i.kind === 'int' ? 1 : (i.step ?? 0.1)}
                          onChange={(e) => {
                            const v = e.target.value === '' ? i.default : Number(e.target.value);
                            setInputs({ ...inputs, [i.key]: i.kind === 'int' ? Math.max(i.min ?? 1, Math.round(Number(v))) : Number(v) });
                          }}
                          data-testid={`indicator-input-${i.key}`}
                        />
                      )}
                    </SettingRow>
                  );
                })}
              </Tabs.Content>
              <Tabs.Content value="style">
                {def.plots.map((p) => {
                  const on = !plotHidden[p.key];
                  return (
                    <div key={p.key} className="flex min-h-11 items-center gap-3 py-1">
                      <input type="checkbox" checked={on} onChange={(e) => setPlotHidden({ ...plotHidden, [p.key]: !e.target.checked })} aria-label={`Show ${p.title}`} data-testid={`plot-visible-${p.key}`} />
                      <span className={cn('flex-1', !on && 'text-muted')}>{p.title}</span>
                      <PlotStylePicker
                        label={p.title}
                        color={colors[p.key] ?? p.color}
                        width={widths[p.key] ?? p.width ?? 1.5}
                        onColor={(c) => setColors({ ...colors, [p.key]: c })}
                        onWidth={(w) => setWidths({ ...widths, [p.key]: w })}
                      />
                    </div>
                  );
                })}
                {def.description && <p className="mt-3 border-t border-line pt-3 text-[13px] text-muted">{def.description}</p>}
              </Tabs.Content>
            </div>
          </Tabs.Root>
          <div className="flex items-center justify-between gap-2 border-t border-line px-5 py-3">
            <button
              type="button"
              className="h-10 rounded-md px-3 text-muted hover:bg-hover hover:text-fg"
              onClick={() => {
                setInputs(resolveInputs(def, {}));
                setColors({});
                setWidths({});
                setPlotHidden({});
              }}
              data-testid="indicator-defaults"
            >
              Reset to defaults
            </button>
            <span className="flex gap-2">
              <button type="button" className="nv-btn" onClick={close}>
                Cancel
              </button>
              <button type="submit" className="nv-btn-primary min-w-20" data-testid="indicator-settings-ok">
                Apply
              </button>
            </span>
          </div>
        </form>
      )}
    </Modal>
  );
}
