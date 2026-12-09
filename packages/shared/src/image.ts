// Photos are shrunk on the device before upload: a phone camera's 4000 px, 5 MB original is shown at
// most ~900 px wide on DTour, so sending it costs the uploader's data and every reader's.

/** The longest edge, in pixels, of an uploaded photo. */
export const MAX_IMAGE_EDGE = 1600;
/** JPEG quality used when a photo is re-encoded. */
export const IMAGE_QUALITY = 0.82;

export type ShrinkPlan = {
  width: number;
  height: number;
  /** What to encode it as: PNG stays PNG (it may be transparent), everything else becomes JPEG. */
  mimeType: 'image/png' | 'image/jpeg';
  fileName: string;
};

/**
 * How to re-encode an image before upload, or null to send it as it is.
 * Images over MAX_IMAGE_EDGE are scaled down, keeping the aspect ratio. HEIC/HEIF is always turned into
 * JPEG, since most browsers can't show it. GIFs are left alone, as re-encoding would drop the animation.
 */
export function shrinkPlan(
  width: number,
  height: number,
  mimeType: string,
  fileName: string,
  /** Re-encode even when it fits (to drop a GPS position, see jpegHasGps). */
  force = false,
): ShrinkPlan | null {
  const type = mimeType.trim().toLowerCase();
  if (type === 'image/gif' || !(width > 0) || !(height > 0)) return null;
  const heic = type === 'image/heic' || type === 'image/heif';
  const longest = Math.max(width, height);
  if (longest <= MAX_IMAGE_EDGE && !heic && !force) return null;
  const scale = Math.min(1, MAX_IMAGE_EDGE / longest);
  const out = type === 'image/png' ? 'image/png' : 'image/jpeg';
  const base = fileName.replace(/\.[^./\\]*$/, '') || 'photo';
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
    mimeType: out,
    fileName: `${base}.${out === 'image/png' ? 'png' : 'jpg'}`,
  };
}

/**
 * True when a JPEG carries a GPS position in its EXIF data (the IFD0 GPSInfo tag, 0x8825), the one
 * piece of camera metadata that says where the uploader was. Photos that need no shrinking are
 * re-encoded only when this is true, so the rest keep their full quality.
 */
export function jpegHasGps(bytes: Uint8Array): boolean {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return false;
  let i = 2;
  while (i + 4 <= bytes.length && bytes[i] === 0xff) {
    const marker = bytes[i + 1];
    if (marker === 0xda || marker === 0xd9) return false; // image data starts: no more metadata
    const len = (bytes[i + 2] << 8) | bytes[i + 3];
    if (len < 2) return false;
    const start = i + 4;
    if (marker === 0xe1 && hasGpsTag(bytes.subarray(start, Math.min(bytes.length, i + 2 + len)))) return true;
    i += 2 + len;
  }
  return false;
}

/** Looks for the GPSInfo tag in an APP1 segment's EXIF block ("Exif\0\0" + a TIFF header + IFD0). */
function hasGpsTag(seg: Uint8Array): boolean {
  const exif = [0x45, 0x78, 0x69, 0x66, 0, 0];
  if (seg.length < 14 || exif.some((b, k) => seg[k] !== b)) return false;
  const tiff = seg.subarray(6);
  const little = tiff[0] === 0x49 && tiff[1] === 0x49;
  if (!little && !(tiff[0] === 0x4d && tiff[1] === 0x4d)) return false;
  const u16 = (o: number) => (little ? tiff[o] | (tiff[o + 1] << 8) : (tiff[o] << 8) | tiff[o + 1]);
  const u32 = (o: number) => (little ? u16(o) + u16(o + 2) * 0x10000 : u16(o) * 0x10000 + u16(o + 2));
  const ifd = u32(4);
  if (ifd + 2 > tiff.length) return false;
  const count = u16(ifd);
  for (let e = 0; e < count; e++) {
    const at = ifd + 2 + e * 12;
    if (at + 2 > tiff.length) return false;
    if (u16(at) === 0x8825) return true;
  }
  return false;
}
