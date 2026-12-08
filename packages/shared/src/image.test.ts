import { describe, expect, it } from 'vitest';
import { MAX_IMAGE_EDGE, shrinkPlan } from './image';

describe('shrinkPlan', () => {
  it('leaves an image that already fits alone', () => {
    expect(shrinkPlan(1600, 900, 'image/jpeg', 'a.jpg')).toBeNull();
    expect(shrinkPlan(800, 1600, 'image/png', 'a.png')).toBeNull();
    expect(shrinkPlan(1200, 1200, 'image/webp', 'a.webp')).toBeNull();
  });

  it('scales the longest edge down to the limit, keeping the aspect ratio', () => {
    expect(shrinkPlan(4032, 3024, 'image/jpeg', 'IMG_1.JPG')).toEqual({
      width: 1600,
      height: 1200,
      mimeType: 'image/jpeg',
      fileName: 'IMG_1.jpg',
    });
    const tall = shrinkPlan(3000, 9000, 'image/jpeg', 'scan.jpeg')!;
    expect(tall.height).toBe(MAX_IMAGE_EDGE);
    expect(tall.width).toBe(533);
  });

  it('keeps PNG as PNG and turns WebP into JPEG', () => {
    expect(shrinkPlan(3200, 2000, 'image/png', 'shot.png')).toMatchObject({ mimeType: 'image/png', fileName: 'shot.png' });
    expect(shrinkPlan(3200, 2000, 'image/webp', 'pic.webp')).toMatchObject({ mimeType: 'image/jpeg', fileName: 'pic.jpg' });
  });

  it('always converts HEIC/HEIF to JPEG, even when small', () => {
    expect(shrinkPlan(1000, 750, 'image/heic', 'IMG_2.HEIC')).toEqual({
      width: 1000,
      height: 750,
      mimeType: 'image/jpeg',
      fileName: 'IMG_2.jpg',
    });
    expect(shrinkPlan(4000, 3000, ' Image/HEIF ', 'x.heif')).toMatchObject({ width: 1600, mimeType: 'image/jpeg' });
  });

  it('never touches a GIF, which may be animated', () => {
    expect(shrinkPlan(4000, 3000, 'image/gif', 'big.gif')).toBeNull();
  });

  it('refuses unknown sizes and keeps a sensible name', () => {
    expect(shrinkPlan(0, 100, 'image/jpeg', 'a.jpg')).toBeNull();
    expect(shrinkPlan(NaN, 100, 'image/jpeg', 'a.jpg')).toBeNull();
    expect(shrinkPlan(5000, 10, 'image/jpeg', 'noext')).toMatchObject({ width: 1600, height: 3, fileName: 'noext.jpg' });
    expect(shrinkPlan(5000, 1, 'image/jpeg', '.jpg')).toMatchObject({ height: 1, fileName: 'photo.jpg' });
  });
});
