import { createClassicQr } from '@omniqr/core';
import { describe, expect, it } from 'vitest';

import { buildQrPdf, DEFAULT_PDF_OPTIONS } from '../src/lib/pdfExport';

function latin1(bytes: Uint8Array): string {
  let out = '';
  for (const byte of bytes) out += String.fromCharCode(byte);
  return out;
}

/** jsPDF emits content in PostScript points, with PDF's y-up coordinate space. */
const MM_TO_PT = 72 / 25.4;

describe('pdfExport.ts', () => {
  it('builds a valid PDF document for a QR matrix', async () => {
    const matrix = createClassicQr('https://example.com/pdf-export', { errorCorrectionLevel: 'M' });
    const pdf = await buildQrPdf(matrix);

    const text = latin1(pdf);
    expect(text.startsWith('%PDF-')).toBe(true);
    expect(text).toContain('%%EOF');
    // A4 page dimensions in points (595.28 x 841.89).
    expect(text).toMatch(/595\.2[0-9]+ 841\.8[0-9]+/);
  });

  it('draws one filled rectangle per dark module', async () => {
    const matrix = createClassicQr('vector pdf check', { errorCorrectionLevel: 'Q' });
    const pdf = await buildQrPdf(matrix, { codeSizeMm: 80 });

    let darkModules = 0;
    for (const row of matrix.modules) {
      for (const module of row) {
        if (module === 1) darkModules++;
      }
    }

    const text = latin1(pdf);
    // jsPDF emits "re" (rectangle) followed by "f" (fill) for each rect call.
    const rectCount = (text.match(/ re\b/g) ?? []).length;
    expect(rectCount).toBe(darkModules);
  });

  it('keeps the code centred with a quiet zone on the A4 page', async () => {
    const matrix = createClassicQr('centred', { errorCorrectionLevel: 'M' });
    const pdf = await buildQrPdf(matrix, { codeSizeMm: 60 });
    const text = latin1(pdf);

    const moduleSizePt = (60 / matrix.size) * MM_TO_PT;
    const printedEdgePt = (matrix.size + 8) * moduleSizePt;
    const originPt = ((210 - printedEdgePt / MM_TO_PT) / 2) * MM_TO_PT;

    // Parse every drawn rectangle ("x y w h re"). jsPDF emits points in
    // PDF's y-up space, so heights are negative.
    const rects = [...text.matchAll(/(-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) re/g)].map(
      (m) => ({
        x: Number(m[1]),
        y: Number(m[2]),
        w: Number(m[3]),
        h: Number(m[4]),
      }),
    );
    expect(rects.length).toBeGreaterThan(0);

    for (const rect of rects) {
      expect(rect.w).toBeCloseTo(moduleSizePt, 6);
      expect(Math.abs(rect.h)).toBeCloseTo(moduleSizePt, 6);
      // Every module sits inside the printed edge, past the quiet zone.
      expect(rect.x).toBeGreaterThanOrEqual(originPt + 4 * moduleSizePt - 0.01);
      expect(rect.x).toBeLessThanOrEqual(originPt + printedEdgePt + 0.01);
    }

    // The finder pattern guarantees a dark module exactly at the code's
    // top-left corner, i.e. at the quiet-zone edge.
    const quietX = originPt + 4 * moduleSizePt;
    expect(rects.some((r) => Math.abs(r.x - quietX) < 0.01)).toBe(true);
  });

  it('rejects invalid code sizes', async () => {
    const matrix = createClassicQr('size validation');
    await expect(buildQrPdf(matrix, { codeSizeMm: 5 })).rejects.toThrow(/between 10 and 190/i);
    await expect(buildQrPdf(matrix, { codeSizeMm: 500 })).rejects.toThrow(/between 10 and 190/i);
    await expect(buildQrPdf(matrix, DEFAULT_PDF_OPTIONS)).resolves.toBeTruthy();
  });
});
