/** Colour helpers that keep text readable whatever accent or theme is chosen (WCAG 2 contrast). */
type Rgb = [number, number, number];

const parse = (h: string): Rgb => {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const format = (c: Rgb): string => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');

/** Blend `amount` (0..1) of `over` into `base`. */
export function blend(base: string, over: string, amount: number): string {
  const a = parse(base);
  const b = parse(over);
  return format([a[0] + (b[0] - a[0]) * amount, a[1] + (b[1] - a[1]) * amount, a[2] + (b[2] - a[2]) * amount]);
}

const luminance = (h: string): number => {
  const [r, g, b] = parse(h).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }) as Rgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** WCAG contrast ratio of two `#rrggbb` colours (1..21). */
export function contrast(a: string, b: string): number {
  const x = luminance(a);
  const y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

const AA = 4.5;
/** Selected rows and toggles sit on a tint of the accent this strong (`bg-accent/15`, hover `/20`). */
const TINT = 0.2;

/** The accent as a text colour: nudged away from the surface until it reads on both the surface and its own tint. */
export function accentInk(accent: string, surface: string): string {
  const tint = blend(surface, accent, TINT);
  const target = luminance(surface) > 0.5 ? '#000000' : '#ffffff';
  for (let k = 0; k < 1; k += 0.05) {
    const c = blend(accent, target, k);
    if (contrast(c, surface) >= AA && contrast(c, tint) >= AA) return c;
  }
  return target;
}

/** Text on an accent fill: white when it is readable, otherwise whichever of white and near-black reads better. */
export function textOn(fill: string): string {
  const white = contrast(fill, '#ffffff');
  if (white >= AA) return '#FFFFFF';
  return contrast(fill, '#0a0d12') > white ? '#0A0D12' : '#FFFFFF';
}
