import { createHmac, timingSafeEqual } from 'node:crypto';

/** Constant-time check of a hex HMAC-SHA256 signature over the raw body. */
export function verifyHmac(
  secret: string | undefined,
  rawBody: string,
  signature: string | null,
  prefix = '',
): boolean {
  if (!secret || !signature) return false;
  const given = signature.startsWith(prefix) ? signature.slice(prefix.length) : signature;
  const expected = createHmac('sha256', secret).update(rawBody).digest('hex');
  const a = Buffer.from(given, 'hex');
  const b = Buffer.from(expected, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}

export function sign(secret: string, rawBody: string): string {
  return createHmac('sha256', secret).update(rawBody).digest('hex');
}
