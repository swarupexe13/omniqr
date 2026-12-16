import { describe, expect, it } from 'vitest';

import {
  buildContact,
  buildEmail,
  buildEvent,
  buildLocation,
  buildPhone,
  buildSms,
  buildWifi,
  INITIAL_CONTACT,
  INITIAL_EMAIL,
  INITIAL_EVENT,
  INITIAL_LOCATION,
  INITIAL_PHONE,
  INITIAL_SMS,
  INITIAL_WIFI,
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
});
