import type { RgbaImage } from '@omniqr/core';

/** Local resource limits for the cover image; nothing is uploaded anywhere. */
export const MAX_ARTISTIC_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_ARTISTIC_SOURCE_DIMENSION = 512;

export const ARTISTIC_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const;
export const ARTISTIC_IMAGE_ACCEPT = ARTISTIC_IMAGE_TYPES.join(',');

const SUPPORTED_TYPES = new Set<string>(ARTISTIC_IMAGE_TYPES);
const SUPPORTED_EXTENSION = /\.(png|jpe?g|webp)$/i;

export class ArtisticImageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ArtisticImageError';
  }
}

export function isSupportedArtisticImage(file: File): boolean {
  if (SUPPORTED_TYPES.has(file.type.toLowerCase())) return true;
  // Some drag-and-drop sources omit the MIME type but keep the filename.
  return file.type === '' && SUPPORTED_EXTENSION.test(file.name);
}

export function validateArtisticImageFile(file: File): void {
  if (!isSupportedArtisticImage(file)) {
    throw new ArtisticImageError('Choose a PNG, JPEG, or WebP image.');
  }
  if (file.size === 0) {
    throw new ArtisticImageError('This image file is empty. Choose another image.');
  }
  if (file.size > MAX_ARTISTIC_IMAGE_BYTES) {
    throw new ArtisticImageError('This image is larger than 5 MB. Choose a smaller image.');
  }
}

interface LoadedArtworkImage {
  readonly source: CanvasImageSource;
  readonly width: number;
  readonly height: number;
  readonly release: () => void;
}

async function loadArtworkImage(file: File): Promise<LoadedArtworkImage> {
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
      // Fall through to the <img> decoder for browsers with partial bitmap support.
    }
  }

  const objectUrl = URL.createObjectURL(file);
  const image = new Image();
  try {
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new ArtisticImageError('This image could not be read.'));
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

/**
 * Decodes a user-chosen image file into RGBA pixels in this browser tab,
 * scaling the longest edge down to MAX_ARTISTIC_SOURCE_DIMENSION so compositing
 * stays fast on modest laptops.
 */
export async function decodeArtisticImage(file: File): Promise<RgbaImage> {
  validateArtisticImageFile(file);
  const loaded = await loadArtworkImage(file);

  try {
    if (loaded.width === 0 || loaded.height === 0) {
      throw new ArtisticImageError('This image has no readable pixels.');
    }

    const scale = Math.min(
      1,
      MAX_ARTISTIC_SOURCE_DIMENSION / Math.max(loaded.width, loaded.height),
    );
    const width = Math.max(1, Math.round(loaded.width * scale));
    const height = Math.max(1, Math.round(loaded.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) {
      throw new ArtisticImageError('Image processing is not available in this browser.');
    }

    context.drawImage(loaded.source, 0, 0, width, height);
    const imageData = context.getImageData(0, 0, width, height);
    return {
      width,
      height,
      data: new Uint8ClampedArray(imageData.data),
    };
  } finally {
    loaded.release();
  }
}
