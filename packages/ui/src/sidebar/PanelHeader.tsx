import { X } from 'lucide-react';
import type { ReactNode } from 'react';
import { Tip } from '../primitives';
import { useTerminalApi } from '../state/store';

/**
 * Title row of a right-sidebar panel: title, extra buttons, close (folds the panel into the rail).
 * With a `subtitle` it renders the roomy variant: a large title and a one-line description.
 */
export function PanelHeader({ title, subtitle, children }: { title: string; subtitle?: string; children?: ReactNode }): JSX.Element {
  const api = useTerminalApi();
  const close = (
    <Tip label="Close panel">
      <button type="button" className="inline-flex h-9 w-9 items-center justify-center rounded-md text-muted hover:bg-hover hover:text-fg" onClick={() => api.getState().setPrefs({ rightPanel: null })} aria-label={`Close ${title.toLowerCase()}`}>
        <X size={20} aria-hidden />
      </button>
    </Tip>
  );
  if (subtitle) {
    return (
      <header className="shrink-0 border-b border-line px-4 pb-3 pt-3">
        <div className="flex items-center gap-1">
          <h2 className="flex-1 truncate text-[20px] font-bold leading-7">{title}</h2>
          {children}
          {close}
        </div>
        <p className="mt-0.5 text-[14px] leading-5 text-muted">{subtitle}</p>
      </header>
    );
  }
  return (
    <header className="flex h-12 shrink-0 items-center gap-1 border-b border-line px-3">
      <span className="flex-1 truncate text-[15px] font-semibold">{title}</span>
      {children}
      {close}
    </header>
  );
}
