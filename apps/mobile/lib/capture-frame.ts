/**
 * Width of the card guide on the camera screen. The guide used to stop at 261 pt, so on
 * most phones the card sat well inside the frame and shot at about half the photo.
 * It now grows to the available space, which keeps the card larger in the capture.
 */
export function captureFrameWidth(opts: { screenWidth: number; previewHeight: number; cardAspect: number }): number {
  const maxW = opts.screenWidth - 48;
  const maxH = opts.previewHeight - 80;
  let w = maxW;
  if (w / opts.cardAspect > maxH) w = maxH * opts.cardAspect;
  return Math.max(0, w);
}
