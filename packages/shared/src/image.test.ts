import { describe, expect, it } from 'vitest';
import { jpegHasGps, MAX_IMAGE_EDGE, shrinkPlan } from './image';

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

  it('re-encodes a photo that fits when forced, at the same size', () => {
    expect(shrinkPlan(1200, 900, 'image/jpeg', 'IMG_3.jpeg', true)).toEqual({
      width: 1200,
      height: 900,
      mimeType: 'image/jpeg',
      fileName: 'IMG_3.jpg',
    });
    expect(shrinkPlan(1200, 900, 'image/gif', 'a.gif', true)).toBeNull();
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

describe('jpegHasGps', () => {
  // A minimal JPEG: SOI, an APP1 EXIF segment whose IFD0 lists `tags`, then the start of image data.
  const jpeg = (tags: number[], little = true) => {
    const u16 = (n: number) => (little ? [n & 0xff, n >> 8] : [n >> 8, n & 0xff]);
    const u32 = (n: number) => (little ? [...u16(n & 0xffff), ...u16(n >>> 16)] : [...u16(n >>> 16), ...u16(n & 0xffff)]);
    const tiff = [...(little ? [0x49, 0x49] : [0x4d, 0x4d]), ...u16(42), ...u32(8), ...u16(tags.length)];
    for (const t of tags) tiff.push(...u16(t), ...u16(4), ...u32(1), ...u32(0));
    tiff.push(...u32(0));
    const body = [0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff];
    const len = body.length + 2;
    return new Uint8Array([0xff, 0xd8, 0xff, 0xe1, len >> 8, len & 0xff, ...body, 0xff, 0xda, 0, 2]);
  };

  it('finds the GPS tag, in either byte order', () => {
    expect(jpegHasGps(jpeg([0x010f, 0x8825]))).toBe(true);
    expect(jpegHasGps(jpeg([0x8825, 0x0112], false))).toBe(true);
  });

  it('is false for EXIF without a position', () => {
    expect(jpegHasGps(jpeg([0x010f, 0x0112]))).toBe(false);
  });

  it('is false for JPEGs without EXIF, other files and broken data', () => {
    expect(jpegHasGps(new Uint8Array([0xff, 0xd8, 0xff, 0xda, 0, 2]))).toBe(false);
    expect(jpegHasGps(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toBe(false);
    expect(jpegHasGps(new Uint8Array([]))).toBe(false);
    expect(jpegHasGps(jpeg([0x8825]).subarray(0, 20))).toBe(false);
    const huge = jpeg([0x8825]);
    huge[19] = 0xff; // IFD0 offset far past the end
    expect(jpegHasGps(huge)).toBe(false);
  });
});
