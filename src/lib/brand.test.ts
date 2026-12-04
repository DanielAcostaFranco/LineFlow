import { describe, expect, it } from 'vitest';
import { brandColorProblem, brandStyle, contrastWithWhite, DEFAULT_BRAND_COLOR } from './brand.ts';

describe('brand color', () => {
  it('accepts dark colors and the LineFlow default', () => {
    expect(brandColorProblem(DEFAULT_BRAND_COLOR)).toBeNull();
    expect(brandColorProblem('#1a4fa0')).toBeNull();
    expect(brandColorProblem('#000000')).toBeNull();
  });

  it('rejects colors too light for white text', () => {
    expect(brandColorProblem('#ffd400')).toMatch(/too light/);
    expect(brandColorProblem('#ffffff')).toMatch(/too light/);
  });

  it('rejects anything that is not a 6-digit hex color', () => {
    expect(brandColorProblem('blue')).toMatch(/#1a73e8/);
    expect(brandColorProblem('#fff')).toMatch(/#1a73e8/);
  });

  it('measures contrast like WCAG', () => {
    expect(contrastWithWhite('#000000')).toBeCloseTo(21, 0);
    expect(contrastWithWhite('#ffffff')).toBeCloseTo(1, 5);
  });

  it('only builds a style for valid colors', () => {
    expect(brandStyle('#1a4fa0')).toContain('--color-action: #1a4fa0');
    expect(brandStyle('#ffff00')).toBeUndefined();
    expect(brandStyle(null)).toBeUndefined();
  });
});
