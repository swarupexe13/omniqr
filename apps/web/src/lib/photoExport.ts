import { decodeClassicQr } from '@omniqr/core';
import { imagePixels } from './imageScan';
import { embedPhotoCode, readPhotoCode, type PhotoMode } from './photoCode';

export async function preparePhoto(file: File) {
  const image = await imagePixels(file);
  if (readPhotoCode(image) !== null || decodeClassicQr(image.data, image.width, image.height)) {
    throw new Error(
      'This picture already has a readable code. Choose an original photo without a code.',
    );
  }
  return image;
}

export async function exportPhoto(original: ImageData, text: string, mode: PhotoMode) {
  const { width, height } = original;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Image export is unavailable in this browser.');
  const image = new ImageData(original.data.slice(), width, height);
  if (mode === 'resilient') {
    // JPEG does not carry transparency. Use the same white matte for both copies.
    for (let i = 0; i < image.data.length; i += 4) {
      const alpha = image.data[i + 3]! / 255;
      for (let c = i; c < i + 3; c++) image.data[c] = image.data[c]! * alpha + 255 * (1 - alpha);
      image.data[i + 3] = 255;
    }
  }
  embedPhotoCode(image, text, mode);
  ctx.putImageData(image, 0, 0);
  async function verifiedFile(type: 'image/png' | 'image/jpeg') {
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.82));
    if (!blob || blob.type !== type) return null;
    const file = new File([blob], type === 'image/png' ? 'omniqr-photo.png' : 'omniqr-photo.jpg', {
      type,
    });
    return readPhotoCode(await imagePixels(file)) === text ? file : null;
  }
  const png = await verifiedFile('image/png');
  if (!png)
    throw new Error(
      'The saved picture failed verification. Choose a different picture or try Subtle PNG.',
    );
  const jpg = mode === 'resilient' ? await verifiedFile('image/jpeg').catch(() => null) : null;
  return { png, jpg };
}
