/**
 * Tailwind v3 preset for @nova-charts/ui. Every colour, font and radius points
 * at CSS custom properties published by applyUiTokens() from
 * packages/core/src/theme/tokens.json, so a rebrand is a JSON edit.
 * `<alpha-value>` keeps opacity modifiers (bg-surface/80) working.
 */
const token = (name) => `color-mix(in srgb, var(--nv-${name}) calc(<alpha-value> * 100%), transparent)`;

/** @type {import('tailwindcss').Config} */
export default {
  theme: {
    extend: {
      colors: {
        bg: token('bg'),
        surface: token('surface'),
        raised: token('surface-raised'),
        hover: token('surface-hover'),
        line: token('border'),
        fg: token('text'),
        muted: token('text-muted'),
        accent: token('accent'),
        'accent-hover': token('accent-hover'),
        'accent-fg': token('accent-text'),
        focus: token('focus'),
        up: token('success'),
        down: token('danger'),
        warn: token('warning'),
      },
      // `text-accent` uses the readable variant of the accent; fills and borders keep the pure one.
      textColor: { accent: 'color-mix(in srgb, var(--nv-accent-ink, var(--nv-accent)) calc(<alpha-value> * 100%), transparent)' },
      fontFamily: {
        sans: 'var(--nv-font)',
        mono: 'var(--nv-font-mono)',
      },
      borderRadius: {
        sm: 'var(--nv-radius-sm)',
        md: 'var(--nv-radius-md)',
        lg: 'var(--nv-radius-lg)',
      },
    },
  },
};
