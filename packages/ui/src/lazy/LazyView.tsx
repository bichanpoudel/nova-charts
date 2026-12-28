import { Component, Suspense, useEffect, useLayoutEffect, useRef, useState, type ErrorInfo, type MutableRefObject, type ReactNode, type JSX } from 'react';
import { PartLoadError, type LazyPart } from './part';
import { deliverTyped, pendingKey } from './type-ahead';

interface BoundaryProps {
  name: string;
  /** Dialogs report over the page and can be dismissed; panels report in place. */
  floating: boolean;
  open: boolean;
  onRetry(): void;
  onClose?(): void;
  children: ReactNode;
}

/** Catches a part that failed to download (and, for dialogs, one that crashed) and offers to try again. */
class PartBoundary extends Component<BoundaryProps, { error: Error | null }> {
  override state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error): { error: Error } {
    return { error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.warn(`${this.props.name} failed`, error, info.componentStack);
  }

  override componentDidUpdate(prev: BoundaryProps): void {
    // Dismissed or opened again: a fresh attempt. The download may also fail after the dialog was closed.
    if (prev.open !== this.props.open && this.state.error) this.retry();
  }

  private readonly retry = (): void => {
    this.props.onRetry();
    this.setState({ error: null });
  };

  override render(): ReactNode {
    const { error } = this.state;
    const { name, floating, open, onClose } = this.props;
    if (!error) return this.props.children;
    const download = error instanceof PartLoadError;
    // A crash inside a panel belongs to the boundary around that panel.
    if (!floating && !download) throw error;
    if (!open) return null;
    const btn = 'h-9 rounded-md border border-line px-3 hover:bg-hover';
    return (
      <div
        role="alert"
        className={floating ? 'fixed left-1/2 top-[12vh] z-[61] flex w-[min(420px,calc(100vw-24px))] -translate-x-1/2 flex-col items-center gap-2 rounded-md border border-line bg-raised p-6 text-center shadow-lg' : 'flex min-h-0 flex-1 flex-col items-center justify-center gap-2 bg-surface p-6 text-center'}
        onKeyDown={(e) => {
          if (e.key !== 'Escape') return;
          e.stopPropagation();
          onClose?.();
        }}
        data-testid="part-error"
      >
        <div className="font-semibold">{download ? `${name} did not load` : `${name} stopped working`}</div>
        <div className="max-w-sm break-words text-[14px] text-muted">{error.message}</div>
        <div className="mt-1 flex gap-2">
          <button type="button" autoFocus={floating} className={btn} onClick={this.retry} data-testid="part-retry">
            Try again
          </button>
          {onClose && (
            <button type="button" className={btn} onClick={onClose}>
              Close
            </button>
          )}
        </div>
      </div>
    );
  }
}

/** Part shown in place (panel, toolbar). It is rendered only by its parent, so it is always "open". */
export function LazyPanel<P extends object>({ part, name, fallback = null, floating = false, onClose, with: props }: { part: LazyPart<P>; name: string; fallback?: ReactNode; /** Report problems over the page (for parts with no box of their own). */ floating?: boolean; onClose?: () => void; with: P }): JSX.Element {
  const [, again] = useState(0);
  const View = part.View;
  return (
    <PartBoundary
      name={name}
      floating={floating}
      open
      onRetry={() => {
        part.retry();
        again((n) => n + 1);
      }}
      {...(onClose ? { onClose } : {})}
    >
      <Suspense fallback={fallback}>
        <View {...props} />
      </Suspense>
    </PartBoundary>
  );
}

/** Stands in for a dialog whose code is on its way: holds the keyboard as the dialog would. */
function PendingDialog({ name, typed, onType, onClose }: { name: string; typed: MutableRefObject<string>; onType?: (edit: (text: string) => string) => void; onClose: () => void }): JSX.Element | null {
  const [slow, setSlow] = useState(false);
  const latest = useRef({ onType, onClose });
  useLayoutEffect(() => {
    latest.current = { onType, onClose };
  });
  useLayoutEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const k = pendingKey({ key: e.key, ctrlKey: e.ctrlKey, metaKey: e.metaKey, altGraph: e.getModifierState('AltGraph') });
      if (k.kind === 'toggle') return;
      e.stopImmediatePropagation();
      if (k.kind === 'ignore') return;
      e.preventDefault();
      if (k.kind === 'close') latest.current.onClose();
      else if (k.kind !== 'block') {
        const edit = (text: string): string => (k.kind === 'text' ? text + k.text : text.slice(0, -1));
        if (latest.current.onType) latest.current.onType(edit);
        else typed.current = edit(typed.current);
      }
    };
    window.addEventListener('keydown', onKey, true);
    const t = setTimeout(() => setSlow(true), 400);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      clearTimeout(t);
    };
  }, [typed]);
  if (!slow) return null;
  return (
    <div role="status" className="fixed left-1/2 top-[12vh] z-[61] -translate-x-1/2 rounded-md border border-line bg-raised px-4 py-3 shadow-lg" data-testid="part-loading">
      Loading {name.toLowerCase()}…
    </div>
  );
}

/** Runs when the dialog has replaced its stand-in: hands over what was typed meanwhile. */
function DeliverTyped({ typed }: { typed: MutableRefObject<string> }): null {
  useEffect(() => deliverTyped(typed), [typed]);
  return null;
}

/**
 * A dialog whose code is downloaded on first use. Nothing is mounted until it first opens; after
 * that it stays mounted, so it keeps its state and closing animation like any other dialog.
 */
export function LazyDialog<P extends object>({
  part,
  name,
  open,
  onClose,
  onType,
  with: props,
}: {
  part: LazyPart<P>;
  name: string;
  open: boolean;
  onClose: () => void;
  /** Receives what is typed while loading, as an edit. Without it the text goes to the field the dialog focuses. */
  onType?: (edit: (text: string) => string) => void;
  with: P;
}): JSX.Element | null {
  const [mounted, setMounted] = useState(open);
  const [, again] = useState(0);
  const typed = useRef('');
  useEffect(() => {
    if (!open) typed.current = '';
  }, [open]);
  if (open && !mounted) setMounted(true);
  if (!mounted) return null;
  const View = part.View;
  return (
    <PartBoundary
      name={name}
      floating
      open={open}
      onClose={onClose}
      onRetry={() => {
        part.retry();
        again((n) => n + 1);
      }}
    >
      <Suspense fallback={open ? <PendingDialog name={name} typed={typed} onClose={onClose} {...(onType ? { onType } : {})} /> : null}>
        <View {...props} />
        <DeliverTyped typed={typed} />
      </Suspense>
    </PartBoundary>
  );
}
