import { describe, expect, it } from 'vitest';
import { chooseLocale, locales, readTemplate, templateHash } from '../src/cardLocales';
describe('QR Cards', () => {
  it('selects a supported regional language while respecting preference order', () => {
    expect(chooseLocale(['it', 'pt-BR', 'en'])).toBe('pt');
    expect(chooseLocale(['HI-in', 'es'])).toBe('hi');
    expect(chooseLocale(['constructor', 'unsupported'])).toBe('en');
  });
  it('only places style and language in template links', () => {
    expect(templateHash('ar', 4)).toBe('#lang=ar&style=4');
    expect(readTemplate('#lang=ar&style=4&content=secret', ['hi'], 5)).toEqual({
      locale: 'ar',
      theme: 4,
    });
    expect(readTemplate('#lang=xyz&style=-1', ['es'], 5)).toEqual({ locale: 'es', theme: 0 });
    expect(readTemplate('#style=5', [], 5).theme).toBe(0);
  });
  it('provides translated controls and five colour labels in each language', () => {
    expect(Object.keys(locales)).toHaveLength(6);
    for (const labels of Object.values(locales)) {
      expect(labels.colors).toHaveLength(5);
      expect(Object.values(labels).every((label) => label.length > 0)).toBe(true);
    }
  });
});
