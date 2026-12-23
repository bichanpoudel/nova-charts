import { designTokens, type ThemeMode } from '@nova-charts/core';
import { accentInk, blend, textOn } from './contrast';

export type ColorThemeId = 'violet' | 'mono' | 'blue' | 'teal' | 'green' | 'amber' | 'orange' | 'rose';

export interface ColorTheme {
  id: ColorThemeId;
  label: string;
  /** Accent for dark and light mode; `null` keeps the built-in palette. */
  dark: string | null;
  light: string | null;
}

/** Accent colour themes: the accent drives buttons, selection, focus rings and the line/area series. */
export const COLOR_THEMES: readonly ColorTheme[] = [
  { id: 'violet', label: 'Violet', dark: null, light: null },
  { id: 'mono', label: 'Black and white', dark: '#E6EAF2', light: '#131722' },
  { id: 'blue', label: 'Blue', dark: '#4C8DFF', light: '#1F6FEB' },
  { id: 'teal', label: 'Teal', dark: '#19C3B1', light: '#0E9F8F' },
  { id: 'green', label: 'Green', dark: '#3FCB6F', light: '#1A9E4B' },
  { id: 'amber', label: 'Amber', dark: '#F5A623', light: '#C77700' },
  { id: 'orange', label: 'Orange', dark: '#FF7A45', light: '#E5611F' },
  { id: 'rose', label: 'Rose', dark: '#FF5C8A', light: '#E5336A' },
];

export const accentFor = (mode: ThemeMode, id: ColorThemeId | undefined): string | null => {
  const t = COLOR_THEMES.find((x) => x.id === id);
  return t ? t[mode] : null;
};

/** Override the accent variables on top of the base theme (call after `applyUiTokens`). */
export function applyColorTheme(mode: ThemeMode, id: ColorThemeId | undefined, root: HTMLElement = document.documentElement): void {
  const accent = accentFor(mode, id);
  // The base values were just written by `applyUiTokens`, so the default theme needs no override.
  if (!accent) return;
  root.style.setProperty('--nv-accent', accent);
  root.style.setProperty('--nv-accent-hover', blend(accent, mode === 'dark' ? '#ffffff' : '#000000', mode === 'dark' ? 0.15 : 0.12));
  root.style.setProperty('--nv-accent-text', textOn(accent));
  root.style.setProperty('--nv-accent-ink', accentInk(accent, designTokens.themes[mode].ui.surface));
  root.style.setProperty('--nv-focus', blend(accent, mode === 'dark' ? '#ffffff' : '#000000', mode === 'dark' ? 0.3 : 0.2));
}
