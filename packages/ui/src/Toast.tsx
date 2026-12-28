import type { JSX } from 'react';
import { useTerminal } from './state/store';
import { cn } from './utils';

/** Latest notice, announced politely and shown for a few seconds. */
export function Toast(): JSX.Element {
  const toast = useTerminal((s) => s.toast);
  const compact = useTerminal((s) => s.compact);
  return (
    <div aria-live="polite" className={cn('pointer-events-none fixed right-4 z-[80] max-w-[calc(100vw-32px)]', compact ? 'bottom-28' : 'bottom-12')}>
      {toast && (
        <div
          role="status"
          data-testid="toast"
          className={cn('rounded-md border bg-raised px-3 py-2 text-[15px] shadow-lg', toast.kind === 'error' ? 'border-down' : toast.kind === 'success' ? 'border-up' : 'border-line')}
        >
          {toast.text}
        </div>
      )}
    </div>
  );
}
