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

export type EventPayloadInput = {
  readonly title: string;
  /** A Date (absolute instant), ISO date-time with offset, date-time without offset in timeZone, or date-only when allDay. */
  readonly start: Date | string;
  readonly end?: Date | string;
  readonly allDay?: boolean;
  /** IANA time zone for wall-clock start/end strings; defaults to UTC. */
  readonly timeZone?: string;
  readonly location?: string;
  readonly description?: string;
  readonly organizerName?: string;
  readonly organizerEmail?: string;
  readonly url?: string;
  readonly uid?: string;
  readonly dtstamp?: Date;
};

interface WallTime {
  readonly year: number;
  readonly month: number;
  readonly day: number;
  readonly hour: number;
  readonly minute: number;
  readonly second: number;
}

interface CalendarDate {
  readonly year: number;
  readonly month: number;
  readonly day: number;
}

const DATE_ONLY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const LOCAL_DATETIME_PATTERN = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/;
const OFFSET_DATETIME_PATTERN = /(?:Z|[+-]\d{2}:?\d{2})$/i;

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

function pad4(value: number): string {
  return String(value).padStart(4, '0');
}

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (year < 1 || year > 9999 || month < 1 || month > 12 || day < 1 || day > 31) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
}

function parseDateOnly(value: string, fieldLabel: string): CalendarDate {
  const match = DATE_ONLY_PATTERN.exec(value.trim());
  if (!match) {
    invalidField(`Enter ${fieldLabel} as a full date (YYYY-MM-DD).`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (!isValidCalendarDate(year, month, day)) {
    invalidField(`Enter a valid ${fieldLabel}.`);
  }
  return { year, month, day };
}

function parseAllDayInput(value: Date | string, fieldLabel: string): CalendarDate {
  if (value instanceof Date) {
    if (!Number.isFinite(value.getTime())) invalidField(`Enter a valid ${fieldLabel}.`);
    return {
      year: value.getUTCFullYear(),
      month: value.getUTCMonth() + 1,
      day: value.getUTCDate(),
    };
  }
  return parseDateOnly(value, fieldLabel);
}

function assertTimeZone(timeZone: string | undefined): string {
  const zone = (timeZone ?? 'UTC').trim() || 'UTC';
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone }).format(new Date(0));
  } catch {
    invalidField(`Enter a valid IANA time zone, such as Europe/London or America/New_York.`);
  }
  return zone;
}

const wallTimeFormatters = new Map<string, Intl.DateTimeFormat>();

function partsInTimeZone(instant: Date, timeZone: string): WallTime {
  let formatter = wallTimeFormatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    wallTimeFormatters.set(timeZone, formatter);
  }
  const values: Record<string, number> = {};
  for (const part of formatter.formatToParts(instant)) {
    if (part.type !== 'literal') values[part.type] = Number(part.value);
  }
  return {
    year: values.year ?? 0,
    month: values.month ?? 0,
    day: values.day ?? 0,
    hour: values.hour ?? 0,
    minute: values.minute ?? 0,
    second: values.second ?? 0,
  };
}

function wallTimeAsUtcMillis(wall: WallTime): number {
  return Date.UTC(wall.year, wall.month - 1, wall.day, wall.hour, wall.minute, wall.second);
}

function sameWallTime(a: WallTime, b: WallTime): boolean {
  return (
    a.year === b.year &&
    a.month === b.month &&
    a.day === b.day &&
    a.hour === b.hour &&
    a.minute === b.minute &&
    a.second === b.second
  );
}

/**
 * Converts a wall-clock time in an IANA zone to an absolute instant, resolving
 * daylight-saving offsets and rejecting local times skipped by spring-forward.
 */
function wallTimeToInstant(wall: WallTime, timeZone: string): Date {
  const guess = wallTimeAsUtcMillis(wall);
  const candidates: number[] = [];
  let cursor = guess;

  for (let iteration = 0; iteration < 4; iteration += 1) {
    const offset = wallTimeAsUtcMillis(partsInTimeZone(new Date(cursor), timeZone)) - cursor;
    const candidate = guess - offset;
    if (!candidates.includes(candidate)) candidates.push(candidate);
    cursor = candidate;
  }

  for (const candidate of candidates) {
    if (sameWallTime(partsInTimeZone(new Date(candidate), timeZone), wall)) {
      return new Date(candidate);
    }
  }

  invalidField(
    `That local time does not exist in ${timeZone} because of a daylight-saving change. Choose another time.`,
  );
}

function parseLocalDateTime(value: string): WallTime | null {
  const match = LOCAL_DATETIME_PATTERN.exec(value.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = match[6] ? Number(match[6]) : 0;
  if (
    !isValidCalendarDate(year, month, day) ||
    hour < 0 ||
    hour > 23 ||
    minute < 0 ||
    minute > 59 ||
    second < 0 ||
    second > 59
  ) {
    return null;
  }
  return { year, month, day, hour, minute, second };
}

function parseTimedInput(
  value: Date | string,
  timeZone: string,
  fieldLabel: 'start time' | 'end time',
): Date {
  if (value instanceof Date) {
    if (!Number.isFinite(value.getTime())) invalidField(`Enter a valid ${fieldLabel}.`);
    return value;
  }

  const trimmed = value.trim();
  if (trimmed.length === 0) invalidField(`Enter a valid ${fieldLabel}.`);

  const wall = parseLocalDateTime(trimmed);
  if (wall) {
    // For an ambiguous fall-back hour this resolves to the earlier occurrence.
    return wallTimeToInstant(wall, timeZone);
  }

  if (OFFSET_DATETIME_PATTERN.test(trimmed)) {
    const parsed = new Date(trimmed);
    if (!Number.isFinite(parsed.getTime())) invalidField(`Enter a valid ${fieldLabel}.`);
    return parsed;
  }

  invalidField(`Enter a valid ${fieldLabel}.`);
}

function formatIcalUtc(value: Date): string {
  const iso = value.toISOString();
  return `${iso.slice(0, 4)}${iso.slice(5, 7)}${iso.slice(8, 10)}T${iso.slice(11, 13)}${iso.slice(14, 16)}${iso.slice(17, 19)}Z`;
}

function formatIcalDate(date: CalendarDate): string {
  return `${pad4(date.year)}${pad2(date.month)}${pad2(date.day)}`;
}

function addDays(date: CalendarDate, days: number): CalendarDate {
  const shifted = new Date(Date.UTC(date.year, date.month - 1, date.day + days));
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
  };
}

/** RFC 6868 parameter-value encoding, quoted when delimiters are present. */
function formatParameterValue(value: string): string {
  const encoded = value
    .replace(/\r\n|\r|\n/g, ' ')
    .replace(/\^/g, '^^')
    .replace(/"/g, "^'");
  return /[:;,"]/.test(encoded) ? `"${encoded}"` : encoded;
}

function generateUid(): string {
  const cryptoApi = globalThis.crypto;
  if (cryptoApi && typeof cryptoApi.randomUUID === 'function') {
    return `${cryptoApi.randomUUID()}@omniqr.local`;
  }
  const random = Math.random().toString(36).slice(2, 12);
  return `${Date.now().toString(36)}-${random}@omniqr.local`;
}

/**
 * Builds a complete RFC 5545 iCalendar object (VCALENDAR + VEVENT) suitable for
 * an event QR code or .ics download. Timed values are converted from the
 * supplied IANA wall-clock zone to UTC; all-day events use VALUE=DATE with an
 * exclusive DTEND. Lines use CRLF endings and fold to at most 75 UTF-8 octets.
 */
export function buildEventPayload(input: EventPayloadInput): string {
  const title = input.title.trim();
  if (title.length === 0) {
    invalidField('Enter an event title.');
  }

  const allDay = input.allDay ?? false;
  const timeZone = allDay ? 'UTC' : assertTimeZone(input.timeZone);

  let dtstartLine: string;
  let dtendLine: string | null = null;

  if (allDay) {
    const startDate = parseAllDayInput(input.start, 'start date');
    if (input.end !== undefined && input.end !== '') {
      const endDate = parseAllDayInput(input.end, 'end date');
      const startOrdinal = Date.UTC(startDate.year, startDate.month - 1, startDate.day);
      const endOrdinal = Date.UTC(endDate.year, endDate.month - 1, endDate.day);
      if (endOrdinal < startOrdinal) {
        invalidField('The end date must be on or after the start date.');
      }
      dtstartLine = `DTSTART;VALUE=DATE:${formatIcalDate(startDate)}`;
      dtendLine = `DTEND;VALUE=DATE:${formatIcalDate(addDays(endDate, 1))}`;
    } else {
      dtstartLine = `DTSTART;VALUE=DATE:${formatIcalDate(startDate)}`;
      dtendLine = `DTEND;VALUE=DATE:${formatIcalDate(addDays(startDate, 1))}`;
    }
  } else {
    if (typeof input.start === 'string' && input.start.trim().length === 0) {
      invalidField('Enter a valid start time.');
    }
    const startInstant = parseTimedInput(input.start, timeZone, 'start time');
    dtstartLine = `DTSTART:${formatIcalUtc(startInstant)}`;

    if (input.end !== undefined && input.end !== '') {
      const endInstant = parseTimedInput(input.end, timeZone, 'end time');
      if (endInstant.getTime() <= startInstant.getTime()) {
        invalidField('The end time must be after the start time.');
      }
      dtendLine = `DTEND:${formatIcalUtc(endInstant)}`;
    }
  }

  const dtstamp = input.dtstamp ?? new Date();
  if (!Number.isFinite(dtstamp.getTime())) {
    invalidField('The calendar timestamp is invalid.');
  }

  const rawUid = input.uid?.trim();
  if (rawUid && /[\r\n]/.test(rawUid)) {
    invalidField('The event identifier must be a single line.');
  }

  const organizerName = (input.organizerName ?? '').trim();
  const organizerEmail = (input.organizerEmail ?? '').trim();
  if (organizerEmail.length > 0 && !isValidEmail(organizerEmail)) {
    invalidField('Enter a valid organizer email address.');
  }
  if (organizerName.length > 0 && organizerEmail.length === 0) {
    invalidField('Enter an organizer email address, or leave the organizer fields blank.');
  }

  const url = (input.url ?? '').trim();
  if (url.length > 0) {
    if (/[\r\n]/.test(url)) invalidField('Enter a valid event URL.');
    try {
      const parsedUrl = new URL(url);
      if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
        invalidField('Enter an event URL that starts with https:// or http://.');
      }
    } catch {
      invalidField('Enter a valid event URL that starts with https:// or http://.');
    }
  }

  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//OmniQR//Event QR//EN',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${rawUid || generateUid()}`,
    `DTSTAMP:${formatIcalUtc(dtstamp)}`,
    dtstartLine,
  ];

  if (dtendLine) lines.push(dtendLine);
  lines.push(`SUMMARY:${escapeTextValue(title)}`);

  if (input.location?.trim()) {
    lines.push(`LOCATION:${escapeTextValue(input.location.trim())}`);
  }
  if (input.description?.trim()) {
    lines.push(`DESCRIPTION:${escapeTextValue(input.description.trim())}`);
  }
  if (organizerEmail.length > 0) {
    const organizer = organizerName
      ? `ORGANIZER;CN=${formatParameterValue(organizerName)}:mailto:${organizerEmail}`
      : `ORGANIZER:mailto:${organizerEmail}`;
    lines.push(organizer);
  }
  if (url.length > 0) {
    lines.push(`URL:${url}`);
  }

  lines.push('END:VEVENT', 'END:VCALENDAR');
  // RFC 5545 §3.1 requires every content line, including the final
  // END:VCALENDAR line, to be terminated by CRLF.
  return `${foldLines(lines)}\r\n`;
}
