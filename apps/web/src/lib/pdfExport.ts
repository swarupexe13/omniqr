import type { QrMatrix } from '@omniqr/core';

import { downloadBytes } from './download';

/**
 * Renders a QR matrix as a vector PDF: every dark module becomes a filled
 * rectangle, so the code stays crisp at any print size and no rasterisation
 * or canvas is involved. The four-module minimum quiet zone is always kept.
 */
export interface QrPdfOptions {
  /** Printed edge length of the code (excluding quiet zone), in millimetres. */
  readonly codeSizeMm: number;
}

export const DEFAULT_PDF_OPTIONS: QrPdfOptions = { codeSizeMm: 60 };

const QUIET_ZONE_MODULES = 4;
const A4_WIDTH_MM = 210;
const A4_HEIGHT_MM = 297;

export async function buildQrPdf(
  matrix: QrMatrix,
  options: QrPdfOptions = DEFAULT_PDF_OPTIONS,
): Promise<Uint8Array> {
  if (
    !Number.isFinite(options.codeSizeMm) ||
    options.codeSizeMm < 10 ||
    options.codeSizeMm > A4_WIDTH_MM - 20
  ) {
    throw new Error('PDF code size must be between 10 and 190 millimetres.');
  }

  const { jsPDF } = await import('jspdf');
  // No compression: the vector content stays small and the raw PDF remains
  // inspectable (tests count the drawn rectangles directly).
  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: false });

  const totalModules = matrix.size + QUIET_ZONE_MODULES * 2;
  const moduleSize = options.codeSizeMm / matrix.size;
  const printedEdge = totalModules * moduleSize;
  const originX = (A4_WIDTH_MM - printedEdge) / 2;
  const originY = (A4_HEIGHT_MM - printedEdge) / 2;

  doc.setFillColor(0, 0, 0);
  for (let row = 0; row < matrix.size; row++) {
    const modules = matrix.modules[row]!;
    for (let col = 0; col < matrix.size; col++) {
      if (modules[col] === 1) {
        doc.rect(
          originX + (QUIET_ZONE_MODULES + col) * moduleSize,
          originY + (QUIET_ZONE_MODULES + row) * moduleSize,
          moduleSize,
          moduleSize,
          'F',
        );
      }
    }
  }

  return new Uint8Array(doc.output('arraybuffer'));
}

export function downloadQrPdf(
  matrix: QrMatrix,
  filename = 'omniqr-classic.pdf',
  options: QrPdfOptions = DEFAULT_PDF_OPTIONS,
): Promise<void> {
  return buildQrPdf(matrix, options).then((bytes) => {
    downloadBytes(bytes, filename, 'application/pdf');
  });
}
