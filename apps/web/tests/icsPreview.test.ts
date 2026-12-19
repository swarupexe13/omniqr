import { buildEventPayload } from '@omniqr/core';
import { describe, expect, it } from 'vitest';

import {
  formatPreviewDate,
  formatPreviewInstant,
  parseIcsPreview,
  unescapeIcsText,
} from '../src/lib/icsPreview';

describe('icsPreview', () => {
  it('unescapes RFC 5545 TEXT escapes', () => {
    expect(unescapeIcsText('Line one\\nLine two')).toBe('Line one\nLine two');
    expect(unescapeIcsText('Line one\\NLine two')).toBe('Line one\nLine two');
    expect(unescapeIcsText('a\\, b\\; c\\\\ d')).toBe('a, b; c\\ d');
    expect(unescapeIcsText('plain text')).toBe('plain text');
  });

  it('reads back every field from a timed event payload', () => {
    const payload = buildEventPayload({
      title: 'Design review',
      start: '2026-12-16T09:30',
      end: '2026-12-16T10:30',
      timeZone: 'Asia/Kolkata',
      location: 'Studio, Floor 2',
      description: 'Line one\nLine two; with, punctuation',
      organizerName: 'Events Team',
      organizerEmail: 'events@example.com',
      url: 'https://example.com/events/design-review',
      uid: 'design-review@omniqr.local',
      dtstamp: new Date('2026-12-01T12:00:00Z'),
    });

    const preview = parseIcsPreview(payload);
    expect(preview).not.toBeNull();
    expect(preview?.title).toBe('Design review');
    expect(preview?.allDay).toBe(false);
    expect(preview?.start?.toISOString()).toBe('2026-12-16T04:00:00.000Z');
    expect(preview?.end?.toISOString()).toBe('2026-12-16T05:00:00.000Z');
    expect(preview?.location).toBe('Studio, Floor 2');
    expect(preview?.description).toBe('Line one\nLine two; with, punctuation');
    expect(preview?.organizer).toBe('Events Team (events@example.com)');
    expect(preview?.url).toBe('https://example.com/events/design-review');
    expect(preview?.uid).toBe('design-review@omniqr.local');
  });

  it('reads all-day VALUE=DATE events including the exclusive end date', () => {
    const payload = buildEventPayload({
      title: 'Company offsite',
      start: '2026-12-24',
      end: '2026-12-25',
      allDay: true,
    });

    const preview = parseIcsPreview(payload);
    expect(preview?.allDay).toBe(true);
    expect(preview?.start).toBeNull();
    expect(preview?.startDate).toBe('2026-12-24');
    expect(preview?.endDate).toBe('2026-12-26');
    expect(preview?.location).toBeNull();
    expect(preview?.organizer).toBeNull();
  });

  it('unfolds long Unicode payloads back to the exact title and description', () => {
    const title = `साप्ताहिक बैठक 🚀 ${'review '.repeat(24)}`;
    const description = `विवरण — ${'details '.repeat(20)}`;
    const payload = buildEventPayload({
      title,
      start: '2026-12-16T09:30',
      timeZone: 'UTC',
      description,
    });

    const preview = parseIcsPreview(payload);
    expect(preview?.title).toBe(title.trim());
    expect(preview?.description).toBe(description.trim());
  });

  it('formats organizer-only values without a CN parameter', () => {
    const payload = buildEventPayload({
      title: 'Solo organizer',
      start: '2026-12-16T09:30',
      timeZone: 'UTC',
      organizerEmail: 'solo@example.com',
    });

    expect(parseIcsPreview(payload)?.organizer).toBe('solo@example.com');
  });

  it('returns null for content that is not a VEVENT with a summary', () => {
    expect(parseIcsPreview('')).toBeNull();
    expect(parseIcsPreview('hello world')).toBeNull();
    expect(parseIcsPreview('BEGIN:VCALENDAR\r\nEND:VCALENDAR')).toBeNull();
    expect(
      parseIcsPreview(
        'BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nDTSTART:20261216T040000Z\r\nEND:VEVENT\r\nEND:VCALENDAR',
      ),
    ).toBeNull();
  });

  it('formats UTC instants in an IANA zone and calendar dates deterministically', () => {
    const instant = new Date('2026-12-16T04:00:00Z');
    const formatted = formatPreviewInstant(instant, 'Asia/Kolkata');
    expect(formatted).toMatch(/09:30/);
    expect(formatted).toMatch(/16 Dec 2026/);
    expect(formatted).toMatch(/Wed/);

    // Falls back gracefully for an unknown zone instead of throwing.
    expect(formatPreviewInstant(instant, 'Not/AZone')).toMatch(/16 Dec 2026/);

    expect(formatPreviewDate('2026-12-24')).toMatch(/Thu/);
    expect(formatPreviewDate('2026-12-24')).toMatch(/24 Dec 2026/);
    expect(formatPreviewDate('not-a-date')).toBe('not-a-date');
  });
});
