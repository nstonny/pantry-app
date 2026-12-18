/**
 * Exact decimal arithmetic for quantities (numeric(12,3) in the database).
 * Values are held as integer thousandths in a bigint, so 0.1 + 0.2 is exactly 0.3.
 * Pure: no framework or database imports (constitution IV).
 */

const SCALE = 1000n;
const PATTERN = /^-?\d+(\.\d{1,3})?$/;

declare const brand: unique symbol;
export type Decimal = bigint & { readonly [brand]: 'Decimal' };

const wrap = (v: bigint) => v as Decimal;

/** Parses an API decimal string ("1.5", point only). Throws on anything else. */
export function dec(input: string): Decimal {
  if (!PATTERN.test(input)) throw new RangeError(`Invalid decimal: "${input}"`);
  const negative = input.startsWith('-');
  const [whole = '0', frac = ''] = (negative ? input.slice(1) : input).split('.');
  const value = BigInt(whole) * SCALE + BigInt(frac.padEnd(3, '0'));
  return wrap(negative ? -value : value);
}

/** True when the string is a valid API decimal. */
export function isDecimal(input: string): boolean {
  return PATTERN.test(input);
}

export function fromInt(n: number): Decimal {
  return wrap(BigInt(n) * SCALE);
}

export const ZERO = wrap(0n);

export function toStr(d: Decimal): string {
  const negative = d < 0n;
  const abs = negative ? -d : d;
  const whole = abs / SCALE;
  const frac = (abs % SCALE).toString().padStart(3, '0').replace(/0+$/, '');
  return `${negative ? '-' : ''}${whole}${frac ? `.${frac}` : ''}`;
}

/** Normalises a decimal string, e.g. "10.000" → "10". */
export function norm(input: string): string {
  return toStr(dec(input));
}

export const add = (a: Decimal, b: Decimal) => wrap(a + b);
export const sub = (a: Decimal, b: Decimal) => wrap(a - b);
export const compare = (a: Decimal, b: Decimal): -1 | 0 | 1 => (a < b ? -1 : a > b ? 1 : 0);
export const eq = (a: Decimal, b: Decimal) => a === b;
export const lt = (a: Decimal, b: Decimal) => a < b;
export const lte = (a: Decimal, b: Decimal) => a <= b;
export const gt = (a: Decimal, b: Decimal) => a > b;
export const gte = (a: Decimal, b: Decimal) => a >= b;
export const isZero = (a: Decimal) => a === 0n;
export const max = (a: Decimal, b: Decimal) => (a >= b ? a : b);
export const min = (a: Decimal, b: Decimal) => (a <= b ? a : b);

/** Rounds to one decimal place, half away from zero. */
export function round1(d: Decimal): Decimal {
  const step = 100n; // 0.1 in thousandths
  const negative = d < 0n;
  const abs = negative ? -d : d;
  const rounded = ((abs + step / 2n) / step) * step;
  return wrap(negative ? -rounded : rounded);
}

/** Divides with 3-place precision (half away from zero). Throws on division by zero. */
export function div(a: Decimal, b: Decimal): Decimal {
  if (b === 0n) throw new RangeError('Division by zero');
  const negative = a < 0n !== b < 0n;
  const num = (a < 0n ? -a : a) * SCALE * 2n;
  const den = b < 0n ? -b : b;
  const q = (num / den + 1n) / 2n;
  return wrap(negative ? -q : q);
}
