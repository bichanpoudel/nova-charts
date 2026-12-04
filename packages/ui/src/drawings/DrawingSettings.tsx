import * as Tabs from '@radix-ui/react-tabs';
import { getTool, type Drawing, type IntervalUnitKey, type LineDash } from '@nova-charts/drawings';
import { useEffect, useState, type ReactNode } from 'react';
import { drawingRegistry } from '../chart/registry';
import { IconPlus, IconTrash } from '../icons';
import { Modal } from '../primitives';
import { useTerminal, useTerminalApi } from '../state/store';
import { ColorField } from './ColorField';


const UNITS: ReadonlyArray<[IntervalUnitKey, string]> = [
  ['ticks', 'Ticks'],
  ['seconds', 'Seconds'],
  ['minutes', 'Minutes'],
  ['hours', 'Hours'],
  ['days', 'Days'],
  ['weeks', 'Weeks'],
  ['months', 'Months'],
];

function Row({ label, children }: { label: string; children: ReactNode }): JSX.Element {
  return (
    <label className="flex items-center justify-between gap-3 py-1.5">
      <span className="text-fg">{label}</span>
      <span className="flex items-center gap-2">{children}</span>
    </label>
  );
}

const hex = (c: string): string => (/^#[0-9a-f]{6}$/i.test(c) ? c : '#5b8cff');
/** `rgba(r,g,b,a)` or `#rrggbb` to `#rrggbb` (the colour well only speaks hex). */
const rgbaToHex = (c: string): string => {
  const m = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(c);
  if (!m) return /^#[0-9a-f]{6}$/i.test(c) ? c : '#5b8cff';
  return '#' + [m[1], m[2], m[3]].map((n) => Math.min(255, +n!).toString(16).padStart(2, '0')).join('');
};
const alphaOf = (c: string | null): number => {
  const m = c ? /^rgba\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*,\s*([\d.]+)/i.exec(c) : null;
  return m ? Math.min(1, Math.max(0.05, +m[1]!)) : 0.14;
};
const hexToRgba = (h: string, a: number): string => {
  const n = parseInt(h.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};
const toLocalInput = (t: number): string => new Date(t).toISOString().slice(0, 16);

export function DrawingSettingsDialog(): JSX.Element {
  const api = useTerminalApi();
  const req = useTerminal((s) => s.drawingSettings);
  const [draft, setDraft] = useState<Drawing | null>(null);
  const mgr = drawingRegistry.get(req?.chartId);
  useEffect(() => {
    if (!req) {
      setDraft(null);
      return;
    }
    const d = mgr?.getDrawings().find((x) => x.id === req.drawingId);
    setDraft(d ? structuredClone(d) : null);
  }, [req, mgr]);
  const close = (): void => api.getState().setUi({ drawingSettings: null });
  const def = draft ? getTool(draft.type) : undefined;
  const st = draft?.style;
  const set = (p: Partial<Drawing['style']>): void => setDraft((d) => (d ? { ...d, style: { ...d.style, ...p } } : d));
  const setParam = (k: string, v: string | number | boolean): void => setDraft((d) => (d ? { ...d, params: { ...d.params, [k]: v } } : d));
  return (
    <Modal open={!!req && !!draft} onOpenChange={(o) => !o && close()} title={def ? `${def.label} settings` : 'Drawing settings'}>
      {draft && st && (
        <form
          className="flex min-h-0 flex-col"
          onSubmit={(e) => {
            e.preventDefault();
            mgr?.update([draft.id], () => draft, 'settings');
            close();
          }}
        >
          <Tabs.Root defaultValue="style" className="flex min-h-0 flex-col">
            <Tabs.List className="flex gap-1 border-b border-line px-3" aria-label="Settings sections">
              {['style', ...(def?.textEditable ? ['text'] : []), ...(st.levels.length ? ['levels'] : []), ...(def?.paramSpecs?.length ? ['params'] : []), 'coordinates', 'visibility'].map((t) => (
                <Tabs.Trigger key={t} value={t} className="h-10 border-b-2 border-transparent px-2 capitalize text-muted data-[state=active]:border-accent data-[state=active]:text-fg">
                  {t === 'params' ? 'Inputs' : t}
                </Tabs.Trigger>
              ))}
            </Tabs.List>
            <div className="max-h-[52vh] overflow-y-auto px-4 py-3">
              <Tabs.Content value="style">
                <Row label={def?.category === 'forecast' && st.levels.length === 0 && !def.textEditable ? 'Border' : 'Line'}>
                  <ColorField value={st.color} onChange={(c) => set({ color: c })} label="Line colour" />
                  <select className="nv-input h-8 w-[88px]" value={st.width} onChange={(e) => set({ width: +e.target.value })} aria-label="Line width">
                    {[...new Set([0.5, 1, 1.5, 2, 3, 4, 5, st.width])].sort((x, y) => x - y).map((w) => (
                      <option key={w} value={w}>
                        {w}px
                      </option>
                    ))}
                  </select>
                  <select className="nv-input h-8 w-[104px]" value={st.dash} onChange={(e) => set({ dash: e.target.value as LineDash })} aria-label="Line style">
                    <option value="solid">Solid</option>
                    <option value="dashed">Dashed</option>
                    <option value="dotted">Dotted</option>
                  </select>
                </Row>
                <Row label="Background">
                  {st.fill !== null && <ColorField value={rgbaToHex(st.fill)} opacity={alphaOf(st.fill)} onChange={(c, a) => set({ fill: hexToRgba(c, a ?? alphaOf(st.fill)) })} label="Background colour" />}
                  <input type="checkbox" checked={st.fill !== null} onChange={(e) => set({ fill: e.target.checked ? hexToRgba(rgbaToHex(st.color), 0.14) : null })} aria-label="Fill background" />
                </Row>
                {(def?.category === 'lines' || def?.category === 'fib' || def?.category === 'patterns') && (
                  <>
                    <Row label="Extend left">
                      <input type="checkbox" checked={st.extendLeft} onChange={(e) => set({ extendLeft: e.target.checked })} />
                    </Row>
                    <Row label="Extend right">
                      <input type="checkbox" checked={st.extendRight} onChange={(e) => set({ extendRight: e.target.checked })} />
                    </Row>
                  </>
                )}
                <Row label="Labels and values">
                  <input type="checkbox" checked={st.showLabels} onChange={(e) => set({ showLabels: e.target.checked })} aria-label="Show labels and values" />
                </Row>
              </Tabs.Content>
              <Tabs.Content value="text">
                <textarea className="nv-input h-24 py-2" value={st.text} onChange={(e) => set({ text: e.target.value })} aria-label="Text" />
                <Row label="Text colour">
                  <input type="color" value={hex(st.textColor)} onChange={(e) => set({ textColor: e.target.value })} aria-label="Text colour" />
                </Row>
                <Row label="Font size">
                  <input type="number" className="nv-input h-9 w-20" min={8} max={72} value={st.fontSize} onChange={(e) => set({ fontSize: +e.target.value })} />
                </Row>
                <Row label="Bold">
                  <input type="checkbox" checked={st.bold} onChange={(e) => set({ bold: e.target.checked })} />
                </Row>
                <Row label="Italic">
                  <input type="checkbox" checked={st.italic} onChange={(e) => set({ italic: e.target.checked })} />
                </Row>
              </Tabs.Content>
              <Tabs.Content value="levels">
                <table className="w-full text-left">
                  <thead className="text-muted">
                    <tr>
                      <th className="py-1 font-normal">Show</th>
                      <th className="font-normal">Level</th>
                      <th className="font-normal">Colour</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {st.levels.map((l, i) => (
                      <tr key={i}>
                        <td>
                          <input type="checkbox" checked={l.visible} onChange={(e) => set({ levels: st.levels.map((x, k) => (k === i ? { ...x, visible: e.target.checked } : x)) })} aria-label={`Show level ${l.value}`} />
                        </td>
                        <td>
                          <input type="number" step="any" className="nv-input h-9 w-24" value={l.value} onChange={(e) => set({ levels: st.levels.map((x, k) => (k === i ? { ...x, value: +e.target.value } : x)) })} aria-label="Level value" />
                        </td>
                        <td>
                          <input type="color" value={hex(l.color)} onChange={(e) => set({ levels: st.levels.map((x, k) => (k === i ? { ...x, color: e.target.value } : x)) })} aria-label="Level colour" />
                        </td>
                        <td>
                          <button type="button" aria-label={`Remove level ${l.value}`} className="p-1 text-muted hover:text-down" onClick={() => set({ levels: st.levels.filter((_, k) => k !== i) })}>
                            <IconTrash size={18} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <button type="button" className="mt-2 inline-flex items-center gap-1 rounded-sm px-2 py-1 text-accent hover:bg-hover" onClick={() => set({ levels: [...st.levels, { value: 1.5, color: '#5B8CFF', visible: true }] })}>
                  <IconPlus size={18} /> Add level
                </button>
              </Tabs.Content>
              <Tabs.Content value="params">
                {def?.paramSpecs?.map((p) => (
                  <Row key={p.key} label={p.label}>
                    {p.kind === 'boolean' ? (
                      <input type="checkbox" checked={!!draft.params[p.key]} onChange={(e) => setParam(p.key, e.target.checked)} />
                    ) : p.kind === 'textarea' ? (
                      <textarea className="nv-input h-24 w-64 py-1" value={String(draft.params[p.key] ?? '')} onChange={(e) => setParam(p.key, e.target.value)} />
                    ) : p.kind === 'number' ? (
                      <input type="number" className="nv-input h-9 w-28" min={p.min} max={p.max} step={p.step ?? 'any'} value={Number(draft.params[p.key] ?? 0)} onChange={(e) => setParam(p.key, +e.target.value)} />
                    ) : (
                      <span className="flex items-center gap-2">
                        <input className="nv-input h-9 w-56" value={String(draft.params[p.key] ?? '')} onChange={(e) => setParam(p.key, e.target.value)} />
                        {(p.key === 'src' || p.key === 'image') && (
                          <input
                            type="file"
                            accept="image/*"
                            aria-label="Choose image file"
                            className="w-24 text-[13px]"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (!f) return;
                              const r = new FileReader();
                              r.onload = () => setParam(p.key, String(r.result));
                              r.readAsDataURL(f);
                            }}
                          />
                        )}
                      </span>
                    )}
                  </Row>
                ))}
              </Tabs.Content>
              <Tabs.Content value="coordinates">
                {draft.points.map((p, i) => (
                  <div key={i} className="flex items-center gap-2 py-1.5">
                    <span className="w-14 text-muted">{def?.pointLabels?.[i] ?? `Point ${i + 1}`}</span>
                    <input
                      type="datetime-local"
                      className="nv-input h-9"
                      value={toLocalInput(p.time)}
                      onChange={(e) => setDraft((d) => (d ? { ...d, points: d.points.map((q, k) => (k === i ? { ...q, time: Date.parse(`${e.target.value}:00Z`) || q.time } : q)) } : d))}
                      aria-label={`${def?.pointLabels?.[i] ?? `Point ${i + 1}`} time (UTC)`}
                    />
                    <input
                      type="number"
                      step="any"
                      className="nv-input h-9 w-32"
                      value={p.price}
                      onChange={(e) => setDraft((d) => (d ? { ...d, points: d.points.map((q, k) => (k === i ? { ...q, price: +e.target.value } : q)) } : d))}
                      aria-label={`${def?.pointLabels?.[i] ?? `Point ${i + 1}`} price`}
                    />
                  </div>
                ))}
                <div className="pt-1 text-[13px] text-muted">Times are UTC.</div>
              </Tabs.Content>
              <Tabs.Content value="visibility">
                <div className="mb-2 text-muted">Show this drawing on these intervals:</div>
                {UNITS.map(([k, label]) => {
                  const on = !draft.visibleOn || draft.visibleOn.includes(k);
                  return (
                    <Row key={k} label={label}>
                      <input
                        type="checkbox"
                        checked={on}
                        onChange={(e) =>
                          setDraft((d) => {
                            if (!d) return d;
                            const cur = d.visibleOn ?? UNITS.map(([u]) => u);
                            const next = e.target.checked ? [...new Set([...cur, k])] : cur.filter((u) => u !== k);
                            const { visibleOn: _v, ...rest } = d;
                            return next.length === UNITS.length ? rest : { ...rest, visibleOn: next };
                          })
                        }
                        aria-label={`Visible on ${label}`}
                      />
                    </Row>
                  );
                })}
              </Tabs.Content>
            </div>
          </Tabs.Root>
          <div className="flex justify-end gap-2 border-t border-line px-4 py-3">
            <button type="button" className="h-10 rounded-sm px-3 hover:bg-hover" onClick={close}>
              Cancel
            </button>
            <button type="submit" className="h-10 rounded-sm bg-accent px-4 text-accent-fg" data-testid="drawing-settings-ok">
              OK
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
