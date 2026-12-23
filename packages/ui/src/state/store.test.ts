import { describe, expect, it } from 'vitest';
import { parseTypedInterval } from '../topbar/intervals';
import { MemoryLayoutStorage } from './storage';
import { createTerminalStore, gridShape } from './store';

describe('terminal store', () => {
  it('a failed save is reported and never leaves the status on "saving"', async () => {
    const storage = new MemoryLayoutStorage();
    storage.save = () => Promise.reject(new Error('QuotaExceededError'));
    const st = createTerminalStore(storage);
    expect(await st.getState().save()).toBe(false);
    expect(st.getState().saveStatus).toBe('unsaved');
    expect(st.getState().toast).toMatchObject({ kind: 'error' });
    await st.getState().saveAs('Copy');
    expect(st.getState().toast).toMatchObject({ kind: 'error' });
  });

  it('phones: panels and tools open over the chart without changing the desktop sidebar', () => {
    const st = createTerminalStore(new MemoryLayoutStorage());
    const s = () => st.getState();
    s().setUi({ compact: true });
    const sidebar = s().prefs.rightSidebar;
    s().togglePanel('alerts');
    expect(s().overlay).toBe('panels');
    s().togglePanel('watchlist');
    expect(s()).toMatchObject({ overlay: 'panels', prefs: { rightPanel: 'watchlist' } });
    s().closePanel();
    expect(s().overlay).toBeNull();
    expect(s().prefs.rightSidebar).toBe(sidebar);
    s().setUi({ overlay: 'tools' });
    s().setActiveTool('trend-line');
    expect(s().overlay).toBeNull();
  });

  it('undo/redo restores chart edits in order', () => {
    const st = createTerminalStore(new MemoryLayoutStorage(), { symbol: 'NOVX:BTCUSD', interval: '1m' });
    const s = () => st.getState();
    s().updateChart({ interval: '5m' });
    s().updateChart({ style: 'line' });
    expect(s().past).toHaveLength(2);
    s().undo();
    expect(s().layout.charts[0]!.style).toBe('candles');
    s().undo();
    expect(s().layout.charts[0]!.interval).toBe('1m');
    s().redo();
    s().redo();
    expect(s().layout.charts[0]).toMatchObject({ interval: '5m', style: 'line' });
    // No-op edits do not create history.
    s().updateChart({ style: 'line' });
    expect(s().past).toHaveLength(2);
  });

  it('grid changes add and trim charts, cloning the active one', () => {
    const st = createTerminalStore(new MemoryLayoutStorage(), { symbol: 'NYSX:ACME' });
    st.getState().setGrid('6');
    expect(st.getState().layout.charts).toHaveLength(6);
    expect(new Set(st.getState().layout.charts.map((c) => c.id)).size).toBe(6);
    expect(st.getState().layout.charts.every((c) => c.symbol === 'NYSX:ACME')).toBe(true);
    st.getState().setGrid('custom:3x4');
    expect(st.getState().layout.charts).toHaveLength(12);
    st.getState().setGrid('2h');
    expect(st.getState().layout.charts).toHaveLength(2);
    expect(gridShape('custom:9x9')).toEqual({ rows: 4, cols: 4 });
  });

  it('saves, lists, reopens and deletes layouts', async () => {
    const storage = new MemoryLayoutStorage();
    const st = createTerminalStore(storage);
    st.getState().rename('Morning');
    await st.getState().save();
    expect(st.getState().saveStatus).toBe('saved');
    const id = st.getState().layout.id;
    st.getState().newLayout();
    expect(st.getState().layout.id).not.toBe(id);
    await st.getState().openLayout(id);
    expect(st.getState().layout.name).toBe('Morning');
    expect((await storage.list()).map((m) => m.name)).toEqual(['Morning']);
    await st.getState().deleteLayout(id);
    expect(await storage.list()).toHaveLength(0);
  });

  it('exports JSON without thumbnails and rejects bad imports', () => {
    const st = createTerminalStore(new MemoryLayoutStorage());
    st.setState({ layout: { ...st.getState().layout, thumbnail: 'data:image/jpeg;base64,xx' } });
    const json = st.getState().exportLayout();
    expect(json).not.toContain('thumbnail');
    st.getState().importLayout('{"version":2}');
    expect(st.getState().notices[0]!.kind).toBe('error');
    st.getState().importLayout(json);
    expect(st.getState().notices[0]!.kind).toBe('success');
  });
});

describe('parseTypedInterval', () => {
  it('reads what traders type', () => {
    expect(parseTypedInterval('15')).toBe('15m');
    expect(parseTypedInterval('4h')).toBe('4h');
    expect(parseTypedInterval('1d')).toBe('1D');
    expect(parseTypedInterval('3M')).toBe('3M');
    expect(parseTypedInterval('100t')).toBe('100T');
    expect(parseTypedInterval('30s')).toBe('30s');
    expect(parseTypedInterval('abc')).toBeNull();
    expect(parseTypedInterval('0')).toBeNull();
  });
});
