import {
  base64urlDecode,
  BinaryError,
  decodeFrameFromText,
  reassembleChunks,
  MAX_SINGLE_QR_BYTES,
} from '@omniqr/core';

// Leave room for mobile readers with shorter URL limits than QR version 40.
export const PHONE_URL_BUDGET = 1900;
export function viewerPrefix(input: string) {
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    throw new BinaryError('Enter the HTTPS address of your OmniQR site.');
  }
  if (
    (url.protocol !== 'https:' && !(url.protocol === 'http:' && isLocalViewer(url.hostname))) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    !['/', '/image.html'].includes(url.pathname) ||
    url.origin.length > 300
  ) {
    throw new BinaryError(
      'Use the HTTPS origin of a trusted OmniQR site, without credentials, parameters or a path.',
    );
  }
  return url.origin + '/image.html#';
}
export function isLocalViewer(host: string) {
  return (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host === '[::1]' ||
    host === '0.0.0.0' ||
    host.startsWith('127.')
  );
}
export function frameTextOnly(value: string) {
  if (!/^https?:\/\//i.test(value)) return value;
  try {
    const url = new URL(value);
    if (url.pathname === '/image.html' && url.hash.startsWith('#T01RQg')) return url.hash.slice(1);
  } catch {
    /* Treat malformed links as ordinary text. */
  }
  return value;
}
export function looksLikeImageCode(text: string) {
  if (text.length > MAX_SINGLE_QR_BYTES) return false;
  return /^(?:T01RQg|data:image\/(?:png|jpeg|webp|gif);base64,|iVBORw0KGgo|\/9j\/|R0lGOD|UklGR)/i.test(
    frameTextOnly(text),
  );
}

export function rasterFile(data: Uint8Array) {
  const bytes = (start: number, end: number) => String.fromCharCode(...data.subarray(start, end));
  let type = '';
  if (bytes(0, 8) === '\x89PNG\r\n\x1a\n') type = 'png';
  else if (bytes(0, 3) === '\xff\xd8\xff') type = 'jpeg';
  else if (bytes(0, 4) === 'RIFF' && bytes(8, 12) === 'WEBP') type = 'webp';
  else if (['GIF87a', 'GIF89a'].includes(bytes(0, 6))) type = 'gif';
  if (!type) return null;
  return new File([new Uint8Array(data)], 'omniqr-image.' + type, { type: 'image/' + type });
}

export async function readImageCode(text: string) {
  if (!looksLikeImageCode(text)) return null;
  const raw = frameTextOnly(text);
  if (!raw.startsWith('T01RQg')) {
    try {
      return rasterFile(
        base64urlDecode(raw.replace(/^data:image\/(?:png|jpeg|webp|gif);base64,/i, '')),
      );
    } catch {
      return null;
    }
  }
  const frame = decodeFrameFromText(raw);
  if (frame.header.totalChunks !== 1)
    throw new BinaryError('This is part of a file. Use Files → Reassemble with all the codes.');
  // Cap automatic decompression separately from explicit file reassembly.
  const separator = frame.payload.indexOf(0);
  if (separator < 0) throw new BinaryError('Missing image information.');
  const meta = JSON.parse(new TextDecoder().decode(frame.payload.subarray(0, separator)));
  if (!Number.isSafeInteger(meta?.size) || meta.size < 1 || meta.size > 1024 * 1024)
    throw new BinaryError('Use Files → Reassemble to open this file.');
  const { data } = await reassembleChunks([frame]);
  return rasterFile(data);
}
