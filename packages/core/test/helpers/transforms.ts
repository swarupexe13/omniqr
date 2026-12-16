/**
 * Pixel-level image transforms for readability assessment tests.
 *
 * These are deliberately simple, dependency-free operations on RGBA buffers
 * so that transformation behaviour is transparent and reproducible. They
 * model common real-world degradations: resampling, blur, thresholding,
 * inversion, and cropping.
 */

export interface Rgba {
  readonly width: number;
  readonly height: number;
  /** RGBA, four bytes per pixel, row-major. */
  readonly data: Uint8ClampedArray;
}

function clone(raster: Rgba): Rgba {
  return {
    width: raster.width,
    height: raster.height,
    data: new Uint8ClampedArray(raster.data),
  };
}

/** Nearest-neighbour resample by an integer or fractional scale factor. */
export function scale(raster: Rgba, factor: number): Rgba {
  if (factor <= 0) throw new Error('Scale factor must be positive.');
  const width = Math.max(1, Math.round(raster.width * factor));
  const height = Math.max(1, Math.round(raster.height * factor));
  const data = new Uint8ClampedArray(width * height * 4);

  for (let y = 0; y < height; y++) {
    const sourceY = Math.min(raster.height - 1, Math.floor(y / factor));
    for (let x = 0; x < width; x++) {
      const sourceX = Math.min(raster.width - 1, Math.floor(x / factor));
      const sourceIndex = (sourceY * raster.width + sourceX) * 4;
      const targetIndex = (y * width + x) * 4;
      data[targetIndex] = raster.data[sourceIndex]!;
      data[targetIndex + 1] = raster.data[sourceIndex + 1]!;
      data[targetIndex + 2] = raster.data[sourceIndex + 2]!;
      data[targetIndex + 3] = raster.data[sourceIndex + 3]!;
    }
  }

  return { width, height, data };
}

/** Separable box blur with an integer radius. */
export function boxBlur(raster: Rgba, radius: number): Rgba {
  if (radius < 1) return clone(raster);
  const { width, height, data } = raster;
  const horizontal = new Uint8ClampedArray(data.length);
  const window = radius * 2 + 1;

  for (let y = 0; y < height; y++) {
    for (let c = 0; c < 4; c++) {
      for (let x = 0; x < width; x++) {
        let sum = 0;
        for (let k = -radius; k <= radius; k++) {
          const sourceX = Math.min(width - 1, Math.max(0, x + k));
          sum += data[(y * width + sourceX) * 4 + c]!;
        }
        horizontal[(y * width + x) * 4 + c] = sum / window;
      }
    }
  }

  const output = new Uint8ClampedArray(data.length);
  for (let x = 0; x < width; x++) {
    for (let c = 0; c < 4; c++) {
      for (let y = 0; y < height; y++) {
        let sum = 0;
        for (let k = -radius; k <= radius; k++) {
          const sourceY = Math.min(height - 1, Math.max(0, y + k));
          sum += horizontal[(sourceY * width + x) * 4 + c]!;
        }
        output[(y * width + x) * 4 + c] = sum / window;
      }
    }
  }

  return { width, height, data: output };
}

/** Rec. 601 luma followed by a midpoint threshold; returns black/white/grey levels. */
export function grayscale(raster: Rgba): Rgba {
  const { width, height, data } = raster;
  const output = new Uint8ClampedArray(data.length);
  for (let i = 0; i < data.length; i += 4) {
    const luma = 0.299 * data[i]! + 0.587 * data[i + 1]! + 0.114 * data[i + 2]!;
    output[i] = luma;
    output[i + 1] = luma;
    output[i + 2] = luma;
    output[i + 3] = data[i + 3]!;
  }
  return { width, height, data: output };
}

/** Hard binarisation at a luma threshold (0-255). */
export function threshold(raster: Rgba, cut = 128): Rgba {
  const grey = grayscale(raster);
  const output = new Uint8ClampedArray(grey.data.length);
  for (let i = 0; i < grey.data.length; i += 4) {
    const value = grey.data[i]! >= cut ? 255 : 0;
    output[i] = value;
    output[i + 1] = value;
    output[i + 2] = value;
    output[i + 3] = 255;
  }
  return { width: grey.width, height: grey.height, data: output };
}

/** Photographic negative. */
export function invert(raster: Rgba): Rgba {
  const output = new Uint8ClampedArray(raster.data.length);
  for (let i = 0; i < raster.data.length; i += 4) {
    output[i] = 255 - raster.data[i]!;
    output[i + 1] = 255 - raster.data[i + 1]!;
    output[i + 2] = 255 - raster.data[i + 2]!;
    output[i + 3] = raster.data[i + 3]!;
  }
  return { width: raster.width, height: raster.height, data: output };
}

/** Centre crop to the given fraction of each dimension. */
export function centerCrop(raster: Rgba, fraction: number): Rgba {
  if (fraction <= 0 || fraction > 1) throw new Error('Crop fraction must be in (0, 1].');
  const cropWidth = Math.max(1, Math.round(raster.width * fraction));
  const cropHeight = Math.max(1, Math.round(raster.height * fraction));
  const offsetX = Math.floor((raster.width - cropWidth) / 2);
  const offsetY = Math.floor((raster.height - cropHeight) / 2);

  const data = new Uint8ClampedArray(cropWidth * cropHeight * 4);
  for (let y = 0; y < cropHeight; y++) {
    const sourceStart = ((offsetY + y) * raster.width + offsetX) * 4;
    data.set(raster.data.subarray(sourceStart, sourceStart + cropWidth * 4), y * cropWidth * 4);
  }

  return { width: cropWidth, height: cropHeight, data };
}

/** Uniform brightness shift applied to all channels. */
export function brightness(raster: Rgba, delta: number): Rgba {
  const output = new Uint8ClampedArray(raster.data.length);
  for (let i = 0; i < raster.data.length; i += 4) {
    output[i] = raster.data[i]! + delta;
    output[i + 1] = raster.data[i + 1]! + delta;
    output[i + 2] = raster.data[i + 2]! + delta;
    output[i + 3] = raster.data[i + 3]!;
  }
  return { width: raster.width, height: raster.height, data: output };
}
