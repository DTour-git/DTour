'use client';

import { IMAGE_QUALITY, shrinkPlan, uploadImage } from '@dtour/shared';

/**
 * Scales a photo down to MAX_IMAGE_EDGE and re-encodes it (which also drops EXIF data such as GPS
 * position). Returns the original when it already fits, is a GIF, or the browser can't decode it
 * (Chrome and Firefox can't read HEIC): uploadImage() then decides whether it may go up as it is.
 */
export async function shrinkImage(file: File): Promise<File> {
  let bitmap: ImageBitmap | undefined;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const plan = shrinkPlan(bitmap.width, bitmap.height, file.type, file.name);
    if (!plan) return file;
    const canvas = document.createElement('canvas');
    canvas.width = plan.width;
    canvas.height = plan.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    if (plan.mimeType === 'image/jpeg') {
      // JPEG has no transparency: paint a transparent WebP onto white, not black.
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, plan.width, plan.height);
    }
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap, 0, 0, plan.width, plan.height);
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, plan.mimeType, IMAGE_QUALITY));
    if (!blob || blob.type !== plan.mimeType) return file;
    // A HEIC is converted whatever the size, so other browsers can show it; otherwise keep the smaller.
    const heic = /^image\/hei[cf]$/i.test(file.type);
    if (!heic && blob.size >= file.size) return file;
    return new File([blob], plan.fileName, { type: plan.mimeType });
  } catch {
    return file;
  } finally {
    bitmap?.close();
  }
}

/** Shrinks a photo, then uploads it to the media bucket; returns its public URL. */
export async function uploadPhoto(sb: Parameters<typeof uploadImage>[0], userId: string, file: File) {
  const photo = await shrinkImage(file);
  return uploadImage(sb, userId, photo, photo.name, photo.type);
}
