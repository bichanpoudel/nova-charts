import tokens from './tokens.json';

export type ThemeMode = 'dark' | 'light';
export type DesignTokens = typeof tokens;
export type UiPalette = DesignTokens['themes']['dark']['ui'];

/** Everything the canvas engine needs to paint. Derived from `tokens.json`. */
export interface ChartTheme {
  readonly name: string;
  readonly mode: ThemeMode;
  readonly background: string;
  readonly grid: string;
  readonly text: string;
  readonly textStrong: string;
  readonly axisBorder: string;
  readonly crosshair: string;
  readonly crosshairLabelBg: string;
  readonly crosshairLabelText: string;
  readonly up: string;
  readonly down: string;
  readonly neutral: string;
  readonly line: string;
  readonly areaTop: string;
  readonly areaBottom: string;
  readonly baselineTopFill: string;
  readonly baselineBottomFill: string;
  readonly volumeUp: string;
  readonly volumeDown: string;
  readonly sessionBreak: string;
  /** Background of shaded bars (e.g. extended hours). */
  readonly sessionShade: string;
  readonly paneSeparator: string;
  readonly paneSeparatorHover: string;
  readonly labelText: string;
  readonly prevClose: string;
  readonly fontFamily: string;
  readonly monoFontFamily: string;
  readonly fontSize: number;
  readonly legendFontSize: number;
  readonly radius: number;
  /** UI palette, for hosts that want to style DOM around the chart from the same tokens. */
  readonly ui: UiPalette;
}

function fromTokens(mode: ThemeMode): ChartTheme {
  const t = tokens.themes[mode];
  return {
    name: mode,
    mode,
    ...t.chart,
    fontFamily: tokens.font.family,
    monoFontFamily: tokens.font.mono,
    fontSize: tokens.font.size,
    legendFontSize: tokens.font.sizeMd,
    radius: tokens.radius.sm,
    ui: t.ui,
  };
}

export const darkTheme: ChartTheme = fromTokens('dark');
export const lightTheme: ChartTheme = fromTokens('light');
export const designTokens: DesignTokens = tokens;

/** Create a custom theme by overriding any subset of a base theme. */
export function createTheme(
  base: ChartTheme,
  overrides: Partial<Omit<ChartTheme, 'ui'>> & { ui?: Partial<UiPalette> },
): ChartTheme {
  return { ...base, ...overrides, ui: { ...base.ui, ...(overrides.ui ?? {}) } };
}

export function resolveTheme(theme: ChartTheme | ThemeMode | undefined): ChartTheme {
  if (theme === undefined || theme === 'dark') return darkTheme;
  if (theme === 'light') return lightTheme;
  return theme;
}
