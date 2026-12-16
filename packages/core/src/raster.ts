import { createQrLayout, type QrRenderOptions } from './render';
import type { QrMatrix } from './types';

export type { QrRenderOptions } from './render';

export interface QrRaster {
  readonly width: number;
  readonly height: number;
  /** RGBA pixel data, ready for canvas ImageData or an independent decoder. */
  readonly data: Uint8ClampedArray<ArrayBuffer>;
}

function parseHexColor(hex: string): readonly [number, number, number] {
  const normalized =
    hex.length === 4
      ? `#${hex[1] ?? ''}${hex[1] ?? ''}${hex[2] ?? ''}${hex[2] ?? ''}${hex[3] ?? ''}${hex[3] ?? ''}`
      : hex;

  return [
    Number.parseInt(normalized.slice(1, 3), 16),
    Number.parseInt(normalized.slice(3, 5), 16),
    Number.parseInt(normalized.slice(5, 7), 16),
  ];
}

/**
 * Rasterises a matrix to an exact square PNG-ready buffer. Quiet zone padding is
 * centred, and the effective quiet zone is never below the resolved margin.
 */
export function rasterizeQr(matrix: QrMatrix, options: QrRenderOptions = {}): QrRaster {
  const layout = createQrLayout(matrix, options);
  const foreground = parseHexColor(layout.foreground);
  const background = parseHexColor(layout.background);
  const { width, height, moduleSize, offsetX, offsetY } = layout;
  const data = new Uint8ClampedArray(width * height * 4);

  for (let pixel = 0; pixel < data.length; pixel += 4) {
    data[pixel] = background[0];
    data[pixel + 1] = background[1];
    data[pixel + 2] = background[2];
    data[pixel + 3] = 255;
  }

  for (let row = 0; row < matrix.size; row += 1) {
    const line = matrix.modules[row];
    if (!line) continue;

    let column = 0;
    while (column < matrix.size) {
      while (column < matrix.size && line[column] !== 1) column += 1;
      const runStart = column;
      while (column < matrix.size && line[column] === 1) column += 1;
      if (column === runStart) continue;

      const xStart = offsetX + runStart * moduleSize;
      const runPixels = (column - runStart) * moduleSize;
      const yStart = offsetY + row * moduleSize;

      for (let y = 0; y < moduleSize; y += 1) {
        let pixel = ((yStart + y) * width + xStart) * 4;
        for (let x = 0; x < runPixels; x += 1) {
          data[pixel] = foreground[0];
          data[pixel + 1] = foreground[1];
          data[pixel + 2] = foreground[2];
          data[pixel + 3] = 255;
          pixel += 4;
        }
      }
    }
  }

  return { width, height, data };
}
