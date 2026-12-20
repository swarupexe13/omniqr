import {
  createZipArchive,
  QR_BACKGROUND,
  QR_FOREGROUND,
  rasterizeQr,
  type QrMatrix,
  type ZipEntry,
} from '@omniqr/core';

/**
 * Builds a ZIP of PNG frames for a multi-frame sequence: an "image sequence
 * export" the user can feed into any animation or GIF tool. Animated file
 * formats (APNG/GIF) would need new codecs; a PNG sequence needs none and
 * every byte is verifiable here.
 *
 * The raster-to-PNG step is injectable so tests can run without a canvas.
 */

export type RasterToPng = (matrix: QrMatrix, targetSize: number) => Promise<Uint8Array>;

export interface BuildFramesZipOptions {
  readonly targetSize: number;
  readonly rasterToPng?: RasterToPng;
}

/** Default converter: rasterise via core, encode through a canvas. */
export const canvasRasterToPng: RasterToPng = async (matrix, targetSize) => {
  const raster = rasterizeQr(matrix, {
    margin: 4,
    foreground: QR_FOREGROUND,
    background: QR_BACKGROUND,
    targetSize,
  });

  const canvas = document.createElement('canvas');
  canvas.width = raster.width;
  canvas.height = raster.height;
  const context = canvas.getContext('2d');
  if (!context) {
    throw new Error('PNG export is not available in this browser.');
  }
  context.putImageData(new ImageData(raster.data, raster.width, raster.height), 0, 0);

  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob(resolve, 'image/png');
  });
  if (!blob) {
    throw new Error('The PNG file could not be created.');
  }
  return new Uint8Array(await blob.arrayBuffer());
};

export async function buildFramesZip(
  matrices: readonly QrMatrix[],
  options: BuildFramesZipOptions,
): Promise<Uint8Array> {
  return buildFrameSequenceZip(matrices.length, (index) => matrices[index]!, options);
}

// Generate dense matrices one at a time so a large transfer stays memory bounded.
export async function buildFrameSequenceZip(
  count: number,
  matrixAt: (index: number) => QrMatrix,
  options: BuildFramesZipOptions,
): Promise<Uint8Array> {
  if (count === 0) {
    throw new Error('There are no frames to export.');
  }

  const rasterToPng = options.rasterToPng ?? canvasRasterToPng;
  const width = String(count).length;

  const entries: ZipEntry[] = [];
  for (let index = 0; index < count; index++) {
    const bytes = await rasterToPng(matrixAt(index), options.targetSize);
    entries.push({
      name: `frame-${String(index + 1).padStart(width, '0')}.png`,
      bytes,
    });
  }

  return createZipArchive(entries);
}
