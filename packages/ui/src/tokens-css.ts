import { designTokens, type ThemeMode } from '@nova-charts/core';
import { accentInk } from './contrast';

/** Publish the UI design tokens as CSS custom properties (one JSON drives DOM and canvas). */
export function applyUiTokens(mode: ThemeMode, root: HTMLElement = document.documentElement): void {
  const t = designTokens;
  const ui = t.themes[mode].ui;
  const vars: Record<string, string> = {
    '--nv-font': t.font.family,
    '--nv-font-mono': t.font.mono,
    '--nv-font-size': `${t.font.sizeMd}px`,
    '--nv-radius-sm': `${t.radius.sm}px`,
    '--nv-radius-md': `${t.radius.md}px`,
    '--nv-radius-lg': `${t.radius.lg}px`,
    '--nv-space-1': `${t.spacing['1']}px`,
    '--nv-space-2': `${t.spacing['2']}px`,
    '--nv-space-3': `${t.spacing['3']}px`,
    '--nv-motion-fast': `${t.motion.fast}ms`,
    '--nv-motion-base': `${t.motion.base}ms`,
    '--nv-easing': t.motion.easing,
  };
  for (const [k, v] of Object.entries(ui)) vars[`--nv-${k.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`)}`] = v;
  // The accent as a text colour (`text-accent`), readable on surfaces and on its own tint.
  vars['--nv-accent-ink'] = accentInk(ui.accent, ui.surface);
  for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v);
  root.dataset['theme'] = mode;
  root.style.colorScheme = mode;
}
