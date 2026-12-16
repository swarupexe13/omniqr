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

  it('builds a UTC iCalendar event with escaped values', () => {
    const payload = buildEventPayload({
      title: 'Design review',
      start,
      end,
      location: 'Studio, Floor 2',
      description: 'Bring notes; questions',
    });

    expect(payload).toBe(
      [
        'BEGIN:VEVENT',
        'SUMMARY:Design review',
        'DTSTART:20261216T093000Z',
        'DTEND:20261216T103000Z',
        'LOCATION:Studio\\, Floor 2',
        'DESCRIPTION:Bring notes\\; questions',
        'END:VEVENT',
      ].join('\r\n'),
    );
  });

  it('folds long descriptions and round-trips exactly', () => {
    const description = `${'Agenda '.repeat(30)}${'界'.repeat(20)}`;
    const payload = buildEventPayload({ title: 'Workshop', start, description });

    expectLinesWithinLimit(payload);
    expect(unfold(payload)).toContain(`DESCRIPTION:${description}`);
    roundTrip(payload);
  });

  it('rejects missing titles, invalid dates, and reversed ranges', () => {
    expectInvalidField(() => buildEventPayload({ title: '', start }));
    expectInvalidField(() => buildEventPayload({ title: 'Bad date', start: new Date('nope') }));
    expectInvalidField(() => buildEventPayload({ title: 'Reversed', start: end, end: start }));
  });

  it('round-trips through an independent decoder', () => {
    roundTrip(
      buildEventPayload({
        title: 'Café planning ☕',
        start,
        end,
        location: 'Rue de l’Église 4',
        description: 'Line one\nLine two',
      }),
    );
  });
});
