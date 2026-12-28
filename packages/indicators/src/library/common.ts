import type { IndicatorDefinition, InputSpec, Inputs, LevelSpec, PlotSpec } from '../types';
import { source, SOURCES, type Arr } from '../math';

/** Default plot colours (data defaults, editable per instance like drawing colours). */
export const C = {
  blue: '#2962FF',
  orange: '#FF6D00',
  red: '#F23645',
  green: '#089981',
  purple: '#7E57C2',
  teal: '#00BCD4',
  yellow: '#F7B500',
  pink: '#E91E63',
  gray: '#787B86',
  lime: '#8BC34A',
  brown: '#A1887F',
  navy: '#3F51B5',
  level: 'rgba(120,123,134,0.6)',
};

/** '#RRGGBB' with an alpha (0-1) as rgba(). */
export function alpha(hex: string, a: number): string {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(hex);
  return m ? `rgba(${parseInt(m[1]!, 16)},${parseInt(m[2]!, 16)},${parseInt(m[3]!, 16)},${a})` : hex;
}

export const len = (def = 14, key = 'length', label = 'Length'): InputSpec => ({ key, label, kind: 'int', default: def, min: 1, max: 5000 });
export const num = (key: string, label: string, def: number, step = 0.1, min = 0): InputSpec => ({ key, label, kind: 'float', default: def, step, min });
export const src = (def = 'close'): InputSpec => ({ key: 'source', label: 'Source', kind: 'source', default: def, options: SOURCES });
export const sel = (key: string, label: string, options: readonly string[], def = options[0]!): InputSpec => ({ key, label, kind: 'select', default: def, options });

export const line = (key: string, title: string, color: string, width = 1.5): PlotSpec => ({ key, title, kind: 'line', color, width });
export const hist = (key: string, title: string, color = C.green, color2 = C.red): PlotSpec => ({ key, title, kind: 'histogram', color, color2 });
export const cols = (key: string, title: string, color = C.green, color2 = C.red): PlotSpec => ({ key, title, kind: 'columns', color, color2 });
export const levels = (...v: number[]): LevelSpec[] => v.map((value) => ({ value }));

export const n = (p: Inputs, k: string): number => Number(p[k]);
export const s = (p: Inputs, k = 'source'): string => String(p[k]);

type Def = Omit<IndicatorDefinition, 'compute'> & { compute(b: Parameters<IndicatorDefinition['compute']>[0], p: Inputs): Arr[] };
/** Library definitions are built from `ta` primitives, so they are incremental unless they say otherwise. */
export const def = (d: Def): IndicatorDefinition => ({ incremental: true, ...d });

/** Single-input single-line overlay average. */
export function simpleMa(id: string, name: string, short: string, f: (a: Arr, p: number) => Arr, length = 20, color = C.blue): IndicatorDefinition {
  return {
    id,
    name,
    short,
    category: 'moving-averages',
    overlay: true,
    incremental: true,
    inputs: [len(length), src()],
    plots: [line('ma', short, color)],
    compute: (b, p) => [f(sourceOf(b, p), n(p, 'length'))],
  };
}

export const sourceOf = (b: Parameters<IndicatorDefinition['compute']>[0], p: Inputs): Arr => source(b, s(p));
