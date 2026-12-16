import { OmniQrError } from './errors';

/**
 * Builders for the structured text payloads understood by common scanner apps.
 * These produce ordinary standard QR content. They do not wrap the data in an
 * OmniQR container and provide no confidentiality.
 */

export const WIFI_SECURITY_TYPES = ['WPA', 'WEP', 'nopass'] as const;
export type WifiSecurity = (typeof WIFI_SECURITY_TYPES)[number];

export interface WifiPayloadInput {
  readonly ssid: string;
  readonly password?: string;
  readonly security?: WifiSecurity;
  readonly hidden?: boolean;
}

const textEncoder = new TextEncoder();
const WIFI_ESCAPE_PATTERN = /([\\;,:"])/g;

function invalidField(message: string): never {
  throw new OmniQrError('INVALID_FIELD', message);
}

function escapeWifiValue(value: string): string {
  return value.replace(WIFI_ESCAPE_PATTERN, '\\$1');
}

export function buildWifiPayload(input: WifiPayloadInput): string {
  const security = input.security ?? 'WPA';
  const ssid = input.ssid;

  if (!WIFI_SECURITY_TYPES.includes(security)) {
    invalidField('Choose a supported Wi-Fi security type.');
  }
  if (ssid.trim().length === 0) {
    invalidField('Enter a network name.');
  }

  const parts = [`T:${security};`, `S:${escapeWifiValue(ssid)};`];

  if (security === 'nopass') {
    if (input.password) {
      invalidField('An open network does not use a password.');
    }
  } else {
    const password = input.password ?? '';
    if (password.length === 0) {
      invalidField('Enter the Wi-Fi password.');
    }
    parts.push(`P:${escapeWifiValue(password)};`);
  }

  if (input.hidden) {
    parts.push('H:true;');
  }

  return `WIFI:${parts.join('')};`;
}

export interface ContactPayloadInput {
  readonly firstName: string;
  readonly lastName?: string;
  readonly organization?: string;
  readonly title?: string;
  readonly phone?: string;
  readonly email?: string;
  readonly website?: string;
  readonly address?: string;
  readonly note?: string;
}

const EMAIL_PATTERN =
  /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;

function isValidEmail(value: string): boolean {
  return EMAIL_PATTERN.test(value);
}

function escapeTextValue(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

/**
 * Folds a logical line to 75 UTF-8 octets or fewer, adding the required single
 * space at the start of each continuation line. Multi-byte characters are never
 * split.
 */
function foldLine(line: string, limit = 75): string {
  const segments: string[] = [];
  let current = '';
  let currentBytes = 0;
  let available = limit;

  for (const character of line) {
    const characterBytes = textEncoder.encode(character).length;
    if (currentBytes + characterBytes > available && currentBytes > 0) {
      segments.push(current);
      current = '';
      currentBytes = 0;
      available = limit - 1;
    }
    current += character;
    currentBytes += characterBytes;
  }

  segments.push(current);
  return segments.map((segment, index) => (index === 0 ? segment : ` ${segment}`)).join('\r\n');
}

function foldLines(lines: readonly string[]): string {
  return lines.map((line) => foldLine(line)).join('\r\n');
}

export function buildContactPayload(input: ContactPayloadInput): string {
  const firstName = input.firstName.trim();
  const lastName = (input.lastName ?? '').trim();
  const organization = (input.organization ?? '').trim();

  if (firstName.length === 0) {
    invalidField('Enter a first name.');
  }

  const email = (input.email ?? '').trim();
  if (email.length > 0 && !isValidEmail(email)) {
    invalidField('Enter a valid email address.');
  }

  const fullName = [firstName, lastName].filter(Boolean).join(' ');

  const lines = [
    'BEGIN:VCARD',
    'VERSION:3.0',
    `N:${escapeTextValue(lastName)};${escapeTextValue(firstName)};;;`,
    `FN:${escapeTextValue(fullName)}`,
  ];

  if (organization) {
    lines.push(`ORG:${escapeTextValue(organization)}`);
  }
  if (input.title?.trim()) {
    lines.push(`TITLE:${escapeTextValue(input.title.trim())}`);
  }
  if (input.phone?.trim()) {
    lines.push(`TEL:${escapeTextValue(input.phone.trim())}`);
  }
  if (email) {
    lines.push(`EMAIL:${escapeTextValue(email)}`);
  }
  if (input.website?.trim()) {
    lines.push(`URL:${escapeTextValue(input.website.trim())}`);
  }
  if (input.address?.trim()) {
    lines.push(`ADR:;;${escapeTextValue(input.address.trim())};;;;`);
  }
  if (input.note?.trim()) {
    lines.push(`NOTE:${escapeTextValue(input.note.trim())}`);
  }

  lines.push('END:VCARD');
  return foldLines(lines);
}

export interface EmailPayloadInput {
  readonly to: string;
  readonly subject?: string;
  readonly body?: string;
}

function encodeMailtoComponent(value: string): string {
  return encodeURIComponent(value).replace(
    /[!'()*]/g,
    (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

export function buildEmailPayload(input: EmailPayloadInput): string {
  const to = input.to.trim();
  if (!isValidEmail(to)) {
    invalidField('Enter a valid email address.');
  }

  const query: string[] = [];
  if (input.subject?.trim()) {
    query.push(`subject=${encodeMailtoComponent(input.subject)}`);
  }
  if (input.body?.trim()) {
    query.push(`body=${encodeMailtoComponent(input.body)}`);
  }

  return `mailto:${to}${query.length > 0 ? `?${query.join('&')}` : ''}`;
}

function normalizePhoneNumber(value: string): string {
  const normalized = value.replace(/[\s().-]/g, '');
  if (!/^\+?\d{3,15}$/.test(normalized)) {
    invalidField('Enter a phone number with 3 to 15 digits.');
  }
  return normalized;
}

export interface SmsPayloadInput {
  readonly number: string;
  readonly message?: string;
}

export function buildSmsPayload(input: SmsPayloadInput): string {
  const number = normalizePhoneNumber(input.number);
  const message = input.message ?? '';
  return message.length > 0 ? `SMSTO:${number}:${message}` : `SMSTO:${number}`;
}

export interface PhonePayloadInput {
  readonly number: string;
}

export function buildPhonePayload(input: PhonePayloadInput): string {
  return `tel:${normalizePhoneNumber(input.number)}`;
}

export interface GeoPayloadInput {
  readonly latitude: number;
  readonly longitude: number;
}

export function buildGeoPayload(input: GeoPayloadInput): string {
  if (!Number.isFinite(input.latitude) || input.latitude < -90 || input.latitude > 90) {
    invalidField('Enter a latitude between -90 and 90.');
  }
  if (!Number.isFinite(input.longitude) || input.longitude < -180 || input.longitude > 180) {
    invalidField('Enter a longitude between -180 and 180.');
  }

  return `geo:${input.latitude},${input.longitude}`;
}

export interface EventPayloadInput {
  readonly title: string;
  readonly start: Date;
  readonly end?: Date;
  readonly location?: string;
  readonly description?: string;
}

function formatIcalUtc(value: Date): string {
  const iso = value.toISOString();
  return `${iso.slice(0, 4)}${iso.slice(5, 7)}${iso.slice(8, 10)}T${iso.slice(11, 13)}${iso.slice(14, 16)}${iso.slice(17, 19)}Z`;
}

export function buildEventPayload(input: EventPayloadInput): string {
  const title = input.title.trim();
  if (title.length === 0) {
    invalidField('Enter an event title.');
  }
  if (!Number.isFinite(input.start.getTime())) {
    invalidField('Enter a valid start time.');
  }
  if (input.end) {
    if (!Number.isFinite(input.end.getTime())) {
      invalidField('Enter a valid end time.');
    }
    if (input.end.getTime() <= input.start.getTime()) {
      invalidField('The end time must be after the start time.');
    }
  }

  const lines = [
    'BEGIN:VEVENT',
    `SUMMARY:${escapeTextValue(title)}`,
    `DTSTART:${formatIcalUtc(input.start)}`,
  ];

  if (input.end) {
    lines.push(`DTEND:${formatIcalUtc(input.end)}`);
  }
  if (input.location?.trim()) {
    lines.push(`LOCATION:${escapeTextValue(input.location.trim())}`);
  }
  if (input.description?.trim()) {
    lines.push(`DESCRIPTION:${escapeTextValue(input.description.trim())}`);
  }

  lines.push('END:VEVENT');
  return foldLines(lines);
}
