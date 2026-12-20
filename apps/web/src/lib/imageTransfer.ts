import {
  BinaryError,
  base64urlEncode,
  serializeBinaryFrame,
  chunkFile,
  DEFAULT_BINARY_OPTIONS,
  maxPayloadBytesPerChunk,
} from '@omniqr/core';
import { loadImage } from './imageScan';
import { validateScanFile } from './scan';

// Measure the actual encoded file, including its metadata, before accepting a thumbnail.
export async function fitImage(file: File, available = 2953) {
  validateScanFile(file);
  const source = await loadImage(file);
  try {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new BinaryError('Image resizing is unavailable in this browser.');
    const options = {
      ...DEFAULT_BINARY_OPTIONS,
      errorCorrectionLevel: 'L' as const,
      compress: false,
    };
    const longest = Math.max(source.width, source.height);
    for (let edge = Math.min(512, longest); edge >= 1; edge = Math.floor(edge * 0.78)) {
      canvas.width = Math.max(1, Math.round((source.width * edge) / longest));
      canvas.height = Math.max(1, Math.round((source.height * edge) / longest));
      ctx.imageSmoothingQuality = 'high';
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(source.source, 0, 0, canvas.width, canvas.height);
      for (const quality of [0.82, 0.56, 0.36]) {
        const blob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob(resolve, 'image/webp', quality),
        );
        if (!blob || blob.size > maxPayloadBytesPerChunk('L')) continue;
        const ext = blob.type === 'image/webp' ? 'webp' : 'png';
        const thumbnail = new File([blob], 'thumbnail.' + ext, { type: blob.type });
        const chunks = await chunkFile(thumbnail, options);
        if (
          chunks.length === 1 &&
          base64urlEncode(serializeBinaryFrame(chunks[0]!)).length <= available
        )
          return { chunks, file: thumbnail, dimensions: canvas.width + ' × ' + canvas.height };
      }
    }
    throw new BinaryError('Could not fit this image. Try a smaller picture.');
  } finally {
    source.release();
  }
}
