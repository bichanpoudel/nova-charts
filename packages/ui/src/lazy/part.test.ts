import { describe, expect, it } from 'vitest';
import { barReadout } from '../chart/bar-readout';
import { lazyPart, PartLoadError } from './part';
import { pendingKey } from './type-ahead';

describe('lazy parts', () => {
  it('a failed download rejects with PartLoadError and the next load tries again', async () => {
    let n = 0;
    const View = (): null => null;
    const p = lazyPart(() => (n++ ? Promise.resolve(View) : Promise.reject(new Error('offline'))));
    await expect(p.load()).rejects.toBeInstanceOf(PartLoadError);
    const before = p.View;
    p.retry();
    expect(p.View).not.toBe(before);
    expect(await p.load()).toBe(View);
    await p.load();
    expect(n).toBe(2);
  });

  it('an open that joins a failing background download gets its own attempt', async () => {
    let n = 0;
    const View = (): null => null;
    const p = lazyPart(() => (n++ ? Promise.resolve(View) : Promise.reject(new Error('offline'))));
    const background = p.load().catch(() => 'failed');
    // What React does on first render of a lazy component.
    const l = p.View as unknown as { _init(x: unknown): unknown; _payload: unknown };
    let waiting: unknown;
    try {
      l._init(l._payload);
    } catch (thenable) {
      waiting = thenable;
    }
    expect(await background).toBe('failed');
    expect(await (waiting as Promise<{ default: unknown }>)).toEqual({ default: View });
    expect(n).toBe(2);
  });

  it('keys pressed before a dialog arrives are text, edits or shortcuts', () => {
    const key = (k: string, mod = false, altGraph = false) => pendingKey({ key: k, ctrlKey: mod, metaKey: false, altGraph });
    expect(key('r')).toEqual({ kind: 'text', text: 'r' });
    expect(key('@', true, true)).toEqual({ kind: 'text', text: '@' });
    expect(key('Backspace').kind).toBe('erase');
    expect(key('Escape').kind).toBe('close');
    expect(key('i', true).kind).toBe('toggle');
    expect(key('z', true).kind).toBe('ignore');
  });
});

describe('bar readout', () => {
  it('does not notify for a new object with the same numbers', () => {
    const r = barReadout();
    let n = 0;
    r.subscribe(() => n++);
    const bar = { time: 1, open: 1, high: 2, low: 0, close: 1, volume: 5 };
    r.set({ bar, prev: 1 });
    r.set({ bar: { ...bar }, prev: 1 });
    expect(n).toBe(1);
    r.set({ bar: { ...bar, close: 2 }, prev: 1 });
    expect(n).toBe(2);
  });
});
