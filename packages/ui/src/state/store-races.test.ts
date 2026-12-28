import { describe, expect, it } from 'vitest';
import { MemoryLayoutStorage } from './storage';
import { createTerminalStore, newLayoutDoc } from './store';

describe('switching layouts', () => {
  it('a slow load does not replace a layout opened after it', async () => {
    const storage = new MemoryLayoutStorage();
    const a = newLayoutDoc('A');
    const b = newLayoutDoc('B');
    await storage.save(a);
    await storage.save(b);
    const load = storage.load.bind(storage);
    storage.load = async (id) => {
      if (id === a.id) await new Promise((r) => setTimeout(r, 30));
      return load(id);
    };
    const st = createTerminalStore(storage);
    await Promise.all([st.getState().openLayout(a.id), st.getState().openLayout(b.id)]);
    expect(st.getState().layout.name).toBe('B');
  });

  it('edits waiting for autosave are saved before another layout opens, but a deleted layout stays deleted', async () => {
    const storage = new MemoryLayoutStorage();
    const b = newLayoutDoc('B');
    await storage.save(b);
    const st = createTerminalStore(storage);
    const id = st.getState().layout.id;
    st.getState().updateChart({ interval: '5m' });
    await st.getState().openLayout(b.id);
    expect((await storage.load(id))?.charts[0]?.interval).toBe('5m');
    st.getState().updateChart({ interval: '15m' });
    await st.getState().deleteLayout(b.id);
    await new Promise((r) => setTimeout(r, 0));
    expect(await storage.load(b.id)).toBeNull();
  });
});

describe('replacing the layout with another document', () => {
  it('an import saves the edits still waiting, and a slow load started earlier does not replace it', async () => {
    const storage = new MemoryLayoutStorage();
    const a = newLayoutDoc('A');
    await storage.save(a);
    const load = storage.load.bind(storage);
    storage.load = async (id) => {
      if (id === a.id) await new Promise((r) => setTimeout(r, 30));
      return load(id);
    };
    const st = createTerminalStore(storage);
    const id = st.getState().layout.id;
    st.getState().updateChart({ interval: '5m' });
    const opening = st.getState().openLayout(a.id);
    st.getState().updateChart({ interval: '15m' });
    st.getState().importLayout(JSON.stringify(newLayoutDoc('Imported')));
    await opening;
    expect(st.getState().layout.name).toBe('Imported');
    expect((await storage.load(id))?.charts[0]?.interval).toBe('15m');
  });

  it('a slow load started before "Save as" does not replace the saved copy', async () => {
    const storage = new MemoryLayoutStorage();
    const a = newLayoutDoc('A');
    await storage.save(a);
    const load = storage.load.bind(storage);
    storage.load = async (id) => {
      await new Promise((r) => setTimeout(r, 30));
      return load(id);
    };
    const st = createTerminalStore(storage);
    await Promise.all([st.getState().openLayout(a.id), st.getState().saveAs('Copy')]);
    expect(st.getState().layout.name).toBe('Copy');
  });
});
