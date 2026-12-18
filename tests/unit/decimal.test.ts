import { describe, expect, it } from 'vitest';
import {
  add,
  compare,
  dec,
  eq,
  gt,
  gte,
  isZero,
  lt,
  lte,
  max,
  round1,
  sub,
  toStr,
  div,
} from '@/domain/decimal';

describe('decimal', () => {
  it('parses decimal strings with a point and normalises output', () => {
    expect(toStr(dec('1.5'))).toBe('1.5');
    expect(toStr(dec('10'))).toBe('10');
    expect(toStr(dec('0.250'))).toBe('0.25');
    expect(toStr(dec('-2.125'))).toBe('-2.125');
    expect(toStr(dec('007.100'))).toBe('7.1');
  });

  it('rejects malformed input and more than 3 decimal places', () => {
    for (const bad of ['', 'abc', '1,5', '1.2.3', '1.2345', '.', ' 1']) {
      expect(() => dec(bad), bad).toThrow();
    }
  });

  it('adds and subtracts exactly (no float drift)', () => {
    expect(toStr(add(dec('0.1'), dec('0.2')))).toBe('0.3');
    expect(toStr(sub(dec('9'), dec('15')))).toBe('-6');
    expect(toStr(sub(dec('1.5'), dec('1.5')))).toBe('0');
  });

  it('compares', () => {
    expect(compare(dec('1.5'), dec('1.50'))).toBe(0);
    expect(lt(dec('9'), dec('10'))).toBe(true);
    expect(lte(dec('10'), dec('10'))).toBe(true);
    expect(gt(dec('10.001'), dec('10'))).toBe(true);
    expect(gte(dec('2'), dec('3'))).toBe(false);
    expect(eq(dec('0'), dec('0.000'))).toBe(true);
    expect(isZero(dec('0.000'))).toBe(true);
    expect(toStr(max(dec('2'), dec('3')))).toBe('3');
  });

  it('rounds to one decimal place, half away from zero', () => {
    expect(toStr(round1(dec('1.25')))).toBe('1.3');
    expect(toStr(round1(dec('1.249')))).toBe('1.2');
    expect(toStr(round1(dec('-1.25')))).toBe('-1.3');
    expect(toStr(round1(dec('3')))).toBe('3');
  });

  it('divides to a rounded one-decimal result', () => {
    expect(toStr(round1(div(dec('9'), dec('4'))))).toBe('2.3');
    expect(toStr(round1(div(dec('10'), dec('3'))))).toBe('3.3');
    expect(() => div(dec('1'), dec('0'))).toThrow();
  });
});
