/** Just enough DOM for a Chart to run in Node. Drawing calls are no-ops, so only engine work is timed. */
export function fakeContainer(width = 1200, height = 800): HTMLElement {
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (t, k: string) => t[k] ?? (k === 'measureText' ? (s: string) => ({ width: s.length * 7 }) : () => ({ addColorStop: () => undefined })),
    set: (t, k: string, v) => ((t[k] = v), true),
  });
  const element = (): Record<string, unknown> => {
    const e: Record<string, unknown> = {
      style: {}, dataset: {}, width: 0, height: 0, clientWidth: width, clientHeight: height, ownerDocument: doc,
      setAttribute: () => undefined, appendChild: () => undefined, remove: () => undefined, focus: () => undefined,
      addEventListener: () => undefined, removeEventListener: () => undefined, getContext: () => ctx,
      getBoundingClientRect: () => ({ left: 0, top: 0, width, height }),
    };
    return e;
  };
  const doc: Record<string, unknown> = { defaultView: null, createElement: element, addEventListener: () => undefined, removeEventListener: () => undefined };
  return element() as unknown as HTMLElement;
}
