import { X } from 'lucide-react';
import type { ReactNode } from 'react';
import { Tip } from '../primitives';
import { useTerminalApi } from '../state/store';

/** Title row of a right-sidebar panel: title, extra buttons, close (folds the panel into the rail). */
export function PanelHeader({ title, children }: { title: string; children?: ReactNode }): JSX.Element {
  const api = useTerminalApi();
  return (
    <header className="flex h-12 shrink-0 items-center gap-1 border-b border-line px-3">
      <span className="flex-1 truncate text-[15px] font-semibold">{title}</span>
      {children}
      <Tip label="Close panel">
        <button type="button" className="inline-flex h-9 w-9 items-center justify-center rounded-md text-muted hover:bg-hover hover:text-fg" onClick={() => api.getState().setPrefs({ rightPanel: null })} aria-label={`Close ${title.toLowerCase()}`}>
          <X size={20} aria-hidden />
        </button>
      </Tip>
    </header>
  );
}
