import type { JSX } from 'react';
import { SMART_TOOLS, type Drawing } from '@nova-charts/drawings';
import type { IndicatorInstance } from '@nova-charts/indicators';
import { ToolIcon } from '../drawings/LeftToolbar';
import { activeChart, useTerminal, useTerminalApi } from '../state/store';
import { ANALYZER_OVERLAYS, ANALYZER_PANES, ANALYZER_STYLES, SMART_HELP, analysisGroup, clearSmartTool, runSmartTool, type AnalyzerToggle } from './analyzer-data';
import { PanelHeader } from './PanelHeader';
import { Switch } from './Switch';

const NO_INDICATORS: readonly IndicatorInstance[] = [];
const NO_DRAWINGS: readonly Drawing[] = [];

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }): JSX.Element {
  return (
    <section className="mx-3 mt-3 rounded-lg border border-line bg-surface">
      <div className="px-3 pb-1 pt-3">
        <div className="nv-label px-0 py-0">{title}</div>
        {hint && <p className="mt-0.5 text-[13px] leading-5 text-muted">{hint}</p>}
      </div>
      <ul className="py-1">{children}</ul>
    </section>
  );
}

function ToggleRow({ item, on, onChange }: { item: AnalyzerToggle; on: boolean; onChange: (v: boolean) => void }): JSX.Element {
  return (
    <li className="flex items-center gap-3 px-3 py-2">
      <div className="min-w-0 flex-1">
        <div className="font-medium">{item.label}</div>
        <div className="text-[13px] leading-5 text-muted">{item.help}</div>
      </div>
      <Switch checked={on} onChange={onChange} label={item.label} testId={`analyzer-${item.id}`} />
    </li>
  );
}

/** Toggle analysis tools for the active chart: smart analyses, overlays, panes and chart styles. */
export function ChartAnalyzerPanel(): JSX.Element {
  const api = useTerminalApi();
  const slot = useTerminal(activeChart);
  const onChart = useTerminal((s) => activeChart(s).indicators) ?? NO_INDICATORS;
  const style = slot.style;
  const drawings = useTerminal((s) => s.layout.drawings?.[activeChart(s).symbol]) ?? NO_DRAWINGS;
  const countOf = (id: string): number => drawings.filter((d) => d.group === analysisGroup(id)).length;
  const setIndicator = (type: string, on: boolean): void => {
    const s = api.getState();
    if (on) {
      if (!onChart.some((x) => x.type === type)) s.addIndicator(type);
    } else {
      for (const x of onChart.filter((i) => i.type === type)) s.removeIndicator(x.id);
    }
  };
  const indicatorRows = (list: readonly AnalyzerToggle[]): JSX.Element[] =>
    list.map((it) => <ToggleRow key={it.id} item={it} on={onChart.some((x) => x.type === it.id)} onChange={(v) => setIndicator(it.id, v)} />);
  return (
    <section className="flex h-full min-h-0 flex-col" aria-label="Chart Analyzer" data-testid="analyzer-panel">
      <PanelHeader title="Chart Analyzer" subtitle="Run an analysis on the visible range, or switch tools on and off." />
      <div className="nv-scroll min-h-0 flex-1 overflow-y-auto pb-4">
        <Section title="Analyse visible range" hint="Switch one on to draw it for the visible range, off to remove it. Ctrl+Z undoes either.">
          {SMART_TOOLS.map((t) => (
            <li key={t.id} className="flex items-center gap-3 px-3 py-2">
              <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-hover text-fg">
                <ToolIcon path={t.icon} size={20} />
              </span>
              <div className="min-w-0 flex-1">
                <div className="font-medium leading-5">{t.label}</div>
                <div className="text-[13px] leading-5 text-muted">{SMART_HELP[t.id]}{countOf(t.id) > 0 ? ` · ${countOf(t.id)} on chart` : ''}</div>
              </div>
              <Switch checked={countOf(t.id) > 0} onChange={(v) => (v ? runSmartTool(api, t.id) : clearSmartTool(api, t.id))} label={t.label} testId={`smart-${t.id}`} />
            </li>
          ))}
        </Section>
        <Section title="Price chart overlays">{indicatorRows(ANALYZER_OVERLAYS)}</Section>
        <Section title="Panes below the chart">{indicatorRows(ANALYZER_PANES)}</Section>
        <Section title="Chart style">
          {ANALYZER_STYLES.map((it) => (
            <ToggleRow key={it.id} item={it} on={style === it.id} onChange={(v) => api.getState().updateChart({ style: v ? (it.id as typeof style) : 'candles' })} />
          ))}
        </Section>
      </div>
    </section>
  );
}
