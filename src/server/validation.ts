import { z } from 'zod';
import { isDecimal } from '@/domain/decimal';

/** E.164: "+" then 7–15 digits, no leading zero in the country code. */
export const E164 = /^\+[1-9]\d{6,14}$/;
export const isE164 = (v: string) => E164.test(v);
export const isEmail = (v: string) => z.email().safeParse(v).success;

/** Owner-typed text: trimmed; empty counts as missing. */
export const text = () => z.string().trim();
export const requiredText = () => z.string().trim().min(1);

/** API decimal strings ("1.5"), with a check on the value. */
export function decimalString(check: 'nonNegative' | 'positive') {
  return z
    .string()
    .trim()
    .refine((v) => isDecimal(v), 'invalid')
    .refine(
      (v) => (check === 'positive' ? !/^-|^0+(\.0*)?$/.test(v) : !v.startsWith('-')),
      'invalid',
    );
}

/** Normalises an empty string or null to null. */
export const blankToNull = (v: string | null | undefined) =>
  v == null || v.trim() === '' ? null : v.trim();
