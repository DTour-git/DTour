import { IMAGE_QUALITY, shrinkPlan, uploadImage } from '@dtour/shared';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import type { ImagePickerAsset } from 'expo-image-picker';
import { reportError } from './monitoring';

export type UploadablePhoto = { data: ArrayBuffer; fileName: string; mimeType: string };

/**
 * Reads a picked photo for uploadImage(), scaled down to MAX_IMAGE_EDGE and with HEIC turned into JPEG
 * (see shrinkPlan). Re-encoding also drops EXIF data such as the GPS position. If the photo can't be
 * processed, the original goes up instead and uploadImage() decides whether it may.
 */
export async function photoForUpload(asset: ImagePickerAsset, fallbackName: string): Promise<UploadablePhoto> {
  const fileName = asset.fileName ?? fallbackName;
  const mimeType = asset.mimeType ?? 'image/jpeg';
  let out = { uri: asset.uri, fileName, mimeType };
  // The picker's size can ignore EXIF rotation, so it only decides whether to look closer.
  if (shrinkPlan(asset.width, asset.height, mimeType, fileName)) {
    try {
      const image = await ImageManipulator.manipulate(asset.uri).renderAsync();
      const plan = shrinkPlan(image.width, image.height, mimeType, fileName);
      if (plan) {
        const resized = await ImageManipulator.manipulate(image).resize({ width: plan.width, height: plan.height }).renderAsync();
        const saved = await resized.saveAsync({
          compress: IMAGE_QUALITY,
          format: plan.mimeType === 'image/png' ? SaveFormat.PNG : SaveFormat.JPEG,
        });
        out = { uri: saved.uri, fileName: plan.fileName, mimeType: plan.mimeType };
      }
    } catch (e) {
      reportError(e);
    }
  }
  return { data: await (await fetch(out.uri)).arrayBuffer(), fileName: out.fileName, mimeType: out.mimeType };
}

/** Shrinks a picked photo, then uploads it to the media bucket; returns its public URL. */
export async function uploadPhoto(sb: Parameters<typeof uploadImage>[0], userId: string, asset: ImagePickerAsset, fallbackName: string) {
  const photo = await photoForUpload(asset, fallbackName);
  return uploadImage(sb, userId, photo.data, photo.fileName, photo.mimeType);
}
