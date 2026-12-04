import { clsx } from 'clsx';

export const cn = clsx;

/** Shortcut text formatted for the platform (Ctrl vs ⌘). */
export function shortcutLabel(s: string): string {
  const mac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
  return mac ? s.replace(/Ctrl\+/g, '⌘').replace(/Alt\+/g, '⌥').replace(/Shift\+/g, '⇧') : s;
}
