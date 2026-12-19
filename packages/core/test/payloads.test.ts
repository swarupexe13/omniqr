import jsQR from 'jsqr';
import { describe, expect, it } from 'vitest';

import {
  buildContactPayload,
  buildEmailPayload,
  buildEventPayload,
  buildGeoPayload,
  buildPhonePayload,
  buildSmsPayload,
  buildWifiPayload,
  createClassicQr,
  OmniQrError,
  rasterizeQr,
  type QrRaster,
} from '../src';

function decode(raster: QrRaster): string {
  const result = jsQR(raster.data, raster.width, raster.height, {
    inversionAttempts: 'dontInvert',
  });
  expect(result, 'independent decoder should find a QR code').not.toBeNull();
  return result?.data ?? '';
}

function roundTrip(payload: string): void {
  const matrix = createClassicQr(payload, { errorCorrectionLevel: 'M' });
  const raster = rasterizeQr(matrix, { targetSize: 900 });
  expect(decode(raster)).toBe(payload);
}

function physicalLines(payload: string): string[] {
  return payload.split('\r\n');
}

function unfold(payload: string): string {
  return payload.replace(/\r\n /g, '');
}

function expectLinesWithinLimit(payload: string): void {
  for (const line of physicalLines(payload)) {
    expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
  }
}

function expectInvalidField(action: () => unknown): void {
  try {
    action();
  } catch (error) {
    expect(error).toBeInstanceOf(OmniQrError);
    expect((error as OmniQrError).code).toBe('INVALID_FIELD');
    return;
  }
  throw new Error('Expected an INVALID_FIELD error.');
}

describe('Wi-Fi payloads', () => {
  it('builds a standard WPA join code', () => {
    expect(buildWifiPayload({ ssid: 'Home', password: 'secret123' })).toBe(
      'WIFI:T:WPA;S:Home;P:secret123;;',
    );
  });

  it('marks hidden networks and escapes reserved characters', () => {
    const payload = buildWifiPayload({
      ssid: 'Cafe; "Guest"',
      password: 'p:a,s\\s',
      hidden: true,
    });

    expect(payload).toBe('WIFI:T:WPA;S:Cafe\\; \\"Guest\\";P:p\\:a\\,s\\\\s;H:true;;');
    expect(payload).not.toContain('\n');
  });

  it('builds open-network codes without a password field', () => {
    expect(buildWifiPayload({ ssid: 'Library', security: 'nopass' })).toBe(
      'WIFI:T:nopass;S:Library;;',
    );
  });

  it('rejects missing values and a password on an open network', () => {
    expectInvalidField(() => buildWifiPayload({ ssid: ' ', password: 'secret123' }));
    expectInvalidField(() => buildWifiPayload({ ssid: 'Home' }));
    expectInvalidField(() => buildWifiPayload({ ssid: 'Home', security: 'nopass', password: 'x' }));
  });

  it('round-trips through an independent decoder', () => {
    roundTrip(buildWifiPayload({ ssid: 'Café — 5G', password: 'p:a;s,s\\word', hidden: true }));
  });
});

describe('contact payloads', () => {
  it('builds a vCard 3.0 with escaped values', () => {
    const payload = buildContactPayload({
      firstName: 'Ada',
      lastName: 'Lovelace',
      organization: 'Analytical Engine',
      title: 'Mathematician',
      phone: '+44 20 7946 0958',
      email: 'ada@example.com',
      website: 'https://example.com',
      address: "12 St James's Square, London",
      note: 'First programmer',
    });

    expect(payload).toBe(
      [
        'BEGIN:VCARD',
        'VERSION:3.0',
        'N:Lovelace;Ada;;;',
        'FN:Ada Lovelace',
        'ORG:Analytical Engine',
        'TITLE:Mathematician',
        'TEL:+44 20 7946 0958',
        'EMAIL:ada@example.com',
        'URL:https://example.com',
        "ADR:;;12 St James's Square\\, London;;;;",
        'NOTE:First programmer',
        'END:VCARD',
      ].join('\r\n'),
    );
  });

  it('folds long UTF-8 values without splitting characters', () => {
    const note = `${'é'.repeat(80)} — ${'界'.repeat(20)}`;
    const payload = buildContactPayload({ firstName: 'Ana', note });

    expectLinesWithinLimit(payload);
    expect(unfold(payload)).toContain(`NOTE:${note}`);
  });

  it('rejects a missing name and invalid email addresses', () => {
    expectInvalidField(() => buildContactPayload({ firstName: '' }));
    expectInvalidField(() => buildContactPayload({ firstName: 'Ada', email: 'not-an-email' }));
  });

  it('round-trips through an independent decoder', () => {
    roundTrip(
      buildContactPayload({
        firstName: 'Renée',
        lastName: 'Dubois',
        organization: 'Atelier & Co.',
        email: 'renee@example.com',
        note: 'Line one\nLine two; with, punctuation',
      }),
    );
  });
});

describe('email payloads', () => {
  it('encodes subject and body as a mailto link', () => {
    expect(
      buildEmailPayload({
        to: 'hello@example.com',
        subject: 'Hello there',
        body: 'Line 1\nLine 2',
      }),
    ).toBe('mailto:hello@example.com?subject=Hello%20there&body=Line%201%0ALine%202');
  });

  it('omits empty query parameters', () => {
    expect(buildEmailPayload({ to: 'hello@example.com', subject: '   ' })).toBe(
      'mailto:hello@example.com',
    );
  });

  it('rejects invalid addresses', () => {
    expectInvalidField(() => buildEmailPayload({ to: 'hello' }));
    expectInvalidField(() => buildEmailPayload({ to: 'hello@' }));
    expectInvalidField(() => buildEmailPayload({ to: 'hello@example' }));
  });

  it('round-trips through an independent decoder', () => {
    roundTrip(buildEmailPayload({ to: 'hello@example.com', subject: 'Café ☕', body: 'Bonjour…' }));
  });
});

describe('phone and SMS payloads', () => {
  it('normalises formatting characters', () => {
    expect(buildPhonePayload({ number: '+1 (555) 010-9999' })).toBe('tel:+15550109999');
    expect(buildSmsPayload({ number: '+1 (555) 010-9999', message: 'On my way' })).toBe(
      'SMSTO:+15550109999:On my way',
    );
  });

  it('omits an empty SMS message', () => {
    expect(buildSmsPayload({ number: '5550109999' })).toBe('SMSTO:5550109999');
  });

  it('rejects numbers that are too short or contain letters', () => {
    expectInvalidField(() => buildPhonePayload({ number: '12' }));
    expectInvalidField(() => buildPhonePayload({ number: '555-CALL-NOW' }));
  });

  it('round-trips through an independent decoder', () => {
    roundTrip(buildSmsPayload({ number: '+15550109999', message: 'See you at 6 — bring tea.' }));
  });
});

describe('location payloads', () => {
  it('builds a geo URI', () => {
    expect(buildGeoPayload({ latitude: 51.5074, longitude: -0.1278 })).toBe('geo:51.5074,-0.1278');
  });

  it('rejects out-of-range and non-finite coordinates', () => {
    expectInvalidField(() => buildGeoPayload({ latitude: 90.1, longitude: 0 }));
    expectInvalidField(() => buildGeoPayload({ latitude: 0, longitude: -180.1 }));
    expectInvalidField(() => buildGeoPayload({ latitude: Number.NaN, longitude: 0 }));
  });

  it('round-trips through an independent decoder', () => {
    roundTrip(buildGeoPayload({ latitude: -33.8688, longitude: 151.2093 }));
  });
});

describe('calendar payloads', () => {
  const start = new Date(Date.UTC(2026, 11, 16, 9, 30));
  const end = new Date(Date.UTC(2026, 11, 16, 10, 30));
  const dtstamp = new Date(Date.UTC(2026, 11, 1, 12, 0, 0));

  function unfoldLines(payload: string): string[] {
    const unfolded: string[] = [];
    for (const line of payload.split('\r\n')) {
      if (line.startsWith(' ')) {
        unfolded[unfolded.length - 1] += line.slice(1);
      } else {
        unfolded.push(line);
      }
    }
    return unfolded;
  }

  it('builds a complete RFC 5545 VCALENDAR event with escaped values', () => {
    const payload = buildEventPayload({
      title: 'Design review',
      start,
      end,
      location: 'Studio, Floor 2',
      description: 'Bring notes; questions\\answers',
      uid: 'review-1@example.com',
      dtstamp,
    });

    expect(payload.split('\r\n')).toEqual([
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//OmniQR//Event QR//EN',
      'CALSCALE:GREGORIAN',
      'BEGIN:VEVENT',
      'UID:review-1@example.com',
      'DTSTAMP:20261201T120000Z',
      'DTSTART:20261216T093000Z',
      'DTEND:20261216T103000Z',
      'SUMMARY:Design review',
      'LOCATION:Studio\\, Floor 2',
      'DESCRIPTION:Bring notes\\; questions\\\\answers',
      'END:VEVENT',
      'END:VCALENDAR',
      '',
    ]);
    roundTrip(payload);
  });

  it('generates a UID and DTSTAMP when not supplied', () => {
    const payload = buildEventPayload({ title: 'Generated IDs', start });
    const lines = payload.split('\r\n');
    expect(lines.find((line) => line.startsWith('UID:'))).toMatch(/^UID:.+@omniqr\.local$/);
    expect(lines.find((line) => line.startsWith('DTSTAMP:'))).toMatch(/^DTSTAMP:\d{8}T\d{6}Z$/);
    expect(lines.some((line) => line.startsWith('DTEND:'))).toBe(false);
    expect(payload.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(payload.replace(/\r\n/g, '')).not.toContain('\n');
  });

  it('folds long descriptions to 75 UTF-8 octets without splitting characters', () => {
    const description = `${'Agenda '.repeat(30)}${'界'.repeat(20)}🎉`;
    const payload = buildEventPayload({ title: 'Workshop', start, description });

    expectLinesWithinLimit(payload);
    expect(unfold(payload)).toContain(`DESCRIPTION:${description}`);
    expect(unfoldLines(payload)).toContain(`DESCRIPTION:${description}`);
    // CRLF only: no bare LF or CR line endings.
    expect(payload.replace(/\r\n/g, '')).not.toMatch(/[\r\n]/);
    roundTrip(payload);
  });

  it('rejects missing titles, invalid dates, and reversed ranges', () => {
    expectInvalidField(() => buildEventPayload({ title: '', start }));
    expectInvalidField(() => buildEventPayload({ title: 'Bad date', start: new Date('nope') }));
    expectInvalidField(() => buildEventPayload({ title: 'Reversed', start: end, end: start }));
    expectInvalidField(() =>
      buildEventPayload({ title: 'Same', start, end: new Date(start.getTime()) }),
    );
    expectInvalidField(() => buildEventPayload({ title: 'Bad end', start, end: new Date('nope') }));
  });

  it('builds all-day events with VALUE=DATE and an exclusive DTEND', () => {
    const single = buildEventPayload({
      title: 'Company holiday',
      start: '2026-12-25',
      allDay: true,
    });
    expect(single).toContain('DTSTART;VALUE=DATE:20261225');
    expect(single).toContain('DTEND;VALUE=DATE:20261226');

    const multi = buildEventPayload({
      title: 'Conference',
      start: '2026-12-30',
      end: '2026-12-31',
      allDay: true,
    });
    expect(multi).toContain('DTSTART;VALUE=DATE:20261230');
    expect(multi).toContain('DTEND;VALUE=DATE:20270101');
    expect(multi).not.toContain('T000000Z');

    // A Date is interpreted as its UTC calendar date for all-day events.
    const fromDate = buildEventPayload({
      title: 'Date object day',
      start: new Date(Date.UTC(2026, 11, 25, 23, 30)),
      allDay: true,
    });
    expect(fromDate).toContain('DTSTART;VALUE=DATE:20261225');
    expect(fromDate).toContain('DTEND;VALUE=DATE:20261226');
  });

  it('rejects invalid all-day ranges and date-only values', () => {
    expectInvalidField(() =>
      buildEventPayload({
        title: 'Backwards',
        start: '2026-12-26',
        end: '2026-12-25',
        allDay: true,
      }),
    );
    expectInvalidField(() =>
      buildEventPayload({ title: 'Not a date', start: '2026-02-30', allDay: true }),
    );
    expectInvalidField(() =>
      buildEventPayload({ title: 'Time supplied', start: '2026-12-25T10:00', allDay: true }),
    );
    expectInvalidField(() =>
      buildEventPayload({ title: 'Bad Date', start: new Date('nope'), allDay: true }),
    );
  });

  it('converts wall-clock times in IANA time zones to UTC, including DST', () => {
    const summer = buildEventPayload({
      title: 'New York summer',
      start: '2026-07-15T09:00',
      end: '2026-07-15T10:30',
      timeZone: 'America/New_York',
      dtstamp,
    });
    expect(summer).toContain('DTSTART:20260715T130000Z');
    expect(summer).toContain('DTEND:20260715T143000Z');

    const winter = buildEventPayload({
      title: 'New York winter',
      start: '2026-01-15T09:00',
      end: '2026-01-15T10:30',
      timeZone: 'America/New_York',
      dtstamp,
    });
    expect(winter).toContain('DTSTART:20260115T140000Z');
    expect(winter).toContain('DTEND:20260115T153000Z');

    const london = buildEventPayload({
      title: 'London summer',
      start: '2026-06-01T09:00:00',
      timeZone: 'Europe/London',
      dtstamp,
    });
    expect(london).toContain('DTSTART:20260601T080000Z');

    const india = buildEventPayload({
      title: 'Mumbai',
      start: '2026-12-16T09:30',
      end: '2026-12-16T10:30',
      timeZone: 'Asia/Kolkata',
      dtstamp,
    });
    expect(india).toContain('DTSTART:20261216T040000Z');
    expect(india).toContain('DTEND:20261216T050000Z');
  });

  it('handles daylight-saving gaps and overlaps explicitly', () => {
    // 02:30 on 2026-03-08 does not exist in America/New_York.
    expectInvalidField(() =>
      buildEventPayload({
        title: 'Skipped time',
        start: '2026-03-08T02:30',
        timeZone: 'America/New_York',
        dtstamp,
      }),
    );

    // 01:30 on 2026-11-01 happens twice; the earlier (EDT) instant is used.
    const overlap = buildEventPayload({
      title: 'Repeated hour',
      start: '2026-11-01T01:30',
      end: '2026-11-01T02:30',
      timeZone: 'America/New_York',
      dtstamp,
    });
    expect(overlap).toContain('DTSTART:20261101T053000Z');
    expect(overlap).toContain('DTEND:20261101T073000Z');

    // The same wall clock one day later is EST (UTC-5).
    const nextDay = buildEventPayload({
      title: 'After fallback',
      start: '2026-11-02T01:30',
      timeZone: 'America/New_York',
      dtstamp,
    });
    expect(nextDay).toContain('DTSTART:20261102T063000Z');
  });

  it('accepts explicit offsets and Date instances for timed events', () => {
    const explicit = buildEventPayload({
      title: 'Explicit offset',
      start: '2026-12-16T09:30:00+05:30',
      end: '2026-12-16T10:00:00Z',
      dtstamp,
    });
    expect(explicit).toContain('DTSTART:20261216T040000Z');
    expect(explicit).toContain('DTEND:20261216T100000Z');

    const dated = buildEventPayload({ title: 'Dates', start, end, dtstamp });
    expect(dated).toContain('DTSTART:20261216T093000Z');
    expect(dated).toContain('DTEND:20261216T103000Z');
  });

  it('rejects unknown time zones, impossible wall times, and malformed ranges', () => {
    expectInvalidField(() =>
      buildEventPayload({ title: 'Zone', start: '2026-12-16T09:00', timeZone: 'Mars/Olympus' }),
    );
    expectInvalidField(() =>
      buildEventPayload({ title: 'Hour', start: '2026-12-16T25:00', timeZone: 'UTC' }),
    );
    expectInvalidField(() =>
      buildEventPayload({ title: 'Minute', start: '2026-12-16T09:60', timeZone: 'UTC' }),
    );
    expectInvalidField(() =>
      buildEventPayload({ title: 'Garbage', start: 'next tuesday', timeZone: 'UTC' }),
    );
    expectInvalidField(() =>
      buildEventPayload({
        title: 'Reversed zone',
        start: '2026-12-16T10:00',
        end: '2026-12-16T09:00',
        timeZone: 'America/New_York',
      }),
    );
  });

  it('includes a validated organizer and event URL', () => {
    const payload = buildEventPayload({
      title: 'Planning',
      start,
      dtstamp,
      organizerName: 'Jane Doe',
      organizerEmail: 'jane@example.com',
      url: 'https://example.com/events/planning?ref=qr',
    });
    expect(payload).toContain('ORGANIZER;CN=Jane Doe:mailto:jane@example.com');
    expect(payload).toContain('URL:https://example.com/events/planning?ref=qr');

    const quoted = buildEventPayload({
      title: 'Quoted organizer',
      start,
      dtstamp,
      organizerName: 'Doe, Jane; "Ops"',
      organizerEmail: 'ops@example.com',
    });
    expect(quoted).toContain('ORGANIZER;CN="Doe, Jane; ^\'Ops^\'":mailto:ops@example.com');

    const emailOnly = buildEventPayload({
      title: 'Email only',
      start,
      dtstamp,
      organizerEmail: 'team@example.com',
    });
    expect(emailOnly).toContain('ORGANIZER:mailto:team@example.com');
  });

  it('rejects invalid organizer and URL fields without injecting lines', () => {
    expectInvalidField(() =>
      buildEventPayload({ title: 'Bad email', start, organizerEmail: 'not-an-email' }),
    );
    expectInvalidField(() =>
      buildEventPayload({ title: 'Name only', start, organizerName: 'Jane' }),
    );
    expectInvalidField(() =>
      buildEventPayload({
        title: 'Bad URL',
        start,
        url: 'javascript:alert(1)',
      }),
    );
    expectInvalidField(() => buildEventPayload({ title: 'Bad URL', start, url: 'not a url' }));
    expectInvalidField(() =>
      buildEventPayload({
        title: 'Injection',
        start,
        url: 'https://example.com/\r\nBEGIN:VALARM',
      }),
    );
    expectInvalidField(() =>
      buildEventPayload({ title: 'Injection', start, uid: 'abc\r\nDTSTART:20260101T000000Z' }),
    );
    expectInvalidField(() =>
      buildEventPayload({
        title: 'Injection',
        start,
        organizerEmail: 'jane@example.com\r\nATTENDEE:mailto:x@example.com',
      }),
    );
  });

  it('escapes text values so commas, semicolons, newlines, and backslashes stay inside SUMMARY', () => {
    const payload = buildEventPayload({
      title: 'Line one\nLine two; with, punctuation\\slash',
      start,
      dtstamp,
      description: 'First line\r\nSecond line\rThird',
    });
    const lines = payload.split('\r\n');
    expect(lines).toContain('SUMMARY:Line one\\nLine two\\; with\\, punctuation\\\\slash');
    expect(lines).toContain('DESCRIPTION:First line\\nSecond line\\nThird');
    roundTrip(
      buildEventPayload({
        title: 'Café planning ☕',
        start,
        end,
        location: 'Rue de l’Église 4',
        description: 'Line one\nLine two',
        timeZone: 'UTC',
      }),
    );
  });

  it('round-trips through an independent decoder', () => {
    const payload = buildEventPayload({
      title: 'Café planning ☕',
      start: '2026-12-16T09:30',
      end: '2026-12-16T10:30',
      timeZone: 'Asia/Kolkata',
      location: 'Rue de l’Église 4',
      description: 'Line one\nLine two',
      organizerName: 'Priya Sharma',
      organizerEmail: 'priya@example.com',
      url: 'https://example.com/planning',
    });
    roundTrip(payload);
  });
});
