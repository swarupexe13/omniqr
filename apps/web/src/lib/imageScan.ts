import { readPhotoCode } from './photoCode';
import { decodeClassicQr } from '@omniqr/core';

import { MAX_CAMERA_DIMENSION, MAX_IMAGE_DIMENSION, ScanError, validateScanFile } from './scan';

interface LoadedImage {
  readonly source: CanvasImageSource;
  readonly width: number;
  readonly height: number;
  readonly release: () => void;
}

export async function loadImage(file: File): Promise<LoadedImage> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        release: () => bitmap.close(),
      };
    } catch {
      throw new ScanError('This image could not be read. Try another PNG or JPEG.');
    }
  }

  const objectUrl = URL.createObjectURL(file);
  const image = new Image();

  try {
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () =>
        reject(new ScanError('This image could not be read. Try another file.'));
      image.src = objectUrl;
    });
  } finally {
    URL.revokeObjectURL(objectUrl);
  }

  return {
    source: image,
    width: image.naturalWidth || image.width,
    height: image.naturalHeight || image.height,
    release: () => undefined,
  };
}

function getCanvasContext(width: number, height: number): CanvasRenderingContext2D {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (context === null) {
    throw new ScanError('Image scanning is not available in this browser.');
  }
  return context;
}

function scaledSize(
  width: number,
  height: number,
  maxDimension: number,
): { readonly width: number; readonly height: number } {
  const scale = Math.min(1, maxDimension / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/** Shared image preparation keeps the encoder and scanner on the same pixel grid. */
export async function imagePixels(file: File): Promise<ImageData> {
  validateScanFile(file);
  const loaded = await loadImage(file);

  try {
    if (loaded.width === 0 || loaded.height === 0) {
      throw new ScanError('This image has no readable pixels.');
    }

    const size = scaledSize(loaded.width, loaded.height, MAX_IMAGE_DIMENSION);
    const context = getCanvasContext(size.width, size.height);
    context.drawImage(loaded.source, 0, 0, size.width, size.height);
    return context.getImageData(0, 0, size.width, size.height);
  } finally {
    loaded.release();
  }
}

export async function decodeImageFile(
  file: File,
  onPhotoCode?: () => void,
): Promise<string | null> {
  const image = await imagePixels(file);
  const text = readPhotoCode(image);
  if (text !== null) {
    onPhotoCode?.();
    return text;
  }
  return decodeClassicQr(image.data, image.width, image.height)?.text ?? null;
}

/**
 * Decodes the current video frame into a caller-owned canvas so repeated camera
 * scans do not allocate a new canvas for every attempt.
 */
export function decodeVideoFrame(
  video: HTMLVideoElement,
  canvas: HTMLCanvasElement,
): string | null {
  const sourceWidth = video.videoWidth;
  const sourceHeight = video.videoHeight;
  if (sourceWidth === 0 || sourceHeight === 0) {
    return null;
  }

  const size = scaledSize(sourceWidth, sourceHeight, MAX_CAMERA_DIMENSION);
  if (canvas.width !== size.width) canvas.width = size.width;
  if (canvas.height !== size.height) canvas.height = size.height;

  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (context === null) {
    throw new ScanError('Camera frames could not be read in this browser.');
  }

  context.drawImage(video, 0, 0, size.width, size.height);
  const image = context.getImageData(0, 0, size.width, size.height);
  return decodeClassicQr(image.data, size.width, size.height)?.text ?? null;
}
