/** Shape used for a post image until it has loaded, and when its size can't be read. */
export const DEFAULT_IMAGE_ASPECT = 4 / 3;

/**
 * Width ÷ height to lay out a post image at its own shape, as the website does. Kept between a
 * 3:1 banner and a 1:3 strip, so one odd image can't fill the whole screen; anything outside that
 * is shown whole inside the frame rather than cropped.
 */
export function imageAspect(width: number | undefined, height: number | undefined): number {
  if (!width || !height || !(width > 0) || !(height > 0) || !Number.isFinite(width / height)) return DEFAULT_IMAGE_ASPECT;
  return Math.min(3, Math.max(1 / 3, width / height));
}
