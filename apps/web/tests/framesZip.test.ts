import { createClassicQr, type QrMatrix } from '@omniqr/core';
import { describe, expect, it } from 'vitest';

import { buildFramesZip, type RasterToPng } from '../src/lib/framesZip';

/** Fake converter: deterministic bytes per matrix so tests need no canvas. */
const fakeRasterToPng: RasterToPng = async (matrix) =>
  new TextEncoder().encode(`png-bytes-for-${matrix.size}x${matrix.size}`);

/** Locates the EOCD so tests can confirm a real ZIP without a full parser. */
function zipEntryCount(zip: Uint8Array): number {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  for (let i = zip.length - 22; i >= 0; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      return view.getUint16(i + 10, true);
    }
  }
  return -1;
}

describe('framesZip.ts', () => {
  it('builds a ZIP with one PNG entry per frame', async () => {
    const matrices: QrMatrix[] = [
      createClassicQr('frame one'),
      createClassicQr('frame two'),
      createClassicQr('frame three'),
    ];

    const zip = await buildFramesZip(matrices, { targetSize: 512, rasterToPng: fakeRasterToPng });

    expect(zipEntryCount(zip)).toBe(3);
  });

  it('names entries with zero-padded sequence numbers', async () => {
    const matrices: QrMatrix[] = Array.from({ length: 12 }, (_, i) => createClassicQr(`f${i}`));

    const zip = await buildFramesZip(matrices, { targetSize: 256, rasterToPng: fakeRasterToPng });

    const text = new TextDecoder().decode(zip);
    expect(text).toContain('frame-01.png');
    expect(text).toContain('frame-12.png');
  });

  it('rejects an empty frame list', async () => {
    await expect(
      buildFramesZip([], { targetSize: 512, rasterToPng: fakeRasterToPng }),
    ).rejects.toThrow(/no frames/i);
  });

  it('passes the requested target size to the converter', async () => {
    const seen: number[] = [];
    const spy: RasterToPng = async (matrix, targetSize) => {
      seen.push(targetSize);
      return fakeRasterToPng(matrix, targetSize);
    };

    await buildFramesZip([createClassicQr('x')], { targetSize: 777, rasterToPng: spy });
    expect(seen).toEqual([777]);
  });
});
