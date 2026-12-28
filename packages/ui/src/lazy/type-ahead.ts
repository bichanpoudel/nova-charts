/** Text fields that accept typed characters (not dates, numbers or checkboxes). */
function textField(): HTMLInputElement | null {
  const el = document.activeElement;
  return el instanceof HTMLInputElement && /^(text|search)$/.test(el.type) && el.closest('[role="dialog"]') ? el : null;
}

/**
 * Put text typed before a dialog existed into its focused field, ahead of anything typed since.
 * Waits a few frames for the dialog to take focus, and empties `typed` once delivered.
 * Returns a cancel function.
 */
export function deliverTyped(typed: { current: string }): () => void {
  let raf = 0;
  let tries = 30;
  const attempt = (): void => {
    const text = typed.current;
    if (!text) return;
    const el = textField();
    if (!el) {
      if (tries-- > 0) raf = requestAnimationFrame(attempt);
      return;
    }
    typed.current = '';
    // The native setter: React ignores an input event when its own setter already recorded the value.
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(el, text + el.value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.setSelectionRange(el.value.length, el.value.length);
  };
  attempt();
  return () => cancelAnimationFrame(raf);
}

/** What a key press means to a dialog that is still loading. */
export function pendingKey(e: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey'> & { altGraph: boolean }): { kind: 'text'; text: string } | { kind: 'erase' | 'close' | 'block' | 'toggle' | 'ignore' } {
  if ((e.ctrlKey || e.metaKey) && !e.altGraph) return { kind: /^[ki]$/i.test(e.key) ? 'toggle' : 'ignore' };
  if (e.key === 'Escape') return { kind: 'close' };
  if (e.key === 'Backspace') return { kind: 'erase' };
  if ([...e.key].length === 1) return { kind: 'text', text: e.key };
  return { kind: e.key === 'Enter' ? 'block' : 'ignore' };
}
