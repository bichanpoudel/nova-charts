import { connectDialogHost, nextDialogRequest, type Req } from './app-dialog-api';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Modal } from './primitives';
import { cn } from './utils';

export function AppDialogHost(): JSX.Element {
  const [req, setReq] = useState<Req | null>(null);
  const [text, setText] = useState('');
  const input = useRef<HTMLInputElement | null>(null);
  useEffect(
    () =>
      connectDialogHost((r) => {
        setReq(r);
        setText(r.value ?? '');
      }),
    [],
  );
  const close = (v: string | boolean | null): void => {
    req?.resolve(v);
    const next = nextDialogRequest();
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
    <Modal open={!!req} onOpenChange={(o) => !o && close(req?.kind === 'confirm' ? false : null)} title={req?.title ?? ''} className="w-[min(460px,calc(100vw-24px))]">
      <form onSubmit={submit} className="flex w-full flex-col gap-3 p-5" data-testid="app-dialog">
        {req?.message && <p className="text-muted">{req.message}</p>}
        {req?.kind === 'prompt' && req.label && (
          <label htmlFor="nv-app-dialog-input" className="-mb-1.5 text-[14px] text-muted">
            {req.label}
          </label>
        )}
        {req?.kind === 'prompt' && (
          <input
            id="nv-app-dialog-input"
            ref={input}
            autoFocus
            maxLength={120}
            className="nv-input h-10 w-full text-[16px]"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onFocus={(e) => e.currentTarget.select()}
            aria-label={req.label ?? req.title}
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
            className={cn('h-10 rounded-md px-5 font-medium', req?.danger ? 'bg-down text-bg hover:bg-down/90' : 'bg-accent text-accent-fg hover:bg-accent-hover')}
            data-testid="app-dialog-ok"
          >
            {req?.okLabel ?? (req?.kind === 'confirm' ? 'Confirm' : 'Save')}
          </button>
        </div>
      </form>
    </Modal>
  );
}
