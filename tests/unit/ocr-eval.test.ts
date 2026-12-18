import { describe, expect, it } from 'vitest';
import { compareSheet, fold, numbersIn, type ExpectedSheet } from '../../scripts/lib/ocr-eval';

const sheet = (lines: ExpectedSheet['lines']): ExpectedSheet => ({ language: 'de', lines });

describe('numbersIn', () => {
  it('reads decimal commas and points as points', () => {
    expect(numbersIn('Mehl - 3,5 kg')).toEqual(['3.5']);
    expect(numbersIn('Rice - 4.5kg')).toEqual(['4.5']);
  });
  it('ignores a leading list number', () => {
    expect(numbersIn('5. Reis - 4,5 kg')).toEqual(['4.5']);
    expect(numbersIn('12 kg Tomaten')).toEqual(['12']);
  });
});

describe('fold', () => {
  it('strips accents and ß', () => {
    expect(fold('Olivenöl Straße')).toBe('olivenol strasse');
  });
});

describe('compareSheet', () => {
  it('scores a line correct when name and quantity share a line', () => {
    const r = compareSheet(['2. Mehl - 3,5 kg'], sheet([{ names: ['Mehl'], quantity: '3.5' }]));
    expect(r.ok).toBe(1);
  });

  it('reports a wrong quantity and a missing name separately', () => {
    const r = compareSheet(
      ['1. Tomaten - 11 kg'],
      sheet([
        { names: ['Tomaten'], quantity: '12' },
        { names: ['Milch'], quantity: '6' },
      ]),
    );
    expect(r.lines.map((l) => l.status)).toEqual(['wrong-quantity', 'missing-name']);
    expect(r.ok).toBe(0);
  });

  it('accepts the corrected line when a product is repeated', () => {
    const r = compareSheet(
      ['5. Reis - 4,5 kg 5 kg', '5. Reis - 5 kg'],
      sheet([{ names: ['Reis'], quantity: '5', struckOut: ['4,5'] }]),
    );
    expect(r.lines[0]?.status).toBe('ok');
  });

  it('reports struck-out text that was still read', () => {
    const r = compareSheet(
      ['5. Reis - 4,5 kg 5 kg'],
      sheet([{ names: ['Reis'], quantity: '5', struckOut: ['4,5'] }]),
    );
    expect(r.lines[0]?.struckTextPresent).toBe(true);
  });

  it('matches names ignoring accents', () => {
    const r = compareSheet(
      ['3. Olivenol - 2 Flaschen'],
      sheet([{ names: ['Olivenöl'], quantity: '2' }]),
    );
    expect(r.ok).toBe(1);
  });

  it('keeps a written zero', () => {
    const r = compareSheet(['0 packs Butter'], sheet([{ names: ['Butter'], quantity: '0' }]));
    expect(r.ok).toBe(1);
  });
});
