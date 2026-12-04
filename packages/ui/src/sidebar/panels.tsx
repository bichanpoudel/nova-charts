import { formatCompact, formatPrice } from '@nova-charts/core';
import type { IndicatorInstance } from '@nova-charts/indicators';
import { PAPAYA_EXAMPLES } from '@nova-charts/papaya';
import { Code, Plus } from 'lucide-react';
import { useEffect, useState } from 'react';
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

/** The user's Papaya scripts (add to chart, edit, delete) and the built-in examples. */
export function ScriptsPanel(): JSX.Element {
  const api = useTerminalApi();
  const scripts = useTerminal((s) => s.prefs.scripts);
  const onChart = useTerminal((s) => activeChart(s).indicators) ?? NO_INDICATORS;
  const s = api.getState();
  const openEditor = (id: string | null): void => s.setUi({ editorOpen: true, editorScriptId: id });
  const addToChart = (id: string, source: string, name: string): void => {
    const type = scriptType(id);
    const err = ensureScriptIndicator(type, source);
    if (err) {
      s.notify(`${name}: ${err}`, 'error');
      openEditor(id);
      return;
    }
    if (!onChart.some((x) => x.type === type)) s.addIndicator(type, {}, undefined, source);
    s.notify(`${name} is on the chart`, 'success');
  };
  const fromExample = (name: string, source: string): void => {
    const id = s.saveScript({ name, source });
    openEditor(id);
  };
  return (
    <section className="flex h-full min-h-0 flex-col" aria-label="Papaya Script" data-testid="scripts-panel">
      <PanelHeader title="Papaya Script">
        <Tip label="New script">
          <button type="button" className="inline-flex h-9 w-9 items-center justify-center rounded-md hover:bg-hover" onClick={() => fromExample('My indicator', PAPAYA_EXAMPLES[0]!.source)} aria-label="New script" data-testid="scripts-new">
            <Plus size={20} aria-hidden />
          </button>
        </Tip>
      </PanelHeader>
      <div className="nv-scroll min-h-0 flex-1 overflow-y-auto pb-3">
        <p className="px-3 pt-3 text-[13px] leading-5 text-muted">Write indicators in a language compatible with Pine Script® syntax. The editor opens under the chart.</p>
        <div className="nv-label px-3 pt-3">My scripts</div>
        {scripts.length === 0 && <div className="px-3 py-2 text-[14px] text-muted">No scripts yet. Start from an example below or press +.</div>}
        <ul>
          {scripts.map((sc) => {
            const on = onChart.some((x) => x.type === scriptType(sc.id));
            return (
              <li key={sc.id} className="group flex items-center gap-2 px-3 py-2 hover:bg-hover" data-testid="script-row">
                <Code size={18} className="shrink-0 text-muted" aria-hidden />
                <button type="button" className="min-w-0 flex-1 text-left" onClick={() => openEditor(sc.id)} title="Open in the editor">
                  <span className="block truncate font-medium">{sc.name}</span>
                  <span className="block text-[12px] text-muted">{new Date(sc.updatedAt).toLocaleDateString()}</span>
                </button>
                <button type="button" disabled={on} className="h-8 rounded-md border border-line px-2.5 text-[13px] hover:bg-raised disabled:opacity-50" onClick={() => addToChart(sc.id, sc.source, sc.name)} data-testid="script-add">
                  {on ? 'On chart' : 'Add'}
                </button>
                <button
                  type="button"
                  aria-label={`Delete ${sc.name}`}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-md text-muted opacity-0 hover:bg-raised hover:text-down focus-visible:opacity-100 group-hover:opacity-100"
                  onClick={async () => {
                    if (await askConfirm(`Delete “${sc.name}”?`, 'The script is removed from this browser. Charts that use it keep a copy inside their layout.', { okLabel: 'Delete', danger: true })) s.deleteScript(sc.id);
                  }}
                >
                  <IconTrash size={16} />
                </button>
              </li>
            );
          })}
        </ul>
        <div className="nv-label px-3 pt-4">Examples</div>
        <ul>
          {PAPAYA_EXAMPLES.filter((ex) => ex.id !== 'blank').map((ex) => (
            <li key={ex.id}>
              <button type="button" className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-hover" onClick={() => fromExample(ex.name, ex.source)} data-testid="script-example">
                <Code size={18} className="shrink-0 text-muted" aria-hidden />
                <span className="min-w-0 flex-1 truncate">{ex.name}</span>
                <span className="text-[12px] text-muted">Open copy</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
