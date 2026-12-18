import {
  createHmac,
  randomBytes,
  randomInt,
  scrypt as scryptCb,
  timingSafeEqual,
  createHash,
  type ScryptOptions,
} from 'node:crypto';

/**
 * PIN rules: exactly 6 digits, unique across businesses (the PIN alone resolves the business), so
 * it is stored as a keyed HMAC (`pinLookup`, unique index) and never in plain text. 5 wrong PINs in
 * a row per key → 15-minute lockout, unlock valid 30 days. The scrypt functions below only verify
 * legacy 4–8 digit PINs of installs that predate multi-business.
 */

export const PIN_LENGTH = 6;
export const PIN_PATTERN = /^[0-9]{6}$/;
const LEGACY_PIN_PATTERN = /^[0-9]{4,8}$/;
export const MAX_FAILURES = 5;
export const LOCKOUT_MS = 15 * 60 * 1000;
export const UNLOCK_DAYS = 30;
export const UNLOCK_MS = UNLOCK_DAYS * 24 * 60 * 60 * 1000;
export const LAST_SEEN_INTERVAL_MS = 60 * 60 * 1000;

const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 32 } as const;

function scrypt(
  password: string,
  salt: Buffer,
  keylen: number,
  opts: ScryptOptions,
): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scryptCb(password, salt, keylen, opts, (err, key) => (err ? reject(err) : resolve(key))),
  );
}

export function isValidPin(pin: unknown): pin is string {
  return typeof pin === 'string' && PIN_PATTERN.test(pin);
}

/**
 * Keyed lookup value for a PIN: HMAC-SHA-256 with a key derived from PANTRY_DATA_KEY, hex. Equal
 * PINs give equal values, which is what makes the unique index and the PIN-only lookup possible.
 */
export function pinLookup(pin: string, dataKeyBase64: string): string {
  if (!isValidPin(pin)) throw new RangeError('PIN must be 6 digits');
  const key = createHmac('sha256', Buffer.from(dataKeyBase64, 'base64'))
    .update('pantry-pin-lookup')
    .digest();
  return createHmac('sha256', key).update(pin).digest('hex');
}

/** A random 6-digit PIN (leading zeros allowed). */
export function generatePin(): string {
  return String(randomInt(0, 1_000_000)).padStart(PIN_LENGTH, '0');
}

/** Legacy format: scrypt$N$r$p$<salt b64>$<hash b64>. Only used by tests of the old format. */
export async function hashPin(pin: string): Promise<string> {
  if (!LEGACY_PIN_PATTERN.test(pin)) throw new RangeError('PIN must be 4–8 digits');
  const salt = randomBytes(16);
  const key = await scrypt(pin, salt, SCRYPT.keylen, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p });
  return [
    'scrypt',
    SCRYPT.N,
    SCRYPT.r,
    SCRYPT.p,
    salt.toString('base64'),
    key.toString('base64'),
  ].join('$');
}

/** Verifies a legacy scrypt PIN hash (installs migrated from the single-business version). */
export async function verifyPin(pin: string, stored: string): Promise<boolean> {
  const parts = stored.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt' || typeof pin !== 'string') return false;
  const [, n, r, p, saltB64, hashB64] = parts as [string, string, string, string, string, string];
  const expected = Buffer.from(hashB64, 'base64');
  const key = await scrypt(pin, Buffer.from(saltB64, 'base64'), expected.length, {
    N: Number(n),
    r: Number(r),
    p: Number(p),
  });
  return key.length === expected.length && timingSafeEqual(key, expected);
}

export function newDeviceToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export interface AttemptState {
  failures: number;
  lockedUntil: Date | null;
}

/** Seconds left on a lockout, or 0 when attempts are allowed. */
export function retryAfterSeconds(state: AttemptState | undefined, now: Date): number {
  if (!state?.lockedUntil) return 0;
  const ms = state.lockedUntil.getTime() - now.getTime();
  return ms > 0 ? Math.ceil(ms / 1000) : 0;
}

/** State after a wrong PIN. The 5th failure in a row starts a 15-minute lockout. */
export function afterFailure(state: AttemptState | undefined, now: Date): AttemptState {
  const lockExpired = state?.lockedUntil && state.lockedUntil.getTime() <= now.getTime();
  const failures = (lockExpired ? 0 : (state?.failures ?? 0)) + 1;
  if (failures >= MAX_FAILURES) {
    return { failures, lockedUntil: new Date(now.getTime() + LOCKOUT_MS) };
  }
  return { failures, lockedUntil: null };
}

export function attemptsLeft(state: AttemptState): number {
  return Math.max(0, MAX_FAILURES - state.failures);
}

export function unlockExpiry(now: Date): Date {
  return new Date(now.getTime() + UNLOCK_MS);
}

export function isUnlockValid(expiresAt: Date, now: Date): boolean {
  return expiresAt.getTime() > now.getTime();
}

/** Minutes shown on the PIN screen, rounded up so "0 minutes" never shows. */
export function lockoutMinutes(retryAfter: number): number {
  return Math.max(1, Math.ceil(retryAfter / 60));
}

/**
 * Which device unlocks survive a PIN change: only the device that changed it (FR-032).
 */
export function unlocksToKeepOnPinChange(currentTokenHash: string | null, all: string[]): string[] {
  return currentTokenHash && all.includes(currentTokenHash) ? [currentTokenHash] : [];
}
