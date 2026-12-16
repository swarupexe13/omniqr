import { decodeClassicQr } from '@omniqr/core';

/** Images are read in the browser only; this is a local resource limit, not a server rule. */
export const MAX_SCAN_FILE_BYTES = 20 * 1024 * 1024;
export const MAX_IMAGE_DIMENSION = 1600;
export const MAX_CAMERA_DIMENSION = 1280;

export const SUPPORTED_IMAGE_TYPES = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'image/bmp',
] as const;

export const SCAN_ACCEPT = SUPPORTED_IMAGE_TYPES.join(',');

const SUPPORTED_TYPES = new Set<string>(SUPPORTED_IMAGE_TYPES);
const SUPPORTED_EXTENSION = /\.(png|jpe?g|webp|gif|bmp)$/i;

export class ScanError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ScanError';
  }
}

export function isSupportedImageFile(file: File): boolean {
  if (SUPPORTED_TYPES.has(file.type.toLowerCase())) {
    return true;
  }

  // Some drag-and-drop sources omit the MIME type but keep the filename.
  return file.type === '' && SUPPORTED_EXTENSION.test(file.name);
}

export function validateScanFile(file: File): void {
  if (!isSupportedImageFile(file)) {
    throw new ScanError('Choose a PNG, JPEG, WebP, GIF, or BMP image.');
  }
  if (file.size === 0) {
    throw new ScanError('This image file is empty.');
  }
  if (file.size > MAX_SCAN_FILE_BYTES) {
    throw new ScanError('This image is larger than 20 MB. Choose a smaller image.');
  }
}

/** Decodes RGBA pixels. Returns null when no readable standard QR code is present. */
export function decodeImagePixels(
  data: Uint8ClampedArray,
  width: number,
  height: number,
): string | null {
  return decodeClassicQr(data, width, height)?.text ?? null;
}

export function describeCameraError(error: unknown): string {
  const name = error instanceof Error ? error.name : '';

  switch (name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return 'Camera access was blocked. Allow camera permission in the browser, or choose an image instead.';
    case 'NotFoundError':
    case 'OverconstrainedError':
      return 'No usable camera was found on this device. Choose an image instead.';
    case 'NotReadableError':
      return 'The camera is unavailable. Another application may be using it.';
    default:
      return 'The camera could not start. Try again, or choose an image instead.';
  }
}

export type ScannedKind =
  'link' | 'wifi' | 'contact' | 'event' | 'email' | 'sms' | 'phone' | 'location' | 'text';

export interface ScannedPayloadDescription {
  readonly kind: ScannedKind;
  readonly label: string;
}

/**
 * Labels common payload schemas without interpreting, executing, or rewriting
 * them. The raw decoded text remains the only source of truth.
 */
export function describeScannedPayload(text: string): ScannedPayloadDescription {
  const trimmed = text.trim();

  if (/^https?:\/\//i.test(trimmed)) {
    try {
      new URL(trimmed);
      return { kind: 'link', label: 'Web link' };
    } catch {
      // A URL-like string that cannot be parsed is still just text.
    }
  }
  if (/^wifi:/i.test(trimmed)) return { kind: 'wifi', label: 'Wi-Fi network' };
  if (/^begin:vcard/i.test(trimmed)) return { kind: 'contact', label: 'Contact card' };
  if (/^begin:vevent/i.test(trimmed)) return { kind: 'event', label: 'Calendar event' };
  if (/^mailto:/i.test(trimmed)) return { kind: 'email', label: 'Email link' };
  if (/^smsto:/i.test(trimmed)) return { kind: 'sms', label: 'SMS link' };
  if (/^tel:/i.test(trimmed)) return { kind: 'phone', label: 'Phone link' };
  if (/^geo:/i.test(trimmed)) return { kind: 'location', label: 'Location' };
  return { kind: 'text', label: 'Text' };
}
