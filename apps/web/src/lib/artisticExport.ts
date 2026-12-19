import {
  renderArtisticQr,
  type ArtisticPreset,
  type ArtisticRenderResult,
  type QrRaster,
  type RgbaImage,
} from '@omniqr/core';

import { downloadBytes, triggerDownload } from './download';
import type { ExportSize } from './download';

/**
 * A generated, independently verified artistic QR artifact. It carries the
 * exact payload that was encoded, the decoded cover pixels, and the effective
 * render settings so any export size re-renders and re-verifies the same code.
 */
export interface ArtisticArtifact {
  readonly payload: string;
  readonly encrypted: boolean;
  readonly image: RgbaImage;
  readonly preset: ArtisticPreset;
  readonly result: ArtisticRenderResult;
}

export type ArtisticExportFormat = 'png' | 'svg' | 'pdf';

/** Wraps a PNG data URL in a standalone SVG document at the same pixel size. */
export function buildArtisticSvg(pngDataUrl: string, width: number, height: number): string {
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="OmniQR artistic QR code">`,
    `  <image href="${pngDataUrl}" x="0" y="0" width="${width}" height="${height}" />`,
    '</svg>',
    '',
  ].join('\n');
}

/** Encodes RGBA raster pixels to a PNG blob using the browser's canvas. */
export async function rasterToPngBlob(raster: QrRaster): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = raster.width;
  canvas.height = raster.height;
  const context = canvas.getContext('2d');
  if (!context) {
    throw new Error('PNG export is not available in this browser.');
  }

  context.putImageData(
    new ImageData(new Uint8ClampedArray(raster.data), raster.width, raster.height),
    0,
    0,
  );

  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob(resolve, 'image/png');
  });
  if (!blob) {
    throw new Error('The PNG file could not be created. Try a different export size.');
  }
  return blob;
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      typeof reader.result === 'string'
        ? resolve(reader.result)
        : reject(new Error('The image could not be encoded for SVG export.'));
    reader.onerror = () => reject(new Error('The image could not be encoded for SVG export.'));
    reader.readAsDataURL(blob);
  });
}

/**
 * Re-renders the artifact at the requested export size and verifies the exact
 * exported pixels with the independent decoder before any bytes are produced.
 */
export function renderArtisticForExport(
  artifact: ArtisticArtifact,
  targetSize: ExportSize,
): ArtisticRenderResult {
  return renderArtisticQr({
    payload: artifact.payload,
    errorCorrectionLevel: artifact.result.errorCorrectionLevel,
    image: artifact.image,
    config: artifact.result.config,
    preset: artifact.preset,
    targetSize,
  });
}

async function buildArtisticPdf(pngDataUrl: string, size: ExportSize): Promise<Uint8Array> {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const printedSizeMm = 70;
  const pageWidth = 210;
  const pageHeight = 297;
  doc.addImage(
    pngDataUrl,
    'PNG',
    (pageWidth - printedSizeMm) / 2,
    (pageHeight - printedSizeMm) / 2,
    printedSizeMm,
    printedSizeMm,
  );
  doc.setFontSize(8);
  doc.setTextColor(110, 110, 110);
  doc.text(`OmniQR artistic QR · ${size} px verified raster`, pageWidth / 2, pageHeight - 14, {
    align: 'center',
  });
  return new Uint8Array(doc.output('arraybuffer'));
}

/**
 * Exports a verified artistic QR as PNG, SVG (embedded PNG), or PDF. Every
 * format is generated from a freshly rendered and decoded raster at the chosen
 * export size; if that raster does not decode to the exact payload, nothing is
 * downloaded.
 */
export async function exportArtisticQr(
  artifact: ArtisticArtifact,
  format: ArtisticExportFormat,
  size: ExportSize,
): Promise<void> {
  const rendered = renderArtisticForExport(artifact, size);
  const pngBlob = await rasterToPngBlob(rendered.raster);

  if (format === 'png') {
    triggerDownload(pngBlob, `omniqr-artistic-${size}.png`);
    return;
  }

  const pngDataUrl = await blobToDataUrl(pngBlob);
  if (format === 'svg') {
    const svg = buildArtisticSvg(pngDataUrl, rendered.raster.width, rendered.raster.height);
    downloadBytes(
      new TextEncoder().encode(svg),
      'omniqr-artistic.svg',
      'image/svg+xml;charset=utf-8',
    );
    return;
  }

  const pdfBytes = await buildArtisticPdf(pngDataUrl, size);
  downloadBytes(pdfBytes, 'omniqr-artistic.pdf', 'application/pdf');
}
