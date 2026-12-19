import { base64urlEncode, classifyPayload, type PayloadKind } from '@omniqr/core';
import { describe, expect, it } from 'vitest';

import { detectInput } from '../src/lib/classify';
import { describeScannedPayload } from '../src/lib/scan';

describe('detectInput', () => {
  it('treats empty and whitespace-only content as empty', () => {
    expect(detectInput('').kind).toBe('empty');
    expect(detectInput('   \n\t ').kind).toBe('empty');
  });

  it('recognises HTTPS links and surfaces a safe destination name', () => {
    expect(detectInput('https://example.com/path?q=1')).toEqual({
      kind: 'link',
      hostname: 'example.com',
      secure: true,
    });
  });

  it('distinguishes plain HTTP links', () => {
    expect(detectInput('http://example.com')).toEqual({
      kind: 'link',
      hostname: 'example.com',
      secure: false,
    });
  });

  it('does not treat unsafe or non-web schemes as openable links', () => {
    expect(detectInput('javascript:alert(1)').kind).toBe('text');
    expect(detectInput('data:text/html,hello').kind).toBe('text');
    expect(detectInput('file:///C:/secret.txt').kind).toBe('text');
  });

  it('keeps malformed URL-like content as plain text', () => {
    expect(detectInput('https://[not-a-host').kind).toBe('text');
  });

  it('keeps ordinary messages as text', () => {
    const result = detectInput('Meet me at the library at six.');
    expect(result).toEqual({ kind: 'text', hostname: null, secure: false });
  });
});

describe('core payload classification via the scanner descriptor', () => {
  it('labels structured and plain payloads honestly', () => {
    const cases: ReadonlyArray<readonly [string, PayloadKind, RegExp]> = [
      ['https://example.com', 'link', /Web link/],
      ['WIFI:T:WPA;S:Cafe Guest;P:secret123;;', 'wifi', /Wi-Fi network/],
      [
        'BEGIN:VCARD\r\nVERSION:3.0\r\nN:Doe;Ada;;;\r\nFN:Ada Doe\r\nEND:VCARD',
        'contact',
        /Contact card/,
      ],
      [
        'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nSUMMARY:Review\r\nEND:VEVENT\r\nEND:VCALENDAR',
        'event',
        /Calendar event \(iCalendar\)/,
      ],
      ['mailto:ada@example.com', 'email', /Email link/],
      ['SMSTO:+15550109999:Hello', 'sms', /SMS link/],
      ['tel:+15550109999', 'phone', /Phone link/],
      ['geo:51.5074,-0.1278', 'location', /Location/],
      ['Meet me at the library at six.', 'text', /Plain text/],
    ];

    for (const [payload, kind, label] of cases) {
      expect(describeScannedPayload(payload)).toEqual({
        kind,
        label: expect.stringMatching(label),
      });
    }
  });

  it('distinguishes encrypted envelopes, unlock links, and ordinary web links', () => {
    // Structurally valid v1 envelope body: version byte 1 + salt/nonce/tag.
    const binary = Uint8Array.from({ length: 61 }, (_, index) => (index === 0 ? 1 : index));
    const envelope = `omniqrsec:${base64urlEncode(binary)}`;
    const unlockLink = `https://example.com/unlock.html#v1.${base64urlEncode(binary)}`;

    const secure = classifyPayload(envelope);
    expect(secure.kind).toBe('secure');
    expect(secure.compatibility).toBe('omniqr-only');
    expect(secure.requiresOmniQr).toBe(true);
    expect(secure.compatibilityLabel).toMatch(/ordinary cameras show ciphertext/i);

    const link = classifyPayload(unlockLink);
    expect(link.kind).toBe('secure-link');
    expect(link.compatibility).toBe('unlock-link');
    expect(link.requiresOmniQr).toBe(false);
    expect(link.label).toBe('Password-protected link · OmniQR unlock page');

    // The same origin without a valid unlock fragment is an ordinary link.
    const plain = classifyPayload('https://example.com/unlock.html#section');
    expect(plain.kind).toBe('link');
    expect(plain.compatibility).toBe('standard');

    const event = classifyPayload('BEGIN:VCALENDAR\r\nVERSION:2.0\r\nEND:VCALENDAR');
    expect(event.compatibilityLabel).toMatch(/do not automatically create events/i);
  });
});
