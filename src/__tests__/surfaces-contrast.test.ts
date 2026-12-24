import { Colors } from '@/constants/theme';

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const luminance = (c: number[]) => {
  const [r, g, b] = c
    .map((v) => v / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a: number[], b: number[]) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
/** The page where a poster of this grey colours it (`Ambient`). */
const page = (veil: string, poster: number) => {
  const [r, g, b, a] = veil.match(/[\d.]+/g)!.map(Number);
  return [r, g, b].map((v) => v * a + poster * (1 - a));
};

// Search's field once had the very colour of the page behind it.
it('on the light theme a control is darker than the page, whatever the poster', () => {
  const { veil, backgroundElement, backgroundSelected } = Colors.light;
  for (const poster of [0, 64, 128, 255]) {
    expect(luminance(rgb(backgroundElement))).toBeLessThan(luminance(page(veil, poster)));
    expect(ratio(rgb(backgroundSelected), page(veil, poster))).toBeGreaterThan(1.1);
  }
});

it.each(['light', 'dark'] as const)('text stays readable on every surface: %s', (scheme) => {
  const c = Colors[scheme];
  for (const text of [c.text, c.textSecondary, c.tint, c.glow, c.danger])
    for (const surface of [c.background, c.backgroundElement, c.backgroundSelected])
      expect(ratio(rgb(text), rgb(surface))).toBeGreaterThanOrEqual(4.5);
});
