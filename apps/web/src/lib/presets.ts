import {
  analyzeQrByteCapacity,
  buildContactPayload,
  buildEmailPayload,
  buildEventPayload,
  buildGeoPayload,
  buildPhonePayload,
  buildSmsPayload,
  buildUnlockUrl,
  buildWifiPayload,
  describeQrOverflow,
  encryptString,
  ENCRYPTED_MAGIC,
  inspectUnlockOrigin,
  OmniQrError,
  type ErrorCorrectionLevel,
  type QrCapacityAnalysis,
  type WifiSecurity,
} from '@omniqr/core';

export type StructuredMode =
  'wifi' | 'contact' | 'email' | 'sms' | 'phone' | 'location' | 'event' | 'secure' | 'artistic';
export type ContentMode = 'text' | StructuredMode;

export interface ContentModeDefinition {
  readonly id: ContentMode;
  readonly label: string;
}

export const CONTENT_MODES: readonly ContentModeDefinition[] = [
  { id: 'text', label: 'Text' },
  { id: 'wifi', label: 'Wi-Fi' },
  { id: 'contact', label: 'Contact' },
  { id: 'email', label: 'Email' },
  { id: 'sms', label: 'SMS' },
  { id: 'phone', label: 'Phone' },
  { id: 'location', label: 'Place' },
  { id: 'event', label: 'Event' },
  { id: 'secure', label: 'Secure' },
  { id: 'artistic', label: 'Artistic' },
];

export const MODE_STATUS: Readonly<Record<StructuredMode, string>> = {
  wifi: 'Wi-Fi join code',
  contact: 'Contact card · vCard',
  email: 'Email link',
  sms: 'SMS link',
  phone: 'Phone link',
  location: 'Location link',
  event: 'Calendar event · iCalendar',
  secure: 'Encrypted payload · OmniQR Secure',
  artistic: 'Artistic QR · embedded image',
};

export interface PresetResult {
  readonly payload: string;
  readonly error: string | null;
}

const INCOMPLETE: PresetResult = { payload: '', error: null };

function attempt(build: () => string): PresetResult {
  try {
    return { payload: build(), error: null };
  } catch (error) {
    return {
      payload: '',
      error:
        error instanceof OmniQrError
          ? error.message
          : 'These details could not be encoded. Check them and try again.',
    };
  }
}

export interface WifiValues {
  readonly ssid: string;
  readonly password: string;
  readonly security: WifiSecurity;
  readonly hidden: boolean;
}

export const INITIAL_WIFI: WifiValues = {
  ssid: '',
  password: '',
  security: 'WPA',
  hidden: false,
};

export function buildWifi(values: WifiValues): PresetResult {
  if (values.ssid.trim().length === 0) return INCOMPLETE;
  if (values.security !== 'nopass' && values.password.length === 0) return INCOMPLETE;
  return attempt(() => buildWifiPayload(values));
}

export interface ContactValues {
  readonly firstName: string;
  readonly lastName: string;
  readonly organization: string;
  readonly title: string;
  readonly phone: string;
  readonly email: string;
  readonly website: string;
  readonly address: string;
  readonly note: string;
}

export const INITIAL_CONTACT: ContactValues = {
  firstName: '',
  lastName: '',
  organization: '',
  title: '',
  phone: '',
  email: '',
  website: '',
  address: '',
  note: '',
};

export function buildContact(values: ContactValues): PresetResult {
  if (values.firstName.trim().length === 0) return INCOMPLETE;
  return attempt(() => buildContactPayload(values));
}

export interface EmailValues {
  readonly to: string;
  readonly subject: string;
  readonly body: string;
}

export const INITIAL_EMAIL: EmailValues = { to: '', subject: '', body: '' };

export function buildEmail(values: EmailValues): PresetResult {
  if (values.to.trim().length === 0) return INCOMPLETE;
  return attempt(() => buildEmailPayload(values));
}

export interface SmsValues {
  readonly number: string;
  readonly message: string;
}

export const INITIAL_SMS: SmsValues = { number: '', message: '' };

export function buildSms(values: SmsValues): PresetResult {
  if (values.number.trim().length === 0) return INCOMPLETE;
  return attempt(() => buildSmsPayload(values));
}

export interface PhoneValues {
  readonly number: string;
}

export const INITIAL_PHONE: PhoneValues = { number: '' };

export function buildPhone(values: PhoneValues): PresetResult {
  if (values.number.trim().length === 0) return INCOMPLETE;
  return attempt(() => buildPhonePayload(values));
}

export interface LocationValues {
  readonly latitude: string;
  readonly longitude: string;
}

export const INITIAL_LOCATION: LocationValues = { latitude: '', longitude: '' };

export function buildLocation(values: LocationValues): PresetResult {
  if (values.latitude.trim().length === 0 || values.longitude.trim().length === 0) {
    return INCOMPLETE;
  }

  return attempt(() =>
    buildGeoPayload({
      latitude: Number(values.latitude),
      longitude: Number(values.longitude),
    }),
  );
}

export interface EventValues {
  readonly title: string;
  readonly start: string;
  readonly end: string;
  readonly allDay: boolean;
  readonly timeZone: string;
  readonly location: string;
  readonly description: string;
  readonly organizerName: string;
  readonly organizerEmail: string;
  readonly url: string;
}

export const INITIAL_EVENT: EventValues = {
  title: '',
  start: '',
  end: '',
  allDay: false,
  timeZone: '',
  location: '',
  description: '',
  organizerName: '',
  organizerEmail: '',
  url: '',
};

/** Best-effort browser IANA time zone for prefilling the event form. */
export function defaultEventTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export function buildEvent(values: EventValues): PresetResult {
  if (values.title.trim().length === 0 || values.start.length === 0) return INCOMPLETE;

  return attempt(() =>
    buildEventPayload({
      title: values.title,
      // All-day values are calendar dates (YYYY-MM-DD); timed values are wall-clock
      // strings interpreted in the supplied IANA zone by the core builder.
      start: values.allDay ? values.start.slice(0, 10) : values.start,
      end: values.end ? (values.allDay ? values.end.slice(0, 10) : values.end) : undefined,
      allDay: values.allDay,
      timeZone: values.allDay ? undefined : values.timeZone.trim() || undefined,
      location: values.location,
      description: values.description,
      organizerName: values.organizerName,
      organizerEmail: values.organizerEmail,
      url: values.url,
    }),
  );
}

export type SecureMode = 'link' | 'offline';

export interface SecureValues {
  /** `offline` = omniqrsec: envelope (OmniQR scanner); `link` = HTTPS unlock-page URL. */
  readonly mode: SecureMode;
  readonly content: string;
  readonly password: string;
  readonly confirmPassword: string;
  readonly unlockPageUrl: string;
}

export const INITIAL_SECURE: SecureValues = {
  mode: 'offline',
  content: '',
  password: '',
  confirmPassword: '',
  unlockPageUrl: '',
};

export interface SecureReadiness {
  /** True when every field is present and the payload fits at this recovery level. */
  readonly ready: boolean;
  /** Actionable validation or capacity error, or null when there is nothing to report. */
  readonly error: string | null;
  /** Neutral guidance shown while the draft is incomplete. */
  readonly hint: string | null;
  readonly capacity: QrCapacityAnalysis | null;
  /** Exact payload length (UTF-8 bytes) the final QR will carry, when computable. */
  readonly payloadBytes: number | null;
  /** Mode A unlock URL shape (placeholder ciphertext is not included). */
  readonly unlockOrigin: string | null;
  readonly isLoopback: boolean;
}

/**
 * Length in characters of the unpadded base64url encoding of `byteLength`
 * bytes. The AES-GCM envelope has a fixed overhead, so the encrypted payload
 * length is known before Argon2id runs.
 */
export function base64UrlLength(byteLength: number): number {
  const full = Math.floor(byteLength / 3) * 4;
  const remainder = byteLength % 3;
  const tail = remainder === 0 ? 0 : remainder + 1;
  return full + tail;
}

/** Exact envelope and Mode A URL lengths for a given plaintext. */
export function securePayloadSizes(
  values: Pick<SecureValues, 'content' | 'mode' | 'unlockPageUrl'>,
): {
  readonly envelopeBytes: number;
  readonly unlockOrigin: string | null;
  readonly isLoopback: boolean;
  readonly unlockOriginError: string | null;
} {
  const plainBytes = new TextEncoder().encode(values.content).byteLength;
  // version (1) + salt (16) + nonce (12) + ciphertext + tag (16) = 45 + plaintext
  const binaryBytes = 1 + 16 + 12 + plainBytes + 16;
  const bodyChars = base64UrlLength(binaryBytes);
  const envelopeBytes = ENCRYPTED_MAGIC.length + bodyChars;

  if (values.mode !== 'link') {
    return {
      envelopeBytes,
      unlockOrigin: null,
      isLoopback: false,
      unlockOriginError: null,
    };
  }

  const origin = inspectUnlockOrigin(values.unlockPageUrl);
  if (!origin.valid) {
    return {
      envelopeBytes,
      unlockOrigin: null,
      isLoopback: origin.isLoopback,
      unlockOriginError: origin.error ?? 'Enter a valid unlock page URL.',
    };
  }

  // `${origin}#v1.${body}`: '#' + 'v1.' is 4 ASCII characters.
  return {
    envelopeBytes,
    unlockOrigin: origin.normalizedUrl,
    isLoopback: origin.isLoopback,
    unlockOriginError: null,
  };
}

/**
 * Validates a secure draft and preflights exact byte capacity without running
 * Argon2id or encrypting anything. Used for live guidance and to refuse
 * over-capacity links instead of truncating them.
 */
export function checkSecureReadiness(
  values: SecureValues,
  errorCorrectionLevel: ErrorCorrectionLevel,
): SecureReadiness {
  const base = {
    capacity: null,
    payloadBytes: null,
    unlockOrigin: null,
    isLoopback: false,
  } as const;

  if (values.mode === 'link') {
    const origin = inspectUnlockOrigin(values.unlockPageUrl);
    if (values.unlockPageUrl.trim().length > 0 && !origin.valid) {
      return {
        ...base,
        ready: false,
        error: origin.error ?? 'Enter a valid unlock page URL.',
        hint: null,
        isLoopback: origin.isLoopback,
      };
    }
  }

  if (values.content.trim().length === 0) {
    return { ...base, ready: false, error: null, hint: 'Enter the content to encrypt.' };
  }

  if (values.mode === 'link' && values.unlockPageUrl.trim().length === 0) {
    return {
      ...base,
      ready: false,
      error: null,
      hint: 'Enter the HTTPS address of the OmniQR unlock page to build a smartphone link.',
    };
  }

  if (values.password.length === 0) {
    return { ...base, ready: false, error: null, hint: 'Enter a password to encrypt the content.' };
  }
  if (values.confirmPassword.length === 0) {
    return { ...base, ready: false, error: null, hint: 'Re-enter the password to confirm it.' };
  }
  if (values.password !== values.confirmPassword) {
    return { ...base, ready: false, error: 'Passwords do not match.', hint: null };
  }

  const sizes = securePayloadSizes(values);
  if (values.mode === 'link' && sizes.unlockOriginError !== null) {
    return {
      ...base,
      ready: false,
      error: sizes.unlockOriginError,
      hint: null,
      isLoopback: sizes.isLoopback,
    };
  }

  const payloadBytes =
    values.mode === 'link' && sizes.unlockOrigin !== null
      ? sizes.unlockOrigin.length + 4 + (sizes.envelopeBytes - ENCRYPTED_MAGIC.length)
      : sizes.envelopeBytes;
  const capacity = analyzeQrByteCapacity(payloadBytes, errorCorrectionLevel);

  if (!capacity.fits) {
    const overflow = describeQrOverflow(capacity);
    const alternate =
      values.mode === 'link'
        ? ' Mode B (Offline encrypted) produces a shorter payload that OmniQR’s scanner can unlock.'
        : '';
    return {
      ready: false,
      error: `${overflow}${alternate}`,
      hint: null,
      capacity,
      payloadBytes,
      unlockOrigin: sizes.unlockOrigin,
      isLoopback: sizes.isLoopback,
    };
  }

  return {
    ready: true,
    error: null,
    hint: null,
    capacity,
    payloadBytes,
    unlockOrigin: sizes.unlockOrigin,
    isLoopback: sizes.isLoopback,
  };
}

/**
 * Encrypts content with AES-256-GCM + Argon2id and returns the exact QR
 * payload: either a Mode A smartphone unlock URL (`…/unlock.html#v1.<body>`) or
 * a Mode B `omniqrsec:` envelope. Never truncates; over-capacity drafts fail
 * validation before Argon2id runs.
 */
export async function buildSecurePayload(
  values: SecureValues,
  errorCorrectionLevel: ErrorCorrectionLevel = 'M',
): Promise<PresetResult> {
  const readiness = checkSecureReadiness(values, errorCorrectionLevel);
  if (!readiness.ready) {
    return { payload: '', error: readiness.error };
  }

  try {
    const envelope = await encryptString(values.content, values.password);
    const payload =
      values.mode === 'link' ? buildUnlockUrl(envelope, values.unlockPageUrl) : envelope;
    return { payload, error: null };
  } catch (error) {
    return {
      payload: '',
      error:
        error instanceof OmniQrError
          ? error.message
          : 'Encryption failed in this browser. Check the fields and try again.',
    };
  }
}
