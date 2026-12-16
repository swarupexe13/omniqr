export type InputKind = 'empty' | 'link' | 'text';

export interface DetectedInput {
  readonly kind: InputKind;
  readonly hostname: string | null;
  readonly secure: boolean;
}

const HTTP_URL = /^https?:\/\//i;

/**
 * Describes input for UI hints. It never rewrites the payload that gets encoded.
 */
export function detectInput(value: string): DetectedInput {
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return { kind: 'empty', hostname: null, secure: false };
  }

  if (HTTP_URL.test(trimmed)) {
    try {
      const url = new URL(trimmed);
      return {
        kind: 'link',
        hostname: url.hostname,
        secure: url.protocol === 'https:',
      };
    } catch {
      // Malformed URL-like input is still valid plain text.
    }
  }

  return { kind: 'text', hostname: null, secure: false };
}
