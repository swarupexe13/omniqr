/**
 * Small, presentation-only reader for the RFC 5545 payloads produced by
 * `buildEventPayload`. It never invents data: every field shown in the
 * calendar preview comes from the exact ICS string that gets encoded and
 * downloaded.
 */

export interface IcsPreview {
  readonly title: string;
  readonly allDay: boolean;
  /** UTC instant for timed events, parsed from DTSTART. */
  readonly start: Date | null;
  readonly end: Date | null;
  /** Calendar date (YYYY-MM-DD) for all-day events. */
  readonly startDate: string | null;
  /** Exclusive end date (YYYY-MM-DD) for all-day events. */
  readonly endDate: string | null;
  readonly location: string | null;
  readonly description: string | null;
  readonly organizer: string | null;
  readonly url: string | null;
  readonly uid: string | null;
}

/** Reverses RFC 5545 TEXT escaping (\n, \,, \;, \\). */
export function unescapeIcsText(value: string): string {
  return value.replace(/\\([\\,;nN])/g, (_match, character: string) => {
    if (character === 'n' || character === 'N') return '\n';
    return character;
  });
}

/** Unfolds CRLF + single-space/tab continuation lines per RFC 5545 §3.1. */
function unfold(content: string): string[] {
  const physical = content.replace(/\r\n/g, '\n').split('\n');
  const logical: string[] = [];
  for (const line of physical) {
    if ((line.startsWith(' ') || line.startsWith('\t')) && logical.length > 0) {
      logical[logical.length - 1] += line.slice(1);
    } else {
      logical.push(line);
    }
  }
  return logical;
}

function parseIcsUtc(value: string): Date | null {
  const match = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/.exec(value.trim());
  if (!match) return null;
  const date = new Date(
    Date.UTC(
      Number(match[1]),
      Number(match[2]) - 1,
      Number(match[3]),
      Number(match[4]),
      Number(match[5]),
      Number(match[6]),
    ),
  );
  return Number.isFinite(date.getTime()) ? date : null;
}

function parseIcsDate(value: string): string | null {
  const match = /^(\d{4})(\d{2})(\d{2})$/.exec(value.trim());
  if (!match) return null;
  return `${match[1]}-${match[2]}-${match[3]}`;
}

function formatOrganizer(property: string, value: string): string {
  const email = value.replace(/^mailto:/i, '');
  const cnMatch = /;CN=("([^"]*)"|[^;:]*)/i.exec(property);
  const name = cnMatch?.[2] ?? cnMatch?.[1]?.replace(/\^'/g, '"').replace(/\^\^/g, '^');
  return name ? `${name} (${email})` : email;
}

/**
 * Parses the VEVENT fields used by the preview card. Returns null when the
 * payload has no SUMMARY inside a VEVENT.
 */
export function parseIcsPreview(payload: string): IcsPreview | null {
  const lines = unfold(payload);
  let inEvent = false;
  let foundEvent = false;
  let title: string | null = null;
  let allDay = false;
  let start: Date | null = null;
  let end: Date | null = null;
  let startDate: string | null = null;
  let endDate: string | null = null;
  let location: string | null = null;
  let description: string | null = null;
  let organizer: string | null = null;
  let url: string | null = null;
  let uid: string | null = null;

  for (const line of lines) {
    if (line === 'BEGIN:VEVENT') {
      inEvent = true;
      foundEvent = true;
      continue;
    }
    if (line === 'END:VEVENT') {
      inEvent = false;
      continue;
    }
    if (!inEvent) continue;

    const separator = line.indexOf(':');
    if (separator < 0) continue;
    const property = line.slice(0, separator);
    const value = line.slice(separator + 1);
    const name = property.split(';')[0]?.toUpperCase() ?? '';

    switch (name) {
      case 'UID':
        uid = value;
        break;
      case 'DTSTART':
        if (/VALUE=DATE(?!TIME)/i.test(property)) {
          allDay = true;
          startDate = parseIcsDate(value);
        } else {
          start = parseIcsUtc(value);
        }
        break;
      case 'DTEND':
        if (/VALUE=DATE(?!TIME)/i.test(property)) {
          allDay = true;
          endDate = parseIcsDate(value);
        } else {
          end = parseIcsUtc(value);
        }
        break;
      case 'SUMMARY':
        title = unescapeIcsText(value);
        break;
      case 'LOCATION':
        location = unescapeIcsText(value);
        break;
      case 'DESCRIPTION':
        description = unescapeIcsText(value);
        break;
      case 'ORGANIZER':
        organizer = formatOrganizer(property, value);
        break;
      case 'URL':
        url = value;
        break;
      default:
        break;
    }
  }

  if (!foundEvent || title === null) return null;

  return {
    title,
    allDay,
    start,
    end,
    startDate,
    endDate,
    location,
    description,
    organizer,
    url,
    uid,
  };
}

const dateFormatterCache = new Map<string, Intl.DateTimeFormat>();

function dateFormatter(timeZone: string, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = `${timeZone}|${JSON.stringify(options)}`;
  let formatter = dateFormatterCache.get(key);
  if (!formatter) {
    try {
      formatter = new Intl.DateTimeFormat('en-GB', { ...options, timeZone });
    } catch {
      formatter = new Intl.DateTimeFormat('en-GB', options);
    }
    dateFormatterCache.set(key, formatter);
  }
  return formatter;
}

/** Formats a UTC instant in the supplied IANA time zone for the preview card. */
export function formatPreviewInstant(
  instant: Date,
  timeZone: string,
  options: Intl.DateTimeFormatOptions = {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  },
): string {
  return dateFormatter(timeZone || 'UTC', options).format(instant);
}

export function formatPreviewDate(dateOnly: string): string {
  const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateOnly);
  if (!parts) return dateOnly;
  const date = new Date(Date.UTC(Number(parts[1]), Number(parts[2]) - 1, Number(parts[3])));
  return new Intl.DateTimeFormat('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}
