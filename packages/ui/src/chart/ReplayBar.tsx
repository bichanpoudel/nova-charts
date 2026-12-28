import type { JSX } from 'react';
import { Pause, Play, SkipBack, StepForward } from 'lucide-react';
import { IconClose } from '../icons';
import { Tip } from '../primitives';
import { useTerminal, useTerminalApi } from '../state/store';

const SPEEDS = [1, 2, 5, 10, 20];

/** Floating controls for bar replay on one chart. */
export function ReplayBar({ chartId, total }: { chartId: string; total: number }): JSX.Element | null {
  const api = useTerminalApi();
  const r = useTerminal((s) => (s.replay?.chartId === chartId ? s.replay : null));
  if (!r) return null;
  const s = api.getState();
  const btn = 'inline-flex h-10 min-w-10 items-center justify-center gap-1.5 rounded-md px-3 text-[15px] hover:bg-hover disabled:opacity-40';
  if (r.phase === 'pick') {
    return (
      <div className="absolute left-1/2 top-16 z-[3] flex -translate-x-1/2 items-center gap-3 rounded-lg border border-accent bg-raised px-4 py-2.5 shadow-xl" role="status" data-testid="replay-pick">
        <span className="text-[15px]">Click a bar on the chart to start replay from there</span>
        <button type="button" className={btn} onClick={() => s.setReplay(null)}>
          Cancel
        </button>
      </div>
    );
  }
  const atEnd = r.index >= total - 1;
  return (
    <div className="absolute bottom-4 left-1/2 z-[3] flex -translate-x-1/2 items-center gap-1 rounded-lg border border-line bg-raised p-1.5 shadow-xl" role="toolbar" aria-label="Bar replay" data-testid="replay-bar">
      <Tip label="Pick another start bar">
        <button type="button" className={btn} onClick={() => s.setReplay({ phase: 'pick', playing: false })}>
          <SkipBack size={17} aria-hidden /> Start
        </button>
      </Tip>
      <Tip label={r.playing ? 'Pause' : 'Play'} shortcut="Space">
        <button type="button" className="inline-flex h-10 w-12 items-center justify-center rounded-md bg-accent text-[15px] text-accent-fg hover:bg-accent-hover disabled:opacity-40" disabled={atEnd} onClick={() => s.setReplay({ playing: !r.playing })} data-testid="replay-play" aria-label={r.playing ? 'Pause' : 'Play'}>
          {r.playing ? <Pause size={18} fill="currentColor" aria-hidden /> : <Play size={18} fill="currentColor" aria-hidden />}
        </button>
      </Tip>
      <Tip label="Next bar" shortcut="Shift+→">
        <button type="button" className={btn} disabled={atEnd} onClick={() => s.setReplay({ index: r.index + 1, playing: false })} data-testid="replay-step" aria-label="Next bar">
          <StepForward size={18} aria-hidden />
        </button>
      </Tip>
      <label className="flex items-center gap-1.5 px-2 text-[14px] text-muted">
        Speed
        <select className="nv-input h-10" value={r.speed} onChange={(e) => s.setReplay({ speed: Number(e.target.value) })} aria-label="Replay speed">
          {SPEEDS.map((v) => (
            <option key={v} value={v}>
              {v} bar{v > 1 ? 's' : ''}/s
            </option>
          ))}
        </select>
      </label>
      <span className="px-2 text-[14px] tabular-nums text-muted" data-testid="replay-pos">
        {r.index + 1} / {total}
      </span>
      <Tip label="Exit replay and return to live data">
        <button type="button" className={btn} onClick={() => s.setReplay(null)} data-testid="replay-exit" aria-label="Exit replay">
          <IconClose size={20} />
        </button>
      </Tip>
    </div>
  );
}
