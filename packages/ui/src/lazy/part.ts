import { lazy, type ComponentType } from 'react';

/** A chunk that could not be downloaded (offline, or replaced by a newer deployment). */
export class PartLoadError extends Error {
  constructor(cause: unknown) {
    super('It could not be downloaded. Check your connection and try again.', { cause });
    this.name = 'PartLoadError';
  }
}

export interface LazyPart<P> {
  /** Download the code (once). Rejects with PartLoadError; calling again tries again. */
  load(): Promise<ComponentType<P>>;
  /** Component to render: suspends while downloading, renders at once when already loaded. */
  readonly View: ComponentType<P>;
  /** After a failed download: the next render tries again. */
  retry(): void;
}

/**
 * React.lazy with three additions: it can be preloaded, a preloaded part renders synchronously
 * (no empty frame when a dialog opens), and a failed download can be retried.
 */
export function lazyPart<P>(importer: () => Promise<ComponentType<P>>): LazyPart<P> {
  let loaded: ComponentType<P> | null = null;
  let pending: Promise<ComponentType<P>> | null = null;
  const load = (): Promise<ComponentType<P>> => {
    pending ??= importer().then(
      (c) => (loaded = c),
      (e: unknown) => {
        pending = null;
        throw new PartLoadError(e);
      },
    );
    return pending;
  };
  const create = (): ComponentType<P> =>
    lazy(() => {
      const now = loaded;
      // React resolves a thenable that calls back immediately without suspending.
      if (now) return { then: (done: (m: { default: ComponentType<P> }) => void) => done({ default: now }) } as unknown as Promise<{ default: ComponentType<P> }>;
      // Joined a background download that fails: this open still gets an attempt of its own.
      const joined = pending !== null;
      return load()
        .catch((e: unknown) => {
          if (joined) return load();
          throw e;
        })
        .then((c) => ({ default: c }));
    }) as unknown as ComponentType<P>;
  let view = create();
  return {
    load,
    get View() {
      return view;
    },
    retry() {
      if (!loaded) view = create();
    },
  };
}

interface IdleWindow {
  requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number;
}

/** Download parts one at a time while the browser is idle. Failures are left for the real open to report. */
export async function preloadWhenIdle(parts: ReadonlyArray<{ load(): Promise<unknown> }>): Promise<void> {
  // People who asked their browser to save data get each part when they open it.
  if (typeof navigator !== 'undefined' && (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) return;
  const w = globalThis as IdleWindow;
  for (const p of parts) {
    await new Promise<void>((r) => (w.requestIdleCallback ? w.requestIdleCallback(() => r(), { timeout: 2000 }) : setTimeout(r, 50)));
    await p.load().catch(() => undefined);
  }
}
