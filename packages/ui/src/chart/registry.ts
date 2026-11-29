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

import type { DrawingManager } from '@nova-charts/drawings';

/** Drawing managers by chart slot id. */
const managers = new Map<string, DrawingManager>();
const mListeners = new Set<() => void>();

export const drawingRegistry = {
  set(id: string, m: DrawingManager): void {
    managers.set(id, m);
    for (const l of mListeners) l();
  },
  delete(id: string): void {
    managers.delete(id);
    for (const l of mListeners) l();
  },
  get(id: string | undefined): DrawingManager | undefined {
    return id ? managers.get(id) : undefined;
  },
  subscribe(l: () => void): () => void {
    mListeners.add(l);
    return () => mListeners.delete(l);
  },
};
