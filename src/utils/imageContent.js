/**
 * Loads an image and tells whether it shows anything. NINA renders a plain black image for a part
 * of the sky that is not in its cache. Rejects when the data is no image.
 */
export async function imageHasContent(url) {
  const image = new Image();
  image.decoding = 'async';
  await new Promise((resolve, reject) => {
    image.onload = resolve;
    image.onerror = reject;
    image.src = url;
  });
  const canvas = document.createElement('canvas');
  canvas.width = 32;
  canvas.height = 32;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return false;
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
  for (let index = 0; index < pixels.length; index += 4) {
    if (pixels[index] > 4 || pixels[index + 1] > 4 || pixels[index + 2] > 4) return true;
  }
  return false;
}
