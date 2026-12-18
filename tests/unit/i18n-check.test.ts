import { describe, expect, it } from 'vitest';
import { checkCatalogues, placeholders } from '../../scripts/lib/i18n-check';

describe('i18n-check', () => {
  it('passes identical key sets with translated values', () => {
    const { errors } = checkCatalogues({ a: { b: 'Hallo' } }, { a: { b: 'Hello' } }, []);
    expect(errors).toEqual([]);
  });

  it('reports keys missing in either catalogue', () => {
    const { errors } = checkCatalogues({ a: 'Eins', b: 'Zwei' }, { a: 'One', c: 'Three' }, []);
    expect(errors).toContain('missing in en: b');
    expect(errors).toContain('missing in de: c');
  });

  it('reports differing ICU placeholders', () => {
    const { errors } = checkCatalogues(
      { items: '{count, plural, one {# Artikel} other {# Artikel}}' },
      { items: '{n, plural, one {# item} other {# items}}' },
      [],
    );
    expect(errors.some((e) => e.startsWith('placeholders differ: items'))).toBe(true);
  });

  it('accepts the same placeholders in different order and wording', () => {
    const { errors } = checkCatalogues(
      { wait: 'Bitte in {minutes} Minuten erneut versuchen, {name}.' },
      { wait: '{name}, try again in {minutes} minutes.' },
      [],
    );
    expect(errors).toEqual([]);
  });

  it('fails on German equal to English unless listed as same in both', () => {
    expect(checkCatalogues({ ok: 'OK' }, { ok: 'OK' }, []).errors).toEqual([
      'untranslated (German equals English, not in same-in-both.json): ok',
    ]);
    expect(checkCatalogues({ ok: 'OK' }, { ok: 'OK' }, ['ok']).errors).toEqual([]);
  });

  it('reports invalid ICU syntax', () => {
    const { errors } = checkCatalogues({ a: 'Hallo {name' }, { a: 'Hello {name}' }, []);
    expect(errors.some((e) => e.startsWith('invalid ICU in de: a'))).toBe(true);
  });

  it('reports same-in-both entries that do not exist', () => {
    const { errors } = checkCatalogues({ a: 'Eins' }, { a: 'One' }, ['gone']);
    expect(errors).toContain('same-in-both.json lists unknown key: gone');
  });

  it('collects nested placeholders inside plural options', () => {
    expect([...placeholders('{count, plural, one {# bei {supplier}} other {#}}')].sort()).toEqual([
      'count:plural',
      'supplier:argument',
    ]);
  });
});
