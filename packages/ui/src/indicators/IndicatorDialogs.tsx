import { allIndicators, CATEGORY_LABEL, getIndicator, resolveInputs, type IndicatorCategory, type IndicatorInstance, type Inputs } from '@nova-charts/indicators';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { IconSearch } from '../icons';
import { cn, Highlight, Modal } from '../primitives';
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
            + New Papaya script
          </button>
        </div>
        <div className="flex min-h-0 flex-1">
          <nav className="w-48 shrink-0 overflow-y-auto border-r border-line py-1" aria-label="Indicator categories">
            {(['all', ...(favs.length ? ['favorites'] : []), ...cats] as Cat[]).map((c) => (
              <button key={c} type="button" className={cn('block w-full px-4 py-1.5 text-left hover:bg-hover', cat === c && 'bg-hover font-semibold')} onClick={() => setCat(c)}>
                {c === 'all' ? 'All' : c === 'favorites' ? `★ Favourites (${favs.length})` : CATEGORY_LABEL[c]}
              </button>
            ))}
          </nav>
          <ul className="min-h-0 flex-1 overflow-y-auto py-1" role="listbox" aria-label="Indicators">
            {list.map((d, i) => (
              <li key={d.id} role="option" aria-selected={i === sel} className="group relative">
                <button
                  type="button"
                  className={cn('absolute left-2 top-1/2 z-[1] -translate-y-1/2 px-1 text-[17px] leading-none', favs.includes(d.id) ? 'text-warn' : 'text-muted opacity-0 group-hover:opacity-100 focus:opacity-100')}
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

/** Inputs and colours for one indicator instance. */
export function IndicatorSettingsDialog(): JSX.Element {
  const api = useTerminalApi();
  const req = useTerminal((s) => s.indicatorSettings);
  const chartIndex = useTerminal((s) => (req ? s.layout.charts.findIndex((c) => c.id === req.chartId) : -1));
  const inst = useTerminal((s) => (req ? s.layout.charts.find((c) => c.id === req.chartId)?.indicators?.find((i) => i.id === req.indicatorId) : undefined));
  const def = inst ? getIndicator(inst.type) : undefined;
  const [inputs, setInputs] = useState<Inputs>({});
  const [colors, setColors] = useState<Record<string, string>>({});
  useEffect(() => {
    if (inst && def) {
      setInputs(resolveInputs(def, inst.inputs));
      setColors({ ...(inst.colors ?? {}) });
    }
    // Reset the draft only when a different indicator opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [req?.indicatorId]);
  const close = (): void => api.getState().setUi({ indicatorSettings: null });
  const submit = (e: FormEvent): void => {
    e.preventDefault();
    if (!inst) return close();
    const patch: Partial<IndicatorInstance> = { inputs, colors };
    api.getState().updateIndicator(inst.id, patch, chartIndex);
    close();
  };
  return (
    <Modal open={!!inst && !!def} onOpenChange={(o) => !o && close()} title={def ? def.name : 'Indicator'}>
      {def && (
        <form onSubmit={submit} className="flex flex-col" data-testid="indicator-settings">
          <div className="max-h-[60vh] overflow-y-auto px-4 py-2">
            {def.description && <p className="pb-2 text-[14px] text-muted">{def.description}</p>}
            {def.inputs.length > 0 && <div className="pt-1 text-[13px] font-semibold uppercase text-muted">Inputs</div>}
            {def.inputs.map((i) => (
              <label key={i.key} className="flex items-center justify-between gap-3 py-1.5">
                <span className="text-muted">{i.label}</span>
                {i.kind === 'bool' ? (
                  <input type="checkbox" checked={!!inputs[i.key]} onChange={(e) => setInputs({ ...inputs, [i.key]: e.target.checked })} />
                ) : i.kind === 'source' || i.kind === 'select' ? (
                  <select className="nv-input h-9 w-32" value={String(inputs[i.key])} onChange={(e) => setInputs({ ...inputs, [i.key]: e.target.value })}>
                    {(i.options ?? []).map((o) => (
                      <option key={o} value={o}>
                        {o}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="number"
                    className="nv-input h-9 w-32"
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
              </label>
            ))}
            <div className="pt-2 text-[13px] font-semibold uppercase text-muted">Style</div>
            {def.plots.map((p) => (
              <label key={p.key} className="flex items-center justify-between gap-3 py-1.5">
                <span className="text-muted">{p.title}</span>
                <input type="color" value={hex(colors[p.key] ?? p.color)} onChange={(e) => setColors({ ...colors, [p.key]: e.target.value })} aria-label={`${p.title} colour`} />
              </label>
            ))}
          </div>
          <div className="flex items-center justify-between gap-2 border-t border-line px-4 py-3">
            <button
              type="button"
              className="h-10 rounded-sm px-3 text-muted hover:bg-hover"
              onClick={() => {
                setInputs(resolveInputs(def, {}));
                setColors({});
              }}
            >
              Defaults
            </button>
            <span className="flex gap-2">
              <button type="button" className="h-10 rounded-sm border border-line px-4 hover:bg-hover" onClick={close}>
                Cancel
              </button>
              <button type="submit" className="h-10 rounded-sm bg-accent px-4 text-accent-fg" data-testid="indicator-settings-ok">
                OK
              </button>
            </span>
          </div>
        </form>
      )}
    </Modal>
  );
}
