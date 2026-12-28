import { formatCompact, formatPrice } from '@nova-charts/core';
import type { IndicatorInstance } from '@nova-charts/indicators';
import { PAPAYA_EXAMPLES, compile } from '@nova-charts/papaya';
import { AlertCircle, Check, Code, Eraser, Eye, EyeOff, Plus, RefreshCw, SquareArrowOutUpRight } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode, type JSX } from 'react';
import { chartRegistry } from '../chart/registry';
import { IconTrash } from '../icons';
import { ensureScriptIndicator, scriptType } from '../indicators/scripts';
import { indicatorRegistry } from '../indicators/registry';
import { Tip } from '../primitives';
import { activeChart, useTerminal, useTerminalApi } from '../state/store';
import { cn } from '../utils';
import { askConfirm } from '../app-dialog-api';
import { PanelHeader } from './PanelHeader';

/** Stable fallback: a selector must never return a fresh [] (that re-renders forever). */
const NO_INDICATORS: readonly IndicatorInstance[] = [];

function Row({ label, value, color, strong }: { label: string; value: string; color?: string; strong?: boolean }): JSX.Element {
  return (
    <div className="flex items-baseline justify-between gap-3 px-3 py-1">
      <span className="truncate text-muted">{label}</span>
      <span className={cn('shrink-0 tabular-nums', strong && 'font-semibold')} style={color ? { color } : undefined}>
        {value}
      </span>
    </div>
  );
}

/** Values under the cursor (or of the last bar): time, OHLC, change, volume and every indicator. */
export function DataWindowPanel(): JSX.Element {
  const slot = useTerminal(activeChart);
  const [, force] = useState(0);
  const [index, setIndex] = useState<number | null>(null);
  useEffect(() => chartRegistry.subscribe(() => force((n) => n + 1)), []);
  const chart = chartRegistry.get(slot.id);
  useEffect(() => {
    if (!chart) return;
    let raf = 0;
    const bump = (fn: () => void): void => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(fn);
    };
    const offs = [
      chart.on('crosshairMove', (e) => bump(() => setIndex(e.index))),
      chart.on('dataChange', () => bump(() => force((n) => n + 1))),
    ];
    return () => {
      cancelAnimationFrame(raf);
      offs.forEach((o) => o());
    };
  }, [chart]);
  const main = chart?.mainSeries();
  const st = main?.store;
  const j = st && main ? (index !== null ? main.indexFor(index) : st.length - 1) : -1;
  const bar = st && j >= 0 ? st.at(j) : null;
  const prev = st && j > 0 ? st.close[j - 1]! : null;
  const prec = main?.precision ?? 2;
  const zone = chart?.timeScale().timeZone ?? 'UTC';
  const when = bar ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short', timeZone: zone }).format(bar.time) : '—';
  const up = bar ? bar.close >= bar.open : true;
  const col = up ? 'var(--nv-success)' : 'var(--nv-danger)';
  const change = bar && prev !== null ? bar.close - prev : null;
  const rows = indicatorRegistry.get(slot.id)?.legend(index) ?? [];
  return (
    <section className="flex h-full min-h-0 flex-col" aria-label="Data window" data-testid="data-panel">
      <PanelHeader title="Data window" />
      <div className="nv-scroll min-h-0 flex-1 overflow-y-auto py-2 text-[14px]">
        <div className="px-3 pb-1 text-[13px] text-muted">{index === null ? 'Last bar · move the cursor over the chart' : 'Under the cursor'}</div>
        <div className="nv-label px-3 pt-2">{slot.symbol.split(':').pop()}</div>
        <Row label="Date" value={when} />
        {bar && (
          <>
            <Row label="Open" value={formatPrice(bar.open, prec)} color={col} />
            <Row label="High" value={formatPrice(bar.high, prec)} color={col} />
            <Row label="Low" value={formatPrice(bar.low, prec)} color={col} />
            <Row label="Close" value={formatPrice(bar.close, prec)} color={col} strong />
            {change !== null && prev ? <Row label="Change" value={`${change >= 0 ? '+' : ''}${formatPrice(change, prec)} (${((change / prev) * 100).toFixed(2)}%)`} color={change >= 0 ? 'var(--nv-success)' : 'var(--nv-danger)'} /> : null}
            {Number.isFinite(bar.volume ?? NaN) && <Row label="Volume" value={formatCompact(bar.volume ?? 0)} />}
          </>
        )}
        {rows.map((r) => (
          <div key={r.id} data-testid="data-indicator">
            <div className={cn('nv-label px-3 pt-3', r.hidden && 'opacity-60')}>{r.title}</div>
            {r.values
              .filter((v) => !v.hidden)
              .map((v, i) => (
                <Row key={i} label={v.title} value={r.hidden ? '—' : v.text} color={v.color} />
              ))}
          </div>
        ))}
        {rows.length === 0 && <div className="px-3 pt-4 text-[13px] text-muted">Indicators you add appear here with their values.</div>}
      </div>
    </section>
  );
}

const BLANK_NAME = '';

/** Compile a draft; returns metadata for the status line or the error text. */
function check(source: string): { ok: true; title: string; overlay: boolean; plots: number; inputs: number } | { ok: false; error: string } | null {
  if (!source.trim()) return null;
  try {
    const m = compile(source).meta;
    return { ok: true, title: m.title, overlay: m.overlay, plots: m.plots.length, inputs: m.inputs.length };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

function IconBtn({ label, onClick, children, danger, testId }: { label: string; onClick: () => void; children: ReactNode; danger?: boolean; testId?: string }): JSX.Element {
  return (
    <Tip label={label}>
      <button type="button" aria-label={label} onClick={onClick} data-testid={testId} className={cn('inline-flex h-8 w-8 items-center justify-center rounded-md text-muted hover:bg-hover', danger ? 'hover:text-down' : 'hover:text-fg')}>
        {children}
      </button>
    </Tip>
  );
}

/** Papaya Script: write or paste a script, see it compile as you type, apply it to the chart, manage saved indicators. */
export function ScriptsPanel(): JSX.Element {
  const api = useTerminalApi();
  const scripts = useTerminal((s) => s.prefs.scripts);
  const onChart = useTerminal((s) => activeChart(s).indicators) ?? NO_INDICATORS;
  const [source, setSource] = useState(PAPAYA_EXAMPLES.find((e) => e.id !== 'blank')?.source ?? '');
  const [name, setName] = useState(BLANK_NAME);
  const [editingId, setEditingId] = useState<string | null>(null);
  const status = useMemo(() => check(source), [source]);
  const meta = useMemo(() => {
    const m = new Map<string, ReturnType<typeof check>>();
    for (const sc of scripts) m.set(sc.id, check(sc.source));
    return m;
  }, [scripts]);
  const lines = source.length ? source.split('\n').length : 0;
  const shownName = name || (status?.ok ? status.title : '');
  const s = api.getState();

  const openEditor = (id: string | null): void => s.setUi({ editorOpen: true, editorScriptId: id });
  const putOnChart = (id: string, src: string, label: string): boolean => {
    const type = scriptType(id);
    const err = ensureScriptIndicator(type, src);
    if (err) {
      s.notify(`${label}: ${err}`, 'error');
      return false;
    }
    if (!activeChart(api.getState()).indicators?.some((x) => x.type === type)) api.getState().addIndicator(type, {}, undefined, src);
    return true;
  };
  const apply = (): void => {
    if (!status?.ok) return;
    const label = shownName || 'My indicator';
    const id = s.saveScript({ ...(editingId ? { id: editingId } : {}), name: label, source });
    setEditingId(id);
    if (putOnChart(id, source, label)) s.notify(`${label} is on the chart`, 'success');
  };
  const toggleOnChart = (id: string, src: string, label: string): void => {
    const type = scriptType(id);
    const inst = onChart.filter((x) => x.type === type);
    if (inst.length) for (const x of inst) s.removeIndicator(x.id);
    else putOnChart(id, src, label);
  };
  const load = (id: string | null, label: string, src: string): void => {
    setEditingId(id);
    setName(label);
    setSource(src);
  };

  return (
    <section className="flex h-full min-h-0 flex-col" aria-label="Papaya Script" data-testid="scripts-panel">
      <PanelHeader title="Papaya Script" subtitle="Paste a script, check it, apply it to the chart">
        <IconBtn label="Open the full editor" onClick={() => openEditor(editingId)} testId="scripts-open-editor">
          <SquareArrowOutUpRight size={18} aria-hidden />
        </IconBtn>
      </PanelHeader>
      <div className="nv-scroll min-h-0 flex-1 overflow-y-auto pb-4">
        <div className="mx-3 mt-3 rounded-lg border border-line bg-surface">
          <div className="flex items-center gap-2 px-3 pt-3">
            <span className="font-semibold">Script</span>
            <span className="rounded-full bg-hover px-2 py-0.5 text-[12px] text-muted" data-testid="script-lines">
              {lines} {lines === 1 ? 'line' : 'lines'}
            </span>
            <span className="flex-1" />
            <IconBtn label="Start from the example" onClick={() => load(null, BLANK_NAME, PAPAYA_EXAMPLES.find((e) => e.id !== 'blank')?.source ?? '')}>
              <RefreshCw size={17} aria-hidden />
            </IconBtn>
            <IconBtn label="Clear the script" onClick={() => load(null, BLANK_NAME, '')} testId="script-clear">
              <Eraser size={17} aria-hidden />
            </IconBtn>
          </div>
          <textarea
            value={source}
            onChange={(e) => setSource(e.target.value)}
            spellCheck={false}
            aria-label="Script source"
            placeholder="Paste a script. It compiles as you type."
            data-testid="script-source"
            className="nv-scroll mx-3 mt-2 block h-48 w-[calc(100%-1.5rem)] resize-y rounded-md border border-line bg-bg p-2 font-mono text-[13px] leading-5 text-fg outline-none focus:border-accent"
          />
          <div className="flex items-center gap-1.5 px-3 py-2 text-[13px]" data-testid="script-status" role="status">
            {!status && <span className="text-muted">Paste a script. It compiles as you type.</span>}
            {status?.ok && (
              <>
                <Check size={15} className="text-up" aria-hidden />
                <span className="text-up">Compiled</span>
              </>
            )}
            {status && !status.ok && (
              <>
                <AlertCircle size={15} className="shrink-0 text-down" aria-hidden />
                <span className="min-w-0 break-words text-down">{status.error}</span>
              </>
            )}
          </div>
        </div>

        {status?.ok && (
          <div className="mx-3 mt-3 rounded-lg border border-line border-l-4 border-l-accent bg-surface p-3" data-testid="script-apply-card">
            <label className="nv-label px-0 py-0" htmlFor="script-name">
              Indicator name
            </label>
            <input id="script-name" className="nv-input mt-1.5 h-10 w-full" value={shownName} onChange={(e) => setName(e.target.value)} data-testid="script-name" />
            <div className="mt-2 flex flex-wrap gap-1.5 text-[12px]">
              <span className="rounded-full border border-line px-2 py-0.5">{status.overlay ? 'On price' : 'Own pane'}</span>
              <span className="rounded-full border border-line px-2 py-0.5">
                {status.plots} {status.plots === 1 ? 'plot' : 'plots'}
              </span>
              <span className="rounded-full border border-line px-2 py-0.5">
                {status.inputs} {status.inputs === 1 ? 'setting' : 'settings'}
              </span>
            </div>
            <button type="button" className="mt-3 inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-accent font-semibold text-accent-fg hover:opacity-90" onClick={apply} data-testid="script-apply">
              <Plus size={18} aria-hidden />
              {editingId ? 'Update and apply to chart' : 'Apply to chart'}
            </button>
            <p className="mt-2 text-[13px] leading-5 text-muted">Saves the indicator in this browser and puts it on the active chart. Your layout is kept.</p>
          </div>
        )}

        <div className="mt-4 flex items-center gap-2 px-4">
          <span className="font-semibold">My indicators</span>
          <span className="rounded-full bg-hover px-2 py-0.5 text-[12px] text-muted">{scripts.length}</span>
        </div>
        {scripts.length === 0 && <div className="px-4 py-2 text-[14px] text-muted">Nothing saved yet. Apply a script above and it appears here.</div>}
        <ul className="mt-2 space-y-2 px-3">
          {scripts.map((sc) => {
            const on = onChart.some((x) => x.type === scriptType(sc.id));
            const m = meta.get(sc.id);
            return (
              <li key={sc.id} className={cn('flex items-center gap-2 rounded-lg border border-line border-l-4 bg-surface py-2 pl-2 pr-1', on ? 'border-l-accent' : 'border-l-line')} data-testid="script-row">
                <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-hover text-muted">
                  <Code size={18} aria-hidden />
                </span>
                <button type="button" className="min-w-0 flex-1 text-left" onClick={() => load(sc.id, sc.name, sc.source)} title="Load into the editor above">
                  <span className="block truncate font-semibold">{sc.name}</span>
                  <span className="block truncate text-[12px] text-muted">
                    {on ? 'On chart' : 'Not on chart'}
                    {m?.ok ? ` · ${m.overlay ? 'On price' : 'Own pane'} · ${m.plots} ${m.plots === 1 ? 'plot' : 'plots'}` : m ? ' · Has errors' : ''}
                  </span>
                </button>
                <IconBtn label={on ? 'Remove from chart' : 'Add to chart'} onClick={() => toggleOnChart(sc.id, sc.source, sc.name)} testId="script-add">
                  {on ? <Eye size={17} aria-hidden /> : <EyeOff size={17} aria-hidden />}
                </IconBtn>
                <IconBtn label="Open in the full editor" onClick={() => openEditor(sc.id)}>
                  <Code size={17} aria-hidden />
                </IconBtn>
                <IconBtn
                  label={`Delete ${sc.name}`}
                  danger
                  onClick={async () => {
                    if (await askConfirm(`Delete “${sc.name}”?`, 'The script is removed from this browser. Charts that use it keep a copy inside their layout.', { okLabel: 'Delete', danger: true })) {
                      s.deleteScript(sc.id);
                      if (editingId === sc.id) setEditingId(null);
                    }
                  }}
                >
                  <IconTrash size={16} />
                </IconBtn>
              </li>
            );
          })}
        </ul>

        <div className="mt-4 px-4 font-semibold">Start from an example</div>
        <div className="mt-2 flex flex-wrap gap-1.5 px-3">
          {PAPAYA_EXAMPLES.filter((ex) => ex.id !== 'blank').map((ex) => (
            <button key={ex.id} type="button" className="h-8 rounded-full border border-line px-3 text-[13px] hover:bg-hover" onClick={() => load(null, BLANK_NAME, ex.source)} data-testid="script-example">
              {ex.name}
            </button>
          ))}
        </div>
        <p className="mt-4 px-4 text-[12px] leading-5 text-muted">Papaya Script is compatible with Pine Script® syntax. Pine Script is a trademark of TradingView.</p>
      </div>
    </section>
  );
}
