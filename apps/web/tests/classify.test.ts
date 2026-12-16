import { describe, expect, it } from 'vitest';

import { detectInput } from '../src/lib/classify';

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
