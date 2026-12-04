// A company's brand color for its customer pages (join and ticket).
// Buttons put white text on the brand color, so it must be dark enough to read.

export const DEFAULT_BRAND_COLOR = '#244e3b';
const HEX = /^#[0-9a-f]{6}$/i;

function luminance(hex: string) {
  const channel = (i: number) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

/** WCAG contrast ratio of white text on this color. */
export function contrastWithWhite(hex: string) {
  return 1.05 / (luminance(hex) + 0.05);
}

/** Null when the color is fine, otherwise what's wrong with it. */
export function brandColorProblem(value: string): string | null {
  if (!HEX.test(value)) return 'Use a color like #1a73e8.';
  if (contrastWithWhite(value) < 4.5) return 'That color is too light for white text on buttons. Pick a darker shade.';
  return null;
}

/** CSS variables that re-color the page (buttons, borders, highlights) with the brand color. */
export function brandStyle(color: string | null | undefined) {
  if (!color || brandColorProblem(color)) return undefined;
  // Text and borders take a hint of the color too, so nothing stays LineFlow green.
  return [
    `--color-action: ${color}`,
    `--color-sage: color-mix(in srgb, ${color} 10%, white)`,
    `--color-ink: color-mix(in srgb, ${color} 30%, #161a18)`,
    `--color-line: color-mix(in srgb, ${color} 14%, #e1e4e2)`
  ].join('; ');
}
