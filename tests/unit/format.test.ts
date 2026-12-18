import { describe, expect, it } from 'vitest';
import {
  formatDate,
  formatDateTime,
  formatQuantity,
  formatTime,
  parseQuantity,
} from '@/i18n/format';

const at = new Date('2026-11-06T13:30:00Z'); // 14:30 in Berlin

describe('formatQuantity', () => {
  it('uses a decimal comma in German and a point in English', () => {
    expect(formatQuantity('de', '1.5')).toBe('1,5');
    expect(formatQuantity('en', '1.5')).toBe('1.5');
  });
  it('drops trailing zeros and keeps up to three decimals', () => {
    expect(formatQuantity('de', '10.000')).toBe('10');
    expect(formatQuantity('en', '0.125')).toBe('0.125');
    expect(formatQuantity('de', '-6')).toBe('−6');
  });
  it('does not group thousands so values stay re-enterable', () => {
    expect(formatQuantity('de', '1234.5')).toBe('1234,5');
    expect(formatQuantity('en', '1234.5')).toBe('1234.5');
  });
});

describe('parseQuantity', () => {
  it('accepts comma and point in either language', () => {
    expect(parseQuantity('1,5')).toBe('1.5');
    expect(parseQuantity('1.5')).toBe('1.5');
    expect(parseQuantity(' 12 ')).toBe('12');
    expect(parseQuantity('0,25')).toBe('0.25');
    expect(parseQuantity(',5')).toBe('0.5');
    expect(parseQuantity('3,')).toBe('3');
  });
  it('rejects anything that is not a plain non-negative number', () => {
    for (const bad of ['', 'abc', '1,5,0', '1.2,3', '-1', '1.2345', '1 000']) {
      expect(parseQuantity(bad), bad).toBeNull();
    }
  });
});

describe('dates and times', () => {
  it('formats dates as 06.11.2026 (de) and 06/11/2026 (en)', () => {
    expect(formatDate('de', at, 'Europe/Berlin')).toBe('06.11.2026');
    expect(formatDate('en', at, 'Europe/Berlin')).toBe('06/11/2026');
  });
  it('formats 24-hour times in both languages', () => {
    expect(formatTime('de', at, 'Europe/Berlin')).toBe('14:30');
    expect(formatTime('en', at, 'Europe/Berlin')).toBe('14:30');
  });
  it('formats date and time together', () => {
    expect(formatDateTime('de', at, 'Europe/Berlin')).toBe('06.11.2026 14:30');
    expect(formatDateTime('en', at, 'Europe/Berlin')).toBe('06/11/2026 14:30');
  });
  it('respects the business time zone', () => {
    expect(formatTime('de', at, 'America/New_York')).toBe('08:30');
  });
});
