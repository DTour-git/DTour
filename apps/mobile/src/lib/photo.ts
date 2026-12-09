import { IMAGE_QUALITY, jpegHasGps, shrinkPlan, uploadImage } from '@dtour/shared';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import type { ImagePickerAsset } from 'expo-image-picker';
import { reportError } from './monitoring';

export type UploadablePhoto = { data: ArrayBuffer; fileName: string; mimeType: string };

/**
 * Reads a picked photo for uploadImage(), scaled down to MAX_IMAGE_EDGE and with HEIC turned into JPEG
 * (see shrinkPlan). Re-encoding also drops EXIF data, and a JPEG that fits is re-encoded anyway if it
 * carries a GPS position (jpegHasGps). If the photo can't be processed, the original goes up instead
 * and uploadImage() decides whether it may.
 */
export async function photoForUpload(asset: ImagePickerAsset, fallbackName: string): Promise<UploadablePhoto> {
  const fileName = asset.fileName ?? fallbackName;
  const mimeType = asset.mimeType ?? 'image/jpeg';
  const original = await (await fetch(asset.uri)).arrayBuffer();
  // EXIF sits in the first 64 KB of a JPEG.
  const gps = /^image\/jpe?g$/i.test(mimeType) && jpegHasGps(new Uint8Array(original, 0, Math.min(original.byteLength, 65536 + 16)));
  // The picker's size can ignore EXIF rotation, so it only decides whether to look closer.
  if (shrinkPlan(asset.width, asset.height, mimeType, fileName, gps)) {
    try {
      const image = await ImageManipulator.manipulate(asset.uri).renderAsync();
      const plan = shrinkPlan(image.width, image.height, mimeType, fileName, gps);
      if (plan) {
        const ctx = ImageManipulator.manipulate(image);
        const sized =
          plan.width !== image.width || plan.height !== image.height ? ctx.resize({ width: plan.width, height: plan.height }) : ctx;
        const saved = await (
          await sized.renderAsync()
        ).saveAsync({
          compress: IMAGE_QUALITY,
          format: plan.mimeType === 'image/png' ? SaveFormat.PNG : SaveFormat.JPEG,
        });
        return { data: await (await fetch(saved.uri)).arrayBuffer(), fileName: plan.fileName, mimeType: plan.mimeType };
      }
    } catch (e) {
      reportError(e);
    }
  }
  return { data: original, fileName, mimeType };
}

/** Shrinks a picked photo, then uploads it to the media bucket; returns its public URL. */
export async function uploadPhoto(sb: Parameters<typeof uploadImage>[0], userId: string, asset: ImagePickerAsset, fallbackName: string) {
  const photo = await photoForUpload(asset, fallbackName);
  return uploadImage(sb, userId, photo.data, photo.fileName, photo.mimeType);
}
