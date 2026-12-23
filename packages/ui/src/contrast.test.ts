import { designTokens, type ThemeMode } from '@nova-charts/core';
import { describe, expect, it } from 'vitest';
import { COLOR_THEMES, accentFor } from './color-themes';
import { accentInk, blend, contrast, textOn } from './contrast';

describe('readable accents', () => {
  it('contrast matches the WCAG reference values', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(contrast('#777777', '#ffffff')).toBeCloseTo(4.48, 2);
  });

  for (const mode of ['dark', 'light'] as ThemeMode[]) {
    const ui = designTokens.themes[mode].ui;
    it(`${mode}: accent text and button labels reach 4.5:1 in every colour theme`, () => {
      for (const t of COLOR_THEMES) {
        const accent = accentFor(mode, t.id) ?? ui.accent;
        const ink = accentInk(accent, ui.surface);
        expect(contrast(ink, ui.surface), `${t.id} on surface`).toBeGreaterThanOrEqual(4.5);
        expect(contrast(ink, blend(ui.surface, accent, 0.2)), `${t.id} on its tint`).toBeGreaterThanOrEqual(4.5);
        expect(contrast(textOn(accent), accent), `${t.id} button`).toBeGreaterThanOrEqual(4.5);
      }
    });
    it(`${mode}: up, down and muted text reach 4.5:1 on panels`, () => {
      for (const k of ['success', 'danger', 'textMuted'] as const) expect(contrast(ui[k], ui.surface), k).toBeGreaterThanOrEqual(4.5);
    });
  }
});
