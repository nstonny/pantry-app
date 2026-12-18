import { describe, expect, it } from 'vitest';
import {
  fixLookalikeZero,
  validateLines,
  type MatchedLine,
  type SheetProduct,
} from '@/domain/count-sheet';

describe('fixLookalikeZero', () => {
  it('turns a lone O at the start of a quantity-first row into 0', () => {
    expect(fixLookalikeZero('O packs Butter')).toEqual({
      text: '0 packs Butter',
      zeroFromLetter: true,
    });
    expect(fixLookalikeZero('o kg Mehl').text).toBe('0 kg Mehl');
  });

  it('keeps the list number in front', () => {
    expect(fixLookalikeZero('7. O Packungen Butter').text).toBe('7. 0 Packungen Butter');
  });

  it('turns a lone O after a dash or colon into 0', () => {
    expect(fixLookalikeZero('7. Butter - O packs').text).toBe('7. Butter - 0 packs');
    expect(fixLookalikeZero('Butter-O packs').text).toBe('Butter-0 packs');
    expect(fixLookalikeZero('Butter: O').text).toBe('Butter: 0');
  });

  it('leaves names that contain the letter alone', () => {
    for (const row of [
      '3. Olive oil - 2 bottles',
      '4. Onions - 8kg',
      'Oat milk 3 L',
      'Olivenöl - 2',
    ]) {
      expect(fixLookalikeZero(row)).toEqual({ text: row, zeroFromLetter: false });
    }
  });

  it('leaves a real zero and the header alone', () => {
    expect(fixLookalikeZero('0 packs Butter').zeroFromLetter).toBe(false);
    expect(fixLookalikeZero('Pantry Count Sheet Date : 3.12').zeroFromLetter).toBe(false);
  });
});

describe('validateLines', () => {
  const products: SheetProduct[] = [
    { id: 'rice', name: 'Rice', code: null, unit: 'kg' },
    { id: 'butter', name: 'Butter', code: null, unit: 'packs' },
  ];
  const row = (text: string, zeroFromLetter = false) => ({ text, zeroFromLetter });
  const line = (over: Partial<MatchedLine>): MatchedLine => ({
    row: 0,
    product_id: 'rice',
    quantity: '5',
    unit_written: 'kg',
    unit_fits: true,
    struck_out: false,
    ...over,
  });

  it('marks a clean line as matched', () => {
    const [l] = validateLines([line({})], [row('Rice - 5 kg')], products);
    expect(l).toMatchObject({ status: 'matched', productId: 'rice', quantity: '5', reasons: [] });
  });

  it('treats an unknown product id as unmatched', () => {
    const [l] = validateLines([line({ product_id: 'made-up' })], [row('x')], products);
    expect(l).toMatchObject({ status: 'unmatched', productId: null });
    const [n] = validateLines([line({ product_id: null })], [row('x')], products);
    expect(n).toMatchObject({ status: 'unmatched' });
  });

  it('needs checking without a quantity, with a bad quantity, or a unit that does not fit', () => {
    const [none] = validateLines([line({ quantity: null })], [row('Rice -')], products);
    expect(none).toMatchObject({ status: 'needs-checking', reasons: ['no-quantity'] });
    for (const q of ['-1', '1,5', 'abc', '1.2345']) {
      const [bad] = validateLines([line({ quantity: q })], [row('x')], products);
      expect(bad).toMatchObject({ reasons: ['bad-quantity'] });
    }
    const [unit] = validateLines([line({ unit_fits: false })], [row('x')], products);
    expect(unit).toMatchObject({ reasons: ['unit-mismatch'] });
  });

  it('needs checking when an O was read as 0', () => {
    const [l] = validateLines(
      [line({ product_id: 'butter', quantity: '0' })],
      [row('0 packs Butter', true)],
      products,
    );
    expect(l).toMatchObject({ status: 'needs-checking', reasons: ['zero-from-letter'] });
  });

  it('keeps struck-out lines out of the count', () => {
    const [l] = validateLines([line({ struck_out: true })], [row('x')], products);
    expect(l).toMatchObject({ status: 'struck-out' });
  });

  it('collapses the same product with the same count into one', () => {
    const result = validateLines(
      [line({ row: 0 }), line({ row: 1 })],
      [row('Reis 5'), row('Reis 5')],
      products,
    );
    expect(result.map((l) => l.status)).toEqual(['matched', 'duplicate']);
  });

  it('flags both lines when the same product has different counts', () => {
    const result = validateLines(
      [line({ row: 0, quantity: '4.5' }), line({ row: 1, quantity: '5' })],
      [row('a'), row('b')],
      products,
    );
    expect(result.map((l) => l.status)).toEqual(['needs-checking', 'needs-checking']);
    expect(result[0]?.reasons).toContain('conflicting-counts');
  });
});
