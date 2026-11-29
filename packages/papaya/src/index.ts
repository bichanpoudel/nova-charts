/**
 * Papaya Script: a bar-by-bar scripting language for custom indicators.
 * Compatible with a large subset of Pine Script® syntax. Pine Script is a trademark of
 * TradingView, Inc.; Papaya Script is an independent implementation and is not affiliated with it.
 */
import type { BarColumns } from '@nova-charts/core';
import type { IndicatorDefinition } from '@nova-charts/indicators';
import { compile, type CompiledScript } from './runtime';

export { lex, PapayaError } from './lexer';
export { Parser } from './parser';
export { compile, CompiledScript, PAPAYA_FUNCTIONS, PAPAYA_VARIABLES, type ScriptMeta, type ScriptMark, type ScriptFill, type PlotMeta, type HlineMeta, type RunOptions, type RunResult } from './runtime';
export { PAPAYA_EXAMPLES } from './examples';

/** Turn a script into an indicator definition (registered with `registerIndicator`, it behaves like a built-in). */
export function papayaIndicator(id: string, source: string, script: CompiledScript = compile(source)): IndicatorDefinition {
  const m = script.meta;
  return {
    id,
    name: m.title,
    short: m.short,
    category: 'scripts',
    overlay: m.overlay,
    description: m.warnings.length ? m.warnings.join(' ') : 'Papaya Script',
    inputs: m.inputs,
    plots: m.plots.map((p) => ({ key: p.key, title: p.title, kind: p.kind, color: p.color, width: p.width })),
    levels: m.hlines.map((h) => ({ value: NaN, color: h.color })),
    compute(bars, inputs) {
      const r = script.run(bars as BarColumns, { inputs, intervalMs: bars.intervalMs });
      const ref = (h: { plot: number } | { hline: number }): string | number => ('plot' in h ? `plot${h.plot}` : (r.hlines[h.hline] ?? NaN));
      return {
        plots: r.plots,
        colors: r.colorSeries,
        marks: r.marks,
        background: r.background,
        fills: m.fills.map((f) => ({ a: ref(f.a), b: ref(f.b), color: f.color })),
        levels: r.hlines,
      };
    },
  };
}
