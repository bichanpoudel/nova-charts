import { useSyncExternalStore } from 'react';

/**
 * A value that changes many times a second (bar under the cursor, legend numbers, toolbar position).
 * Only components that read it with `useLiveValue` render when it changes, not the chart around them.
 */
export interface LiveValue<T> {
  get(): T;
  /** Setting an equal value is ignored. */
  set(next: T): void;
  subscribe(listener: () => void): () => void;
}

export function liveValue<T>(initial: T, equal: (a: T, b: T) => boolean = Object.is): LiveValue<T> {
  let value = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set(next) {
      if (equal(value, next)) return;
      value = next;
      for (const l of [...listeners]) l();
    },
    subscribe(l) {
      listeners.add(l);
      return () => void listeners.delete(l);
    },
  };
}

export function useLiveValue<T>(v: LiveValue<T>): T {
  return useSyncExternalStore(v.subscribe, v.get, v.get);
}

/** Same length and identical items. */
export function sameItems<T>(a: readonly T[], b: readonly T[]): boolean {
  return a.length === b.length && a.every((x, i) => x === b[i]);
}
