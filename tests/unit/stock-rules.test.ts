import { describe, expect, it } from 'vitest';
import { compareForStock, daysLeft, isLow, sortKey } from '@/domain/stock';

const p = (on_hand: string, min_stock: string, daily_use = '1', name = 'x') => ({
  on_hand,
  min_stock,
  daily_use,
  name,
});

describe('low (rule 1)', () => {
  it('is low at or below minimum', () => {
    expect(isLow(p('9', '10'))).toBe(true);
    expect(isLow(p('10', '10'))).toBe(true);
    expect(isLow(p('10.001', '10'))).toBe(false);
    expect(isLow(p('0', '0'))).toBe(true);
    expect(isLow(p('1', '0'))).toBe(false);
  });
});

describe('days left', () => {
  it('is on hand ÷ daily use, one decimal', () => {
    expect(daysLeft(p('9', '10', '4'))).toBe('2.3');
    expect(daysLeft(p('10', '10', '3'))).toBe('3.3');
    expect(daysLeft(p('0', '10', '2'))).toBe('0');
    expect(daysLeft(p('1.5', '1', '0.5'))).toBe('3');
  });
});

describe('Stock sort (US2 AC2)', () => {
  it('sorts by on hand ÷ minimum, lowest first', () => {
    const items = [
      p('8', '10', '1', 'b'),
      p('2', '10', '1', 'a'),
      p('30', '10', '1', 'c'),
      p('5', '10', '1', 'd'),
    ];
    expect(items.sort(compareForStock).map((i) => i.name)).toEqual(['a', 'd', 'b', 'c']);
  });

  it('treats minimum 0 as +∞ unless on hand is 0', () => {
    expect(sortKey(p('3', '0'))).toBe(Number.POSITIVE_INFINITY);
    expect(sortKey(p('0', '0'))).toBe(0);
    const items = [
      p('3', '0', '1', 'zero-min'),
      p('0', '0', '1', 'empty'),
      p('50', '10', '1', 'plenty'),
    ];
    expect(items.sort(compareForStock).map((i) => i.name)).toEqual(['empty', 'plenty', 'zero-min']);
  });

  it('breaks ties by name', () => {
    const items = [p('5', '10', '1', 'Zucker'), p('5', '10', '1', 'Apfel')];
    expect(items.sort(compareForStock).map((i) => i.name)).toEqual(['Apfel', 'Zucker']);
  });
});
