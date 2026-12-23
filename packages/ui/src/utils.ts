import { clsx } from 'clsx';

export const cn = clsx;

/** Up/Down (and Home/End) move focus through the menu items inside the element that handles the event. */
export function moveMenuFocus(e: { key: string; currentTarget: HTMLElement; preventDefault(): void }): void {
  if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
  const typing = document.activeElement instanceof HTMLInputElement;
  if (typing && (e.key === 'Home' || e.key === 'End')) return;
  const items = [...e.currentTarget.querySelectorAll<HTMLElement>('[role="menuitem"]')];
  if (!items.length) return;
  e.preventDefault();
  const at = items.indexOf(document.activeElement as HTMLElement);
  const to = e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : e.key === 'ArrowDown' ? Math.min(items.length - 1, at + 1) : Math.max(0, at - 1);
  items[to]!.focus();
}

/** Shortcut text formatted for the platform (Ctrl vs ⌘). */
export function shortcutLabel(s: string): string {
  const mac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
  return mac ? s.replace(/Ctrl\+/g, '⌘').replace(/Alt\+/g, '⌥').replace(/Shift\+/g, '⇧') : s;
}
