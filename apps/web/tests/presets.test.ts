import { describe, expect, it } from 'vitest';

import {
  base64UrlLength,
  buildContact,
  buildEmail,
  buildEvent,
  buildLocation,
  buildPhone,
  buildSms,
  buildWifi,
  checkSecureReadiness,
  defaultEventTimeZone,
  INITIAL_CONTACT,
  INITIAL_EMAIL,
  INITIAL_EVENT,
  INITIAL_LOCATION,
  INITIAL_PHONE,
  INITIAL_SECURE,
  INITIAL_SMS,
  INITIAL_WIFI,
  securePayloadSizes,
} from '../src/lib/presets';

const start = '2026-12-16T09:30';

describe('structured preset drafts', () => {
  it('treats missing required fields as an incomplete draft, not an error', () => {
    for (const result of [
      buildWifi(INITIAL_WIFI),
      buildContact(INITIAL_CONTACT),
      buildEmail(INITIAL_EMAIL),
      buildSms(INITIAL_SMS),
      buildPhone(INITIAL_PHONE),
      buildLocation(INITIAL_LOCATION),
      buildEvent(INITIAL_EVENT),
    ]) {
      expect(result).toEqual({ payload: '', error: null });
    }
  });

  it('builds a Wi-Fi payload once the name and password are present', () => {
    const result = buildWifi({ ...INITIAL_WIFI, ssid: 'Studio', password: 'secret123' });

    expect(result.error).toBeNull();
    expect(result.payload).toBe('WIFI:T:WPA;S:Studio;P:secret123;;');
  });

  it('allows an open network without a password', () => {
    const result = buildWifi({ ...INITIAL_WIFI, ssid: 'Library', security: 'nopass' });

    expect(result.error).toBeNull();
    expect(result.payload).toBe('WIFI:T:nopass;S:Library;;');
  });

  it('surfaces validation messages without leaking field values', () => {
    const email = buildEmail({ ...INITIAL_EMAIL, to: 'secret-value@invalid' });
    expect(email.payload).toBe('');
    expect(email.error).toMatch(/valid email/i);
    expect(email.error).not.toContain('secret-value');

    const event = buildEvent({
      ...INITIAL_EVENT,
      title: 'Review',
      start: '2026-12-16T10:00',
      end: '2026-12-16T09:00',
    });
    expect(event.error).toMatch(/end time must be after/i);
  });

  it('builds contact and event payloads from form values', () => {
    const contact = buildContact({
      ...INITIAL_CONTACT,
      firstName: 'Ada',
      lastName: 'Lovelace',
      email: 'ada@example.com',
    });
    expect(contact.payload).toContain('BEGIN:VCARD');
    expect(contact.payload).toContain('FN:Ada Lovelace');

    const event = buildEvent({
      ...INITIAL_EVENT,
      title: 'Design review',
      start,
      end: '2026-12-16T10:30',
    });
    expect(event.payload).toContain('BEGIN:VEVENT');
    expect(event.payload).toMatch(/DTSTART:20261216T\d{6}Z/);
    expect(event.payload).toMatch(/DTEND:20261216T\d{6}Z/);
  });

  it('emits a complete RFC 5545 VCALENDAR/VEVENT with time zone conversion and escaping', () => {
    const result = buildEvent({
      ...INITIAL_EVENT,
      title: 'Design review',
      start: '2026-12-16T09:30',
      end: '2026-12-16T10:30',
      timeZone: 'Asia/Kolkata',
      location: 'Studio, Floor 2',
      description: 'Line one\nLine two; with, punctuation',
      organizerName: 'Events Team',
      organizerEmail: 'events@example.com',
      url: 'https://example.com/events/design-review',
    });

    expect(result.error).toBeNull();
    const lines = result.payload.split('\r\n');
    expect(lines[0]).toBe('BEGIN:VCALENDAR');
    expect(lines).toContain('VERSION:2.0');
    expect(lines).toContain('PRODID:-//OmniQR//Event QR//EN');
    expect(lines).toContain('CALSCALE:GREGORIAN');
    expect(lines).toContain('BEGIN:VEVENT');
    expect(lines.some((line) => /^UID:.+@omniqr\.local$/.test(line))).toBe(true);
    expect(lines.some((line) => /^DTSTAMP:\d{8}T\d{6}Z$/.test(line))).toBe(true);
    // 09:30 in Asia/Kolkata (UTC+05:30) is 04:00 UTC; 10:30 is 05:00 UTC.
    expect(lines).toContain('DTSTART:20261216T040000Z');
    expect(lines).toContain('DTEND:20261216T050000Z');
    expect(lines).toContain('SUMMARY:Design review');
    expect(lines).toContain('LOCATION:Studio\\, Floor 2');
    expect(lines).toContain('DESCRIPTION:Line one\\nLine two\\; with\\, punctuation');
    expect(lines).toContain('ORGANIZER;CN=Events Team:mailto:events@example.com');
    expect(lines).toContain('URL:https://example.com/events/design-review');
    expect(lines).toContain('END:VEVENT');
    expect(result.payload.endsWith('END:VEVENT\r\nEND:VCALENDAR\r\n')).toBe(true);
    // Every physical line stays within 75 UTF-8 octets (RFC 5545 §3.1).
    for (const line of lines) {
      expect(new TextEncoder().encode(line).byteLength).toBeLessThanOrEqual(75);
    }
  });

  it('folds long Unicode event fields without splitting multi-byte characters', () => {
    const title = `साप्ताहिक बैठक 🚀 ${'review '.repeat(24).trim()}`;
    const result = buildEvent({
      ...INITIAL_EVENT,
      title,
      start: '2026-12-16T09:30',
      timeZone: 'UTC',
    });

    expect(result.error).toBeNull();
    const physical = result.payload.split('\r\n');
    for (const line of physical) {
      expect(new TextEncoder().encode(line).byteLength).toBeLessThanOrEqual(75);
    }
    // Unfolding CRLF + single space must reconstruct the exact title.
    const unfolded = result.payload.replace(/\r\n[ \t]/g, '');
    expect(unfolded).toContain(`SUMMARY:${title}`);
    expect(result.payload).toContain('\r\n ');
  });

  it('builds all-day events as exclusive VALUE=DATE ranges', () => {
    const result = buildEvent({
      ...INITIAL_EVENT,
      title: 'Company offsite',
      start: '2026-12-24',
      end: '2026-12-25',
      allDay: true,
      timeZone: 'America/New_York',
    });

    expect(result.error).toBeNull();
    expect(result.payload).toContain('DTSTART;VALUE=DATE:20261224');
    // DTEND is exclusive: a two-day event ends on the 26th.
    expect(result.payload).toContain('DTEND;VALUE=DATE:20261226');
    expect(result.payload).not.toContain('DTSTART:');
  });

  it('treats a single all-day date as a one-day event', () => {
    const result = buildEvent({
      ...INITIAL_EVENT,
      title: 'Holiday',
      start: '2026-12-31',
      allDay: true,
    });

    expect(result.error).toBeNull();
    expect(result.payload).toContain('DTSTART;VALUE=DATE:20261231');
    expect(result.payload).toContain('DTEND;VALUE=DATE:20270101');
  });

  it('converts wall-clock times across daylight-saving offsets', () => {
    const summer = buildEvent({
      ...INITIAL_EVENT,
      title: 'Summer',
      start: '2026-07-01T09:00',
      timeZone: 'America/New_York',
    });
    expect(summer.payload).toContain('DTSTART:20260701T130000Z'); // EDT, UTC-4

    const winter = buildEvent({
      ...INITIAL_EVENT,
      title: 'Winter',
      start: '2026-01-15T09:00',
      timeZone: 'America/New_York',
    });
    expect(winter.payload).toContain('DTSTART:20260115T140000Z'); // EST, UTC-5
  });

  it('rejects non-existent spring-forward times and resolves ambiguous fall-back times to the earlier occurrence', () => {
    const gap = buildEvent({
      ...INITIAL_EVENT,
      title: 'Gap',
      start: '2026-03-08T02:30',
      timeZone: 'America/New_York',
    });
    expect(gap.payload).toBe('');
    expect(gap.error).toMatch(/daylight-saving/i);
    expect(gap.error).not.toContain('2026-03-08');

    const overlap = buildEvent({
      ...INITIAL_EVENT,
      title: 'Overlap',
      start: '2026-11-01T01:30',
      timeZone: 'America/New_York',
    });
    // The first 01:30 is still on EDT (UTC-4), so it maps to 05:30Z.
    expect(overlap.error).toBeNull();
    expect(overlap.payload).toContain('DTSTART:20261101T053000Z');
  });

  it('validates time zone, organizer, URL, and date errors without echoing input', () => {
    const zone = buildEvent({
      ...INITIAL_EVENT,
      title: 'Review',
      start: '2026-12-16T09:30',
      timeZone: 'Mars/Olympus',
    });
    expect(zone.error).toMatch(/valid IANA time zone/i);
    expect(zone.error).not.toContain('Mars/Olympus');

    const organizer = buildEvent({
      ...INITIAL_EVENT,
      title: 'Review',
      start: '2026-12-16T09:30',
      organizerName: 'Ada',
    });
    expect(organizer.error).toMatch(/organizer email/i);

    const badOrganizerEmail = buildEvent({
      ...INITIAL_EVENT,
      title: 'Review',
      start: '2026-12-16T09:30',
      organizerEmail: 'secret-value@invalid',
    });
    expect(badOrganizerEmail.error).toMatch(/valid organizer email/i);
    expect(badOrganizerEmail.error).not.toContain('secret-value');

    const badUrl = buildEvent({
      ...INITIAL_EVENT,
      title: 'Review',
      start: '2026-12-16T09:30',
      url: 'javascript:alert(1)',
    });
    expect(badUrl.error).toMatch(/event URL/i);
    expect(badUrl.error).not.toContain('javascript');

    const badEndDate = buildEvent({
      ...INITIAL_EVENT,
      title: 'Offsite',
      start: '2026-12-24',
      end: '2026-12-20',
      allDay: true,
    });
    expect(badEndDate.error).toMatch(/end date must be on or after/i);

    const noEnd = buildEvent({
      ...INITIAL_EVENT,
      title: 'Open ended',
      start: '2026-12-16T09:30',
      timeZone: 'UTC',
    });
    expect(noEnd.error).toBeNull();
    expect(noEnd.payload).toContain('DTSTART:20261216T093000Z');
    expect(noEnd.payload).not.toContain('DTEND');
  });

  it('offers a browser time zone default for the event form', () => {
    const zone = defaultEventTimeZone();
    expect(zone.length).toBeGreaterThan(0);
    expect(() => new Intl.DateTimeFormat('en-US', { timeZone: zone })).not.toThrow();
  });
});

describe('secure preset readiness', () => {
  it('computes exact base64url lengths for the envelope body', () => {
    expect(base64UrlLength(0)).toBe(0);
    expect(base64UrlLength(1)).toBe(2);
    expect(base64UrlLength(2)).toBe(3);
    expect(base64UrlLength(3)).toBe(4);
    expect(base64UrlLength(45)).toBe(60);
  });

  it('explains incomplete drafts through hints instead of errors', () => {
    const empty = checkSecureReadiness(INITIAL_SECURE, 'M');
    expect(empty.ready).toBe(false);
    expect(empty.error).toBeNull();
    expect(empty.hint).toMatch(/content to encrypt/i);

    const noPassword = checkSecureReadiness(
      { ...INITIAL_SECURE, content: 'hello', password: 'pw' },
      'M',
    );
    expect(noPassword.ready).toBe(false);
    expect(noPassword.error).toBeNull();
    expect(noPassword.hint).toMatch(/re-enter the password/i);

    const mismatch = checkSecureReadiness(
      { ...INITIAL_SECURE, content: 'hello', password: 'pw', confirmPassword: 'different' },
      'M',
    );
    expect(mismatch.ready).toBe(false);
    expect(mismatch.error).toBe('Passwords do not match.');
  });

  it('requires an HTTPS unlock page URL and flags loopback as local-only', () => {
    const base = {
      ...INITIAL_SECURE,
      mode: 'link' as const,
      content: 'hello',
      password: 'pw',
      confirmPassword: 'pw',
    };

    const missing = checkSecureReadiness({ ...base, unlockPageUrl: '' }, 'M');
    expect(missing.ready).toBe(false);
    expect(missing.error).toBeNull();
    expect(missing.hint).toMatch(/unlock page/i);

    const insecure = checkSecureReadiness(
      { ...base, unlockPageUrl: 'http://example.com/unlock.html' },
      'M',
    );
    expect(insecure.ready).toBe(false);
    expect(insecure.error).toMatch(/must use HTTPS/i);

    const credentials = checkSecureReadiness(
      { ...base, unlockPageUrl: 'https://user:secret@example.com/unlock.html' },
      'M',
    );
    expect(credentials.ready).toBe(false);
    expect(credentials.error).toMatch(/must not contain a username or password/i);
    expect(credentials.error).not.toContain('secret');

    const loopback = checkSecureReadiness(
      { ...base, unlockPageUrl: 'http://localhost:5173/unlock.html' },
      'M',
    );
    expect(loopback.ready).toBe(true);
    expect(loopback.isLoopback).toBe(true);
    expect(loopback.unlockOrigin).toBe('http://localhost:5173/unlock.html');

    const remote = checkSecureReadiness(
      { ...base, unlockPageUrl: 'https://example.com/unlock.html' },
      'M',
    );
    expect(remote.ready).toBe(true);
    expect(remote.isLoopback).toBe(false);
  });

  it('preflights capacity using the exact payload each mode will produce', () => {
    const content = 'x'.repeat(1500);
    const offline = checkSecureReadiness(
      { ...INITIAL_SECURE, content, password: 'pw', confirmPassword: 'pw' },
      'M',
    );
    expect(offline.ready).toBe(true);
    expect(offline.payloadBytes).toBe(10 + base64UrlLength(45 + 1500));
    expect(offline.capacity?.fits).toBe(true);

    // The same content in Mode A adds the unlock-page URL, which can push the
    // exact payload over the M limit even though the offline envelope fits.
    const longOrigin = `https://example.com/${'a'.repeat(270)}/unlock.html`;
    const link = checkSecureReadiness(
      {
        ...INITIAL_SECURE,
        mode: 'link',
        content,
        password: 'pw',
        confirmPassword: 'pw',
        unlockPageUrl: longOrigin,
      },
      'M',
    );
    expect(link.ready).toBe(false);
    expect(link.error).toMatch(/too long/i);
    expect(link.error).toMatch(/Mode B/i);
    expect(link.payloadBytes).toBe(longOrigin.length + 4 + (offline.payloadBytes! - 10));

    const sizes = securePayloadSizes({ content, mode: 'link', unlockPageUrl: longOrigin });
    expect(sizes.unlockOrigin).toBe(longOrigin);
    expect(sizes.unlockOriginError).toBeNull();
  });

  it('rejects content beyond the absolute single-QR limit before encryption', () => {
    const readiness = checkSecureReadiness(
      { ...INITIAL_SECURE, content: 'y'.repeat(3000), password: 'pw', confirmPassword: 'pw' },
      'M',
    );
    expect(readiness.ready).toBe(false);
    expect(readiness.error).toMatch(/too long/i);
  });
});
