import {
  QR_BACKGROUND,
  QR_FOREGROUND,
  rasterizeQr,
  renderQrSvg,
  type QrMatrix,
  type QrRenderOptions,
} from '@omniqr/core';

export const EXPORT_SIZES = [512, 1024, 2048] as const;
export type ExportSize = (typeof EXPORT_SIZES)[number];

const EXPORT_OPTIONS: QrRenderOptions = {
  margin: 4,
  foreground: QR_FOREGROUND,
  background: QR_BACKGROUND,
};

export function downloadBytes(
  bytes: Uint8Array,
  filename: string,
  mimeType = 'application/octet-stream',
): void {
  // Copy into a fresh Uint8Array so the buffer is a plain ArrayBuffer:
  // BlobPart rejects Uint8Array<ArrayBufferLike> (which could reference a
  // SharedArrayBuffer), even though a runtime copy is always safe here.
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  triggerDownload(new Blob([copy], { type: mimeType }), filename);
}

export function triggerDownload(blob: Blob, filename: string): void {
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = filename;
  anchor.rel = 'noopener';
  anchor.style.display = 'none';
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  // Some browsers abort an in-flight download if its blob URL is revoked too early.
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
}

export function downloadIcs(payload: string, filename = 'omniqr-event.ics'): void {
  downloadText(payload, filename, 'text/calendar;charset=utf-8');
}

export function downloadText(
  text: string,
  filename: string,
  mimeType = 'text/plain;charset=utf-8',
): void {
  // Encode explicitly so non-ASCII text is saved as UTF-8 regardless of page charset.
  downloadBytes(new TextEncoder().encode(text), filename, mimeType);
}

export async function downloadQrPng(
  matrix: QrMatrix,
  targetSize: ExportSize,
  filename = 'omniqr-classic.png',
): Promise<void> {
  const raster = rasterizeQr(matrix, { ...EXPORT_OPTIONS, targetSize });
  const canvas = document.createElement('canvas');
  canvas.width = raster.width;
  canvas.height = raster.height;

  const context = canvas.getContext('2d');
  if (!context) {
    throw new Error('PNG export is not available in this browser.');
  }

  const imageData = new ImageData(raster.data, raster.width, raster.height);
  context.putImageData(imageData, 0, 0);

  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob(resolve, 'image/png');
  });

  if (!blob) {
    throw new Error('The PNG file could not be created. Try a different export size.');
  }

  triggerDownload(blob, filename);
}

export function downloadQrSvg(
  matrix: QrMatrix,
  targetSize: ExportSize,
  filename = 'omniqr-classic.svg',
): void {
  const svg = renderQrSvg(matrix, {
    ...EXPORT_OPTIONS,
    targetSize,
    title: 'OmniQR Classic code',
    description: 'A standard QR code generated locally with OmniQR.',
  });
  triggerDownload(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }), filename);
}
