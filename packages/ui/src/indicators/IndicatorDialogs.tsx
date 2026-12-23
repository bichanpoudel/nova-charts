import { allIndicators, CATEGORY_LABEL, getIndicator, indicatorTitle, resolveInputs, type IndicatorCategory, type IndicatorInstance, type Inputs } from '@nova-charts/indicators';
import * as Popover from '@radix-ui/react-popover';
import * as Tabs from '@radix-ui/react-tabs';
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { SWATCHES } from '../drawings/swatches';

import { IconSearch } from '../icons';
import { Highlight, Modal } from '../primitives';
import { cn } from '../utils';

import { activeChart, useTerminal, useTerminalApi } from '../state/store';

type Cat = IndicatorCategory | 'all' | 'favorites';
const ORDER: IndicatorCategory[] = ['moving-averages', 'trend', 'bands', 'oscillators', 'momentum', 'volatility', 'volume', 'statistics', 'other', 'scripts'];
const NO_INDICATORS: IndicatorInstance[] = [];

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
  const query = q.trim().toLowerCase();
  const list = all.filter((d) => (cat === 'all' || (cat === 'favorites' ? favs.includes(d.id) : d.category === cat)) && (!query || d.name.toLowerCase().includes(query) || d.short.toLowerCase().includes(query) || d.id.includes(query)));
  const counts = new Map<string, number>();
  for (const i of onChart) counts.set(i.type, (counts.get(i.type) ?? 0) + 1);
  const add = (type: string): void => {
    const s = api.getState();
    s.addIndicator(type);
    s.notify(`Added ${getIndicator(type)?.name ?? type}`, 'success');
  };
  return (
    <Modal open={open} onOpenChange={(o) => api.getState().setUi({ indicatorsOpen: o })} title="Indicators" wide>
      <div className="flex h-[min(560px,calc(100vh-140px))] flex-col" data-testid="indicators-dialog">
        <div className="flex items-center gap-2 border-b border-line px-4 py-2">
          <IconSearch size={20} />
          <input
            autoFocus
            className="h-10 flex-1 bg-transparent outline-none"
            placeholder={`Search ${all.length} indicators`}
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setSel(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setSel((v) => Math.min(list.length - 1, v + 1));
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
          <button
            type="button"
            className="h-9 shrink-0 rounded-sm border border-line px-2 text-[14px] hover:bg-hover"
            onClick={() => api.getState().setUi({ indicatorsOpen: false, editorOpen: true, editorScriptId: null })}
            data-testid="indicator-new-script"
          >
            New script
          </button>
        </div>
        <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
          <nav className="flex shrink-0 overflow-auto border-b border-line px-2 py-1 sm:block sm:w-48 sm:border-b-0 sm:border-r sm:px-0" aria-label="Indicator categories">
            {(['all', ...(favs.length ? ['favorites'] : []), ...cats] as Cat[]).map((c) => (
              <button key={c} type="button" aria-pressed={cat === c} className={cn('block shrink-0 whitespace-nowrap rounded-sm px-3 py-1.5 text-left hover:bg-hover sm:w-full sm:rounded-none sm:px-4', cat === c && 'bg-accent/15 text-accent hover:bg-accent/20')} onClick={() => { setCat(c); setSel(0); }}>
                {c === 'all' ? 'All' : c === 'favorites' ? `★ Favourites (${favs.length})` : CATEGORY_LABEL[c]}
              </button>
            ))}
          </nav>
          <ul ref={listRef} className="min-h-0 flex-1 overflow-y-auto py-1" aria-label="Indicators">
            {list.map((d, i) => (
              <li key={d.id} className="group relative">
                <button
                  type="button"
                  className={cn('absolute left-1.5 top-1/2 z-[1] h-7 w-7 -translate-y-1/2 text-[17px] leading-none', favs.includes(d.id) ? 'text-warn' : 'nv-reveal text-muted opacity-0 group-hover:opacity-100 focus:opacity-100')}
                  onClick={() => toggleFav(d.id)}
                  aria-label={favs.includes(d.id) ? `Remove ${d.name} from favourites` : `Add ${d.name} to favourites`}
                  aria-pressed={favs.includes(d.id)}
                  data-testid="indicator-fav"
                >
                  {favs.includes(d.id) ? '★' : '☆'}
                </button>
                <button
                  type="button"
                  className={cn('flex w-full items-center gap-3 py-2 pl-9 pr-4 text-left hover:bg-hover', i === sel && 'bg-hover')}
                  onMouseEnter={() => setSel(i)}
                  onClick={() => add(d.id)}
                  title={d.description}
                  data-testid="indicator-item"
                  data-id={d.id}
                >
                  <span className="flex-1">
                    <Highlight text={d.name} query={q} />
                  </span>
                  <span className="text-[13px] text-muted">{d.overlay ? 'on chart' : 'new pane'}</span>
                  {counts.get(d.id) ? <span className="rounded-sm bg-accent px-1.5 text-[13px] text-accent-fg">{counts.get(d.id)}</span> : null}
                </button>
              </li>
            ))}
            {list.length === 0 && <li className="px-4 py-6 text-center text-muted">No indicators match “{q}”.</li>}
          </ul>
        </div>
      </div>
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
                        <input id={id} type="checkbox" className="h-5 w-5 accent-[var(--nv-accent)]" checked={!!inputs[i.key]} onChange={(e) => setInputs({ ...inputs, [i.key]: e.target.checked })} />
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
                      <input type="checkbox" className="h-5 w-5 accent-[var(--nv-accent)]" checked={on} onChange={(e) => setPlotHidden({ ...plotHidden, [p.key]: !e.target.checked })} aria-label={`Show ${p.title}`} data-testid={`plot-visible-${p.key}`} />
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
              className="h-10 rounded-sm px-3 text-muted hover:bg-hover hover:text-fg"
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
              <button type="button" className="h-10 rounded-sm border border-line px-4 hover:bg-hover" onClick={close}>
                Cancel
              </button>
              <button type="submit" className="h-10 min-w-20 rounded-sm bg-accent px-4 font-medium text-accent-fg hover:bg-accent-hover" data-testid="indicator-settings-ok">
                Apply
              </button>
            </span>
          </div>
        </form>
      )}
    </Modal>
  );
}
