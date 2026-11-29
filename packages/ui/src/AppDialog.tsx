import { useEffect, useRef, useState, type FormEvent } from 'react';
import { cn, Modal } from './primitives';

/**
 * In-app replacements for window.prompt / window.confirm: styled like the rest of the
 * terminal, keyboard friendly, and never blocked by the browser.
 */
interface Req {
  kind: 'prompt' | 'confirm';
  title: string;
  message?: string;
  value?: string;
  okLabel?: string;
  danger?: boolean;
  resolve: (v: string | boolean | null) => void;
}

let push: ((r: Req) => void) | null = null;
const queue: Req[] = [];

function request(r: Omit<Req, 'resolve'>): Promise<string | boolean | null> {
  return new Promise((resolve) => {
    const req = { ...r, resolve };
    if (push) push(req);
    else queue.push(req);
  });
}

/** Ask for a line of text. Resolves to null when cancelled. */
export async function askText(title: string, value = '', opts: { message?: string; okLabel?: string } = {}): Promise<string | null> {
  const v = await request({ kind: 'prompt', title, value, ...opts });
  return typeof v === 'string' ? v : null;
}

/** Ask for confirmation. */
export async function askConfirm(title: string, message?: string, opts: { okLabel?: string; danger?: boolean } = {}): Promise<boolean> {
  return (await request({ kind: 'confirm', title, ...(message ? { message } : {}), ...opts })) === true;
}

export function AppDialogHost(): JSX.Element {
  const [req, setReq] = useState<Req | null>(null);
  const [text, setText] = useState('');
  const input = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    push = (r) => {
      setReq(r);
      setText(r.value ?? '');
    };
    const first = queue.shift();
    if (first) push(first);
    return () => {
      push = null;
    };
  }, []);
  const close = (v: string | boolean | null): void => {
    req?.resolve(v);
    const next = queue.shift();
    setReq(next ?? null);
    if (next) setText(next.value ?? '');
  };
  const submit = (e: FormEvent): void => {
    e.preventDefault();
    if (!req) return;
    if (req.kind === 'prompt') {
      const t = text.trim();
      if (!t) return input.current?.focus();
      close(t);
    } else close(true);
  };
  return (
    <Modal open={!!req} onOpenChange={(o) => !o && close(req?.kind === 'confirm' ? false : null)} title={req?.title ?? ''}>
      <form onSubmit={submit} className="flex w-[min(440px,calc(100vw-32px))] flex-col gap-3 p-5" data-testid="app-dialog">
        {req?.message && <p className="text-muted">{req.message}</p>}
        {req?.kind === 'prompt' && (
          <input
            ref={input}
            autoFocus
            maxLength={120}
            className="nv-input h-10 w-full text-[15px]"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onFocus={(e) => e.currentTarget.select()}
            aria-label={req.title}
            data-testid="app-dialog-input"
          />
        )}
        <div className="mt-1 flex justify-end gap-2">
          <button type="button" className="h-10 rounded-md border border-line px-4 hover:bg-hover" onClick={() => close(req?.kind === 'confirm' ? false : null)}>
            Cancel
          </button>
          <button
            type="submit"
            autoFocus={req?.kind === 'confirm'}
            className={cn('h-10 rounded-md px-5 font-medium', req?.danger ? 'bg-down text-white hover:bg-down/90' : 'bg-accent text-accent-fg hover:bg-accent-hover')}
            data-testid="app-dialog-ok"
          >
            {req?.okLabel ?? (req?.kind === 'confirm' ? 'Confirm' : 'Save')}
          </button>
        </div>
      </form>
    </Modal>
  );
}
