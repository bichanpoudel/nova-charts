import type { Chart } from '@nova-charts/core';

/** Live chart instances by slot id, so toolbars can act on the active chart. */
const charts = new Map<string, Chart>();
const listeners = new Set<() => void>();

export const chartRegistry = {
  set(id: string, chart: Chart): void {
    charts.set(id, chart);
    for (const l of listeners) l();
  },
  delete(id: string): void {
    charts.delete(id);
    for (const l of listeners) l();
  },
  get(id: string | undefined): Chart | undefined {
    return id ? charts.get(id) : undefined;
  },
  subscribe(l: () => void): () => void {
    listeners.add(l);
    return () => listeners.delete(l);
  },
};
