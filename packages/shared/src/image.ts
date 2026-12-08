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
export function shrinkPlan(width: number, height: number, mimeType: string, fileName: string): ShrinkPlan | null {
  const type = mimeType.trim().toLowerCase();
  if (type === 'image/gif' || !(width > 0) || !(height > 0)) return null;
  const heic = type === 'image/heic' || type === 'image/heif';
  const longest = Math.max(width, height);
  if (longest <= MAX_IMAGE_EDGE && !heic) return null;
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
