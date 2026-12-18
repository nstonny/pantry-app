import { describe, expect, it } from 'vitest';
import { resolveLocale } from '@/i18n/resolve';

describe('resolveLocale', () => {
  it('uses the business locale', () => {
    expect(resolveLocale({ businessLocale: 'en' })).toBe('en');
    expect(resolveLocale({ businessLocale: 'de' })).toBe('de');
  });

  it('falls back to German when the business locale is missing or unknown', () => {
    expect(resolveLocale({ businessLocale: undefined })).toBe('de');
    expect(resolveLocale({ businessLocale: null })).toBe('de');
    expect(resolveLocale({ businessLocale: 'fr' })).toBe('de');
  });

  it('ignores Accept-Language entirely (FR-023)', () => {
    expect(resolveLocale({ businessLocale: undefined, acceptLanguage: 'en-US,en;q=0.9' })).toBe(
      'de',
    );
    expect(resolveLocale({ businessLocale: 'de', acceptLanguage: 'en-GB' })).toBe('de');
    expect(resolveLocale({ businessLocale: 'en', acceptLanguage: 'de-DE' })).toBe('en');
  });
});
