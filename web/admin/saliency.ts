// Focal point of a photo in the admin's browser: the drawable squeezed to a small square and read by
// server/core/saliency.js, which the server also runs for the photos of a folder.
import { SALIENCY_SIZE as N, saliencyPoint } from '../../server/core/saliency.js';

/** Focal point (0..1 of width / height) of any drawable (a small thumbnail is plenty). */
export function saliencyFocus(src: CanvasImageSource): { focusX: number; focusY: number } {
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.imageSmoothingQuality = 'high';
  g.drawImage(src, 0, 0, N, N);
  const px = g.getImageData(0, 0, N, N).data;
  c.width = c.height = 0;
  return saliencyPoint(px, 4);
}
