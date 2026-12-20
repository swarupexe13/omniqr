import {
  buildProtectedModuleMask,
  createClassicQr,
  decodeClassicQr,
  utf8ByteLength,
  CLASSIC_BYTE_CAPACITY,
  type QrMatrix,
} from '@omniqr/core';
import { imagePixels } from './imageScan';

export type CameraStyle = 'corner' | 'blend';
export type Corner = 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left';

// Keep the colour and texture where the photograph already has enough contrast.
// At each sampling centre move luminance farther from the decision threshold.
export function tintModules(
  pixels: ImageData,
  matrix: QrMatrix,
  unit: number,
  blend: boolean,
  strong: boolean,
) {
  const mask = buildProtectedModuleMask(matrix);
  const data = pixels.data;
  for (let y = 0; y < pixels.height; y++) {
    const row = Math.floor(y / unit);
    for (let x = 0; x < pixels.width; x++) {
      const col = Math.floor(x / unit);
      const dark = matrix.modules[row]![col] === 1;
      const i = (y * pixels.width + x) * 4;
      const fixed = mask[row]![col]!;
      if (!blend || fixed) {
        data[i] = dark ? 14 : 255;
        data[i + 1] = dark ? 23 : 255;
        data[i + 2] = dark ? 38 : 255;
        continue;
      }
      const radius = Math.max(
        Math.abs(((x % unit) + 0.5) / unit - 0.5),
        Math.abs(((y % unit) + 0.5) / unit - 0.5),
      );
      const limit = radius < 0.32 ? (strong ? 50 : 78) : strong ? 85 : 113;
      const luma = 0.299 * data[i]! + 0.587 * data[i + 1]! + 0.114 * data[i + 2]!;
      const distance = dark ? luma : 255 - luma;
      if (distance <= limit) continue;
      const scale = limit / distance;
      for (let c = i; c < i + 3; c++)
        data[c] = dark ? data[c]! * scale : 255 - (255 - data[c]!) * scale;
    }
  }
}

function matches(image: ImageData, text: string) {
  return decodeClassicQr(image.data, image.width, image.height)?.text === text;
}
function scaledCheck(canvas: HTMLCanvasElement, text: string) {
  const small = document.createElement('canvas');
  const scale = Math.min(0.75, 800 / Math.max(canvas.width, canvas.height));
  small.width = Math.round(canvas.width * scale);
  small.height = Math.round(canvas.height * scale);
  const ctx = small.getContext('2d', { willReadFrequently: true });
  if (!ctx) return false;
  ctx.drawImage(canvas, 0, 0, small.width, small.height);
  return matches(ctx.getImageData(0, 0, small.width, small.height), text);
}

export async function exportCameraPhoto(
  source: ImageData,
  text: string,
  style: CameraStyle,
  corner: Corner,
) {
  const bytes = utf8ByteLength(text);
  const matrix = createClassicQr(text, {
    errorCorrectionLevel:
      bytes <= CLASSIC_BYTE_CAPACITY.Q ? 'Q' : bytes <= CLASSIC_BYTE_CAPACITY.M ? 'M' : 'L',
  });
  const blend = style === 'blend';
  const original = document.createElement('canvas');
  original.width = source.width;
  original.height = source.height;
  original.getContext('2d')!.putImageData(source, 0, 0);
  const canvas = document.createElement('canvas');
  const short = Math.min(source.width, source.height);
  const scale = Math.min(1600 / Math.max(source.width, source.height), Math.max(1, 900 / short));
  const total = matrix.size + 8;
  const edge = total * Math.floor(1400 / total);
  canvas.width = blend ? edge : Math.round(source.width * scale);
  canvas.height = blend ? edge : Math.round(source.height * scale);
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  const side = Math.min(canvas.width, canvas.height);
  const pad = blend ? 0 : Math.round(side * 0.025);
  for (const strong of [false, true]) {
    const unit = blend
      ? edge / total
      : Math.max(strong ? 7 : 5, Math.ceil((side * (strong ? 0.32 : 0.235)) / total));
    const size = total * unit;
    if (size + 2 * pad > side) break;
    const x = corner.endsWith('left') ? pad : canvas.width - pad - size;
    const y = corner.startsWith('top') ? pad : canvas.height - pad - size;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    if (!blend) ctx.drawImage(original, 0, 0, canvas.width, canvas.height);
    ctx.fillRect(x, y, size, size);
    const startX = x + unit * 4,
      startY = y + unit * 4,
      inner = matrix.size * unit;
    if (blend)
      ctx.drawImage(
        original,
        (source.width - short) / 2,
        (source.height - short) / 2,
        short,
        short,
        startX,
        startY,
        inner,
        inner,
      );
    const pixels = ctx.getImageData(startX, startY, inner, inner);
    tintModules(pixels, matrix, unit, blend, strong);
    ctx.putImageData(pixels, startX, startY);
    if (!scaledCheck(canvas, text)) continue;
    async function checked(type: 'image/png' | 'image/jpeg') {
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.92));
      if (!blob || blob.type !== type) return null;
      const file = new File(
        [blob],
        type === 'image/png' ? 'omniqr-camera.png' : 'omniqr-camera.jpg',
        { type },
      );
      return matches(await imagePixels(file), text) ? file : null;
    }
    const png = await checked('image/png');
    if (!png) continue;
    const jpg = await checked('image/jpeg').catch(() => null);
    return { png, jpg };
  }
  throw new Error(
    'The QR could not be verified at both sizes. Try a shorter link, a different placement or another photo.',
  );
}
