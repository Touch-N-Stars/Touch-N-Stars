/**
 * Whether RGBA pixels show anything: an image of one color is empty. The tolerance covers what
 * JPEG adds to a plain area.
 */
export function pixelsHaveContent(pixels) {
  const min = [255, 255, 255];
  const max = [0, 0, 0];
  for (let index = 0; index < pixels.length; index += 4) {
    for (let channel = 0; channel < 3; channel++) {
      const value = pixels[index + channel];
      if (value < min[channel]) min[channel] = value;
      if (value > max[channel]) max[channel] = value;
      if (max[channel] - min[channel] > 4) return true;
    }
  }
  return false;
}

/**
 * Loads an image and tells whether it shows anything. For a part of the sky that is not in its
 * cache NINA renders a plain image, black on Windows and white on PINS. Rejects when the data is
 * no image.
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
  return pixelsHaveContent(context.getImageData(0, 0, canvas.width, canvas.height).data);
}
