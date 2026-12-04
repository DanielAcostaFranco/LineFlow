import { describe, expect, it } from 'vitest';
import { fitSize } from './image-resize.ts';

describe('fitSize', () => {
  it('keeps a wide logo wide', () => {
    expect(fitSize(2000, 500, 512, 256)).toEqual({ width: 512, height: 128 });
  });

  it('keeps a tall logo tall', () => {
    expect(fitSize(400, 1000, 512, 256)).toEqual({ width: 102, height: 256 });
  });

  it('fits a square logo in the height', () => {
    expect(fitSize(1024, 1024, 512, 256)).toEqual({ width: 256, height: 256 });
  });

  it('never enlarges a small logo', () => {
    expect(fitSize(120, 40, 512, 256)).toEqual({ width: 120, height: 40 });
  });
});
