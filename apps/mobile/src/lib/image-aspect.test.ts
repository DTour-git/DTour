import { describe, expect, it } from 'vitest';
import { DEFAULT_IMAGE_ASPECT, imageAspect } from './image-aspect';

describe('imageAspect', () => {
  it('keeps the image its own shape', () => {
    expect(imageAspect(1600, 1200)).toBeCloseTo(4 / 3);
    expect(imageAspect(1080, 1920)).toBeCloseTo(0.5625);
    expect(imageAspect(500, 500)).toBe(1);
  });

  it('limits extreme shapes to 3:1 and 1:3', () => {
    expect(imageAspect(3000, 200)).toBe(3);
    expect(imageAspect(400, 6000)).toBeCloseTo(1 / 3);
  });

  it('falls back to 4:3 when the size is unknown', () => {
    for (const [w, h] of [
      [undefined, undefined],
      [0, 100],
      [100, 0],
      [-5, 10],
      [NaN, 10],
      [Infinity, 10],
    ] as const) {
      expect(imageAspect(w, h), `${w}x${h}`).toBe(DEFAULT_IMAGE_ASPECT);
    }
  });
});
