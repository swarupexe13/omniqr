import {
  renderArtisticQr,
  type ArtisticPreset,
  type ArtisticRenderResult,
  type ImageConfig,
  type RgbaImage,
} from './artistic';
import {
  analyzeQrByteCapacity,
  analyzeQrCapacity,
  describeQrOverflow,
  type QrCapacityAnalysis,
} from './capacity';
import { createClassicQr } from './classic';
import { decodeClassicQr } from './decode';
import { OmniQrError } from './errors';
import { rasterizeQr, type QrRaster } from './raster';
import { encryptString, parseUnlockUrl, ENCRYPTED_MAGIC } from './secure';
import type { ErrorCorrectionLevel, QrMatrix } from './types';

export type PayloadKind =
  | 'link'
  | 'wifi'
  | 'contact'
  | 'event'
  | 'email'
  | 'sms'
  | 'phone'
  | 'location'
  | 'secure'
  | 'secure-link'
  | 'text';

export type PayloadCompatibility = 'standard' | 'unlock-link' | 'omniqr-only';

export interface PayloadClassification {
  readonly kind: PayloadKind;
  readonly label: string;
  readonly compatibility: PayloadCompatibility;
  /** Short, honest compatibility sentence suitable for status UI. */
  readonly compatibilityLabel: string;
  readonly requiresOmniQr: boolean;
}

/**
 * Classifies a payload without executing or rewriting it. The exact payload
 * remains the only source of truth for encoding, verification, and export.
 */
export function classifyPayload(payload: string): PayloadClassification {
  const trimmed = payload.trim();

  if (trimmed.startsWith(ENCRYPTED_MAGIC)) {
    return {
      kind: 'secure',
      label: 'Encrypted content · OmniQR Secure',
      compatibility: 'omniqr-only',
      compatibilityLabel:
        'OmniQR-only · encrypted envelope. Ordinary cameras show ciphertext; scan it in OmniQR to unlock with the password.',
      requiresOmniQr: true,
    };
  }

  if (/^https?:\/\//i.test(trimmed)) {
    if (parseUnlockUrl(trimmed).ok) {
      return {
        kind: 'secure-link',
        label: 'Password-protected link · OmniQR unlock page',
        compatibility: 'unlock-link',
        compatibilityLabel:
          'Smartphone link · opens the OmniQR unlock page. The password is entered there; the link carries only ciphertext.',
        requiresOmniQr: false,
      };
    }
    try {
      new URL(trimmed);
      return {
        kind: 'link',
        label: 'Web link',
        compatibility: 'standard',
        compatibilityLabel: 'Standard QR · opens in any phone camera or QR app.',
        requiresOmniQr: false,
      };
    } catch {
      // Fall through to plain text.
    }
  }

  if (/^wifi:/i.test(trimmed)) {
    return {
      kind: 'wifi',
      label: 'Wi-Fi network',
      compatibility: 'standard',
      compatibilityLabel: 'Standard Wi-Fi QR content · support varies by phone camera.',
      requiresOmniQr: false,
    };
  }
  if (/^begin:vcard/i.test(trimmed)) {
    return {
      kind: 'contact',
      label: 'Contact card',
      compatibility: 'standard',
      compatibilityLabel: 'Standard vCard QR content · opens in the contacts app on most phones.',
      requiresOmniQr: false,
    };
  }
  if (/^begin:vcalendar/i.test(trimmed) || /^begin:vevent/i.test(trimmed)) {
    return {
      kind: 'event',
      label: 'Calendar event (iCalendar)',
      compatibility: 'standard',
      compatibilityLabel:
        'Standard iCalendar content · phone cameras do not automatically create events; import varies by scanner app.',
      requiresOmniQr: false,
    };
  }
  if (/^mailto:/i.test(trimmed)) {
    return {
      kind: 'email',
      label: 'Email link',
      compatibility: 'standard',
      compatibilityLabel: 'Standard mailto link · opens the mail app.',
      requiresOmniQr: false,
    };
  }
  if (/^smsto:/i.test(trimmed)) {
    return {
      kind: 'sms',
      label: 'SMS link',
      compatibility: 'standard',
      compatibilityLabel: 'Standard SMS link · support varies by scanner app.',
      requiresOmniQr: false,
    };
  }
  if (/^tel:/i.test(trimmed)) {
    return {
      kind: 'phone',
      label: 'Phone link',
      compatibility: 'standard',
      compatibilityLabel: 'Standard tel link · opens the dialler.',
      requiresOmniQr: false,
    };
  }
  if (/^geo:/i.test(trimmed)) {
    return {
      kind: 'location',
      label: 'Location',
      compatibility: 'standard',
      compatibilityLabel: 'Standard geo link · opens the preferred maps app.',
      requiresOmniQr: false,
    };
  }

  return {
    kind: 'text',
    label: 'Plain text',
    compatibility: 'standard',
    compatibilityLabel: 'Standard QR · readable by ordinary scanners.',
    requiresOmniQr: false,
  };
}

export interface QrEncodeOptions {
  readonly errorCorrectionLevel?: ErrorCorrectionLevel;
  /** Square output edge for the verification raster. Defaults to 1024. */
  readonly targetSize?: number;
  readonly margin?: number;
}

export interface QrVerification {
  readonly verified: true;
  readonly decoder: 'jsqr';
  readonly version: number | null;
}

export interface QrEncodeArtifact {
  /** The exact text encoded in the QR code. Never truncated. */
  readonly payload: string;
  readonly matrix: QrMatrix;
  /** A verified raster rendered from the matrix; preview and export use it. */
  readonly raster: QrRaster;
  readonly capacity: QrCapacityAnalysis;
  readonly verification: QrVerification;
  readonly compatibility: PayloadClassification;
}

/**
 * Core generation pipeline for standard QR codes:
 * capacity analysis → encoding → rasterisation → independent decode
 * verification. Throws before returning anything that does not decode back to
 * the exact payload.
 */
export function encodeQr(payload: string, options: QrEncodeOptions = {}): QrEncodeArtifact {
  if (payload.length === 0) {
    throw new OmniQrError('EMPTY_INPUT', 'Enter some text or a link to generate a QR code.');
  }

  const errorCorrectionLevel = options.errorCorrectionLevel ?? 'M';
  const capacity = analyzeQrCapacity(payload, errorCorrectionLevel);
  const matrix = createClassicQr(payload, { errorCorrectionLevel });
  const raster = rasterizeQr(matrix, {
    margin: options.margin ?? 4,
    targetSize: options.targetSize ?? 1024,
  });
  const decoded = decodeClassicQr(raster.data, raster.width, raster.height);
  if (!decoded || decoded.text !== payload) {
    throw new OmniQrError(
      'VERIFICATION_FAILED',
      'The generated QR code did not pass independent verification. Nothing was exported.',
    );
  }

  return {
    payload,
    matrix,
    raster,
    capacity,
    verification: {
      verified: true,
      decoder: 'jsqr',
      version: decoded.version ?? matrix.version,
    },
    compatibility: classifyPayload(payload),
  };
}

export interface QrGenerationRequest {
  readonly payload: string;
  readonly errorCorrectionLevel: ErrorCorrectionLevel;
  readonly targetSize?: number;
  /** Optional password. When set, the plaintext is encrypted before encoding. */
  readonly password?: string;
  readonly artistic?: {
    readonly image: RgbaImage;
    readonly config: ImageConfig;
    readonly preset?: ArtisticPreset;
  };
}

export interface QrGenerationResult {
  /** Exact payload placed in the QR code (the envelope when encrypted). */
  readonly payload: string;
  readonly encrypted: boolean;
  readonly compatibility: PayloadClassification;
  readonly capacity: QrCapacityAnalysis;
  readonly verification: QrVerification;
  readonly classic?: QrEncodeArtifact;
  readonly artistic?: ArtisticRenderResult;
}

const textEncoder = new TextEncoder();

/**
 * Exact length of the `omniqrsec:` envelope for a UTF-8 plaintext: fixed
 * header (1 version + 16 salt + 12 nonce + 16 tag = 45 bytes) plus base64url.
 */
function encryptedEnvelopeBytes(plainBytes: number): number {
  const binaryBytes = 45 + plainBytes;
  const fullGroups = Math.floor(binaryBytes / 3) * 4;
  const remainder = binaryBytes % 3;
  const tail = remainder === 0 ? 0 : remainder + 1;
  return ENCRYPTED_MAGIC.length + fullGroups + tail;
}

/**
 * Shared asynchronous pipeline for every generator:
 * validate → optional encryption → capacity → encoding/artistic render →
 * independent decode verification. The returned payload is the single source
 * of truth for preview, export, and history.
 */
export async function generateQrPipeline(
  request: QrGenerationRequest,
): Promise<QrGenerationResult> {
  if (request.payload.length === 0) {
    throw new OmniQrError('EMPTY_INPUT', 'Enter some text or a link to generate a QR code.');
  }
  if (request.password !== undefined && request.password.length === 0) {
    throw new OmniQrError('INVALID_OPTIONS', 'Enter a password to encrypt the content.');
  }

  const targetSize = request.targetSize ?? 1024;
  let payload = request.payload;
  let encrypted = false;

  if (request.password !== undefined) {
    // Refuse over-capacity encrypted requests before running the memory-hard
    // Argon2id derivation; the envelope length is deterministic.
    const expectedBytes = encryptedEnvelopeBytes(textEncoder.encode(request.payload).byteLength);
    const preflight = analyzeQrByteCapacity(expectedBytes, request.errorCorrectionLevel);
    if (!preflight.fits) {
      throw new OmniQrError('TOO_LONG', describeQrOverflow(preflight));
    }
    payload = await encryptString(request.payload, request.password);
    encrypted = true;
  }

  const capacity = analyzeQrCapacity(payload, request.errorCorrectionLevel);
  const compatibility = classifyPayload(payload);

  if (request.artistic) {
    const artistic = renderArtisticQr({
      payload,
      errorCorrectionLevel: request.errorCorrectionLevel,
      image: request.artistic.image,
      config: request.artistic.config,
      preset: request.artistic.preset,
      targetSize,
    });
    return {
      payload,
      encrypted,
      compatibility,
      capacity,
      verification: {
        verified: true,
        decoder: 'jsqr',
        version: artistic.matrix.version,
      },
      artistic,
    };
  }

  const classic = encodeQr(payload, {
    errorCorrectionLevel: request.errorCorrectionLevel,
    targetSize,
  });
  return {
    payload,
    encrypted,
    compatibility,
    capacity,
    verification: classic.verification,
    classic,
  };
}
