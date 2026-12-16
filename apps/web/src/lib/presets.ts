import {
  buildContactPayload,
  buildEmailPayload,
  buildEventPayload,
  buildGeoPayload,
  buildPhonePayload,
  buildSmsPayload,
  buildWifiPayload,
  encryptString,
  OmniQrError,
  type WifiSecurity,
  type ErrorCorrectionLevel,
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
  readonly location: string;
  readonly description: string;
}

export const INITIAL_EVENT: EventValues = {
  title: '',
  start: '',
  end: '',
  location: '',
  description: '',
};

export function buildEvent(values: EventValues): PresetResult {
  if (values.title.trim().length === 0 || values.start.length === 0) return INCOMPLETE;

  return attempt(() =>
    buildEventPayload({
      title: values.title,
      start: new Date(values.start),
      end: values.end ? new Date(values.end) : undefined,
      location: values.location,
      description: values.description,
    }),
  );
}

export interface SecureValues {
  readonly payload: string;
  readonly password: string;
  readonly confirmPassword: string;
}

export const INITIAL_SECURE: SecureValues = {
  payload: '',
  password: '',
  confirmPassword: '',
};

export async function buildSecure(values: SecureValues): Promise<PresetResult> {
  if (values.payload.trim().length === 0) return INCOMPLETE;
  if (values.password.length === 0) return INCOMPLETE;
  if (values.password !== values.confirmPassword) {
    return { payload: '', error: 'Passwords do not match' };
  }
  try {
    const encrypted = await encryptString(values.payload, values.password);
    return { payload: encrypted, error: null };
  } catch {
    return { payload: '', error: 'Encryption failed. Try again.' };
  }
}

export interface ArtisticValues {
  readonly payload: string;
  readonly errorCorrectionLevel: ErrorCorrectionLevel;
  readonly imageFile: File | null;
  readonly imagePreview: string | null;
  readonly scale: number;
  readonly offsetX: number;
  readonly offsetY: number;
  readonly cornerRadius: number;
  readonly opacity: number;
  readonly protectQuietZone: boolean;
}

export const INITIAL_ARTISTIC: ArtisticValues = {
  payload: '',
  errorCorrectionLevel: 'H',
  imageFile: null,
  imagePreview: null,
  scale: 0.2,
  offsetX: 0,
  offsetY: 0,
  cornerRadius: 0.1,
  opacity: 1.0,
  protectQuietZone: true,
};

export async function buildArtistic(values: ArtisticValues): Promise<PresetResult> {
  if (values.payload.trim().length === 0) return INCOMPLETE;
  if (!values.imageFile) return { payload: '', error: 'Please select an image to embed' };
  return INCOMPLETE; // Actual generation happens in the component via canvas
}
