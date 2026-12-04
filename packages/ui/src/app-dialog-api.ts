/**
 * In-app replacements for window.prompt / window.confirm: styled like the rest of the
 * terminal, keyboard friendly, and never blocked by the browser.
 */
export interface Req {
  kind: 'prompt' | 'confirm';
  title: string;
  message?: string;
  /** Label above the text field. */
  label?: string;
  value?: string;
  okLabel?: string;
  danger?: boolean;
  resolve: (v: string | boolean | null) => void;
}

let push: ((r: Req) => void) | null = null;
const queue: Req[] = [];

/** The dialog host registers itself here; returns a disconnect function. Queued requests are shown first. */
export function connectDialogHost(show: (r: Req) => void): () => void {
  push = show;
  const first = queue.shift();
  if (first) show(first);
  return () => {
    if (push === show) push = null;
  };
}

/** Next request waiting while another dialog was open. */
export function nextDialogRequest(): Req | undefined {
  return queue.shift();
}

function request(r: Omit<Req, 'resolve'>): Promise<string | boolean | null> {
  return new Promise((resolve) => {
    const req = { ...r, resolve };
    if (push) push(req);
    else queue.push(req);
  });
}

/** Ask for a line of text. Resolves to null when cancelled. */
export async function askText(title: string, value = '', opts: { message?: string; label?: string; okLabel?: string } = {}): Promise<string | null> {
  const v = await request({ kind: 'prompt', title, value, ...opts });
  return typeof v === 'string' ? v : null;
}

/** Ask for confirmation. */
export async function askConfirm(title: string, message?: string, opts: { okLabel?: string; danger?: boolean } = {}): Promise<boolean> {
  return (await request({ kind: 'confirm', title, ...(message ? { message } : {}), ...opts })) === true;
}

