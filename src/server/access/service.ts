import { randomUUID } from 'node:crypto';
import { and, eq, inArray, isNull, lt, ne } from 'drizzle-orm';
import type { NextRequest, NextResponse } from 'next/server';
import { db } from '../db/client';
import { business, deviceUnlock, unlockAttempt } from '../db/schema';
import { encryptField } from '../crypto/fields';
import { env } from '../env';
import { getBusiness } from '../business';
import { withBusiness } from '../tenant';
import {
  afterFailure,
  attemptsLeft,
  generatePin,
  isValidPin,
  pinLookup,
  hashToken,
  isUnlockValid,
  LAST_SEEN_INTERVAL_MS,
  newDeviceToken,
  retryAfterSeconds,
  UNLOCK_MS,
  unlockExpiry,
  verifyPin,
  type AttemptState,
} from './policy';

export const DEVICE_COOKIE = 'pantry_device';
/** Non-secret random id for the per-device lockout key, set before the first attempt. */
export const DEVICE_ID_COOKIE = 'pantry_did';

export type UnlockResult =
  | { kind: 'ok'; token: string; locale: 'de' | 'en' }
  | { kind: 'wrong'; attemptsLeft: number }
  | { kind: 'locked'; retryAfter: number }
  | { kind: 'deactivated' };

export interface Requester {
  deviceId: string;
  ip: string;
  userAgent?: string | null;
}

export function requesterFrom(req: NextRequest): Requester & { newDeviceId: boolean } {
  const existing = req.cookies.get(DEVICE_ID_COOKIE)?.value;
  const valid = existing && /^[0-9a-f-]{36}$/.test(existing);
  const forwarded = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  return {
    deviceId: valid ? existing : randomUUID(),
    newDeviceId: !valid,
    ip: forwarded || req.headers.get('x-real-ip') || 'unknown',
    userAgent: req.headers.get('user-agent'),
  };
}

const attemptKeys = (r: Requester) => [`device:${r.deviceId}`, `ip:${r.ip}`];

async function loadAttempts(keys: string[]) {
  const rows = await db().select().from(unlockAttempt).where(inArray(unlockAttempt.key, keys));
  return new Map(rows.map((r) => [r.key, { failures: r.failures, lockedUntil: r.lockedUntil }]));
}

async function lockoutFor(r: Requester, now: Date): Promise<number> {
  const attempts = await loadAttempts(attemptKeys(r));
  return Math.max(0, ...[...attempts.values()].map((s) => retryAfterSeconds(s, now)));
}

/** Records a wrong PIN on both keys. Returns the strictest resulting state. */
async function recordFailure(
  r: Requester,
  now: Date,
): Promise<Extract<UnlockResult, { kind: 'wrong' | 'locked' }>> {
  const keys = attemptKeys(r);
  const attempts = await loadAttempts(keys);
  const states: AttemptState[] = [];
  for (const key of keys) {
    const next = afterFailure(attempts.get(key), now);
    states.push(next);
    await db()
      .insert(unlockAttempt)
      .values({ key, failures: next.failures, lockedUntil: next.lockedUntil, lastFailedAt: now })
      .onConflictDoUpdate({
        target: unlockAttempt.key,
        set: { failures: next.failures, lockedUntil: next.lockedUntil, lastFailedAt: now },
      });
  }
  const retryAfter = Math.max(...states.map((s) => retryAfterSeconds(s, now)));
  if (retryAfter > 0) return { kind: 'locked', retryAfter };
  return { kind: 'wrong', attemptsLeft: Math.min(...states.map(attemptsLeft)) };
}

async function clearFailures(r: Requester): Promise<void> {
  await db()
    .update(unlockAttempt)
    .set({ failures: 0, lockedUntil: null })
    .where(inArray(unlockAttempt.key, attemptKeys(r)));
}

async function createUnlock(
  businessId: string,
  userAgent: string | null | undefined,
  now: Date,
): Promise<string> {
  const token = newDeviceToken();
  await db()
    .insert(deviceUnlock)
    .values({
      businessId,
      tokenHash: hashToken(token),
      userAgent: userAgent ?? null,
      lastSeenAt: now,
      expiresAt: unlockExpiry(now),
    });
  return token;
}

const dataKey = () => env().PANTRY_DATA_KEY ?? '';

/** The lookup value of a PIN, or null when it is not a valid 6-digit PIN. */
function lookupOf(pin: string): string | null {
  return isValidPin(pin) ? pinLookup(pin, dataKey()) : null;
}

/**
 * Resolves a PIN to the one business that holds it. Businesses created before multi-business only
 * have a legacy scrypt hash (4–8 digits); those are checked when no lookup matches.
 */
async function businessForPin(pin: string) {
  const lookup = lookupOf(pin);
  if (lookup) {
    const [hit] = await db().select().from(business).where(eq(business.pinLookup, lookup));
    if (hit) return hit;
  }
  const legacy = await db().select().from(business).where(isNull(business.pinLookup));
  for (const b of legacy) {
    if (b.pinHash && (await verifyPin(pin, b.pinHash))) return b;
  }
  return null;
}

/**
 * Checks a PIN with lockout. The PIN alone picks the business. "No such PIN" and "wrong PIN" are
 * the same answer and count the same toward the lockout. The PIN itself is never logged or stored.
 */
export async function unlock(pin: string, r: Requester, now = new Date()): Promise<UnlockResult> {
  const retryAfter = await lockoutFor(r, now);
  if (retryAfter > 0) return { kind: 'locked', retryAfter };
  const found = await businessForPin(pin);
  if (!found) return recordFailure(r, now);
  await clearFailures(r);
  // The PIN is right but the account is switched off: say so instead of unlocking.
  if (found.deactivatedAt) return { kind: 'deactivated' };
  return {
    kind: 'ok',
    token: await createUnlock(found.id, r.userAgent, now),
    locale: found.locale,
  };
}

/** Resolves a device token to its unlock row when valid; refreshes last_seen at most hourly. */
export async function validUnlock(token: string | undefined, now = new Date()) {
  if (!token) return null;
  const [hit] = await db()
    .select({ unlock: deviceUnlock, off: business.deactivatedAt })
    .from(deviceUnlock)
    .innerJoin(business, eq(business.id, deviceUnlock.businessId))
    .where(eq(deviceUnlock.tokenHash, hashToken(token)))
    .limit(1);
  // A deactivated business locks its devices at once, without deleting anything.
  if (!hit || hit.off || !isUnlockValid(hit.unlock.expiresAt, now)) return null;
  const row = hit.unlock;
  if (now.getTime() - row.lastSeenAt.getTime() > LAST_SEEN_INTERVAL_MS) {
    await db().update(deviceUnlock).set({ lastSeenAt: now }).where(eq(deviceUnlock.id, row.id));
  }
  return row;
}

/** True when this device's token belongs to a deactivated business (to explain the lock). */
export async function isDeactivatedDevice(token: string | undefined): Promise<boolean> {
  if (!token) return false;
  const [hit] = await db()
    .select({ off: business.deactivatedAt })
    .from(deviceUnlock)
    .innerJoin(business, eq(business.id, deviceUnlock.businessId))
    .where(eq(deviceUnlock.tokenHash, hashToken(token)))
    .limit(1);
  return Boolean(hit?.off);
}

export async function isUnlocked(req: NextRequest): Promise<boolean> {
  return (await validUnlock(req.cookies.get(DEVICE_COOKIE)?.value)) !== null;
}

export async function lock(token: string | undefined): Promise<void> {
  if (!token) return;
  await db()
    .delete(deviceUnlock)
    .where(eq(deviceUnlock.tokenHash, hashToken(token)));
}

export type ChangePinResult =
  | { kind: 'ok' }
  | { kind: 'wrong'; attemptsLeft: number }
  | { kind: 'locked'; retryAfter: number }
  | { kind: 'taken' };

/** True when another business already holds this PIN (never says which). */
export async function pinTaken(pin: string, exceptBusinessId?: string): Promise<boolean> {
  const rows = await db()
    .select({ id: business.id })
    .from(business)
    .where(eq(business.pinLookup, pinLookup(pin, dataKey())));
  return rows.some((r) => r.id !== exceptBusinessId);
}

/** Stores a new PIN for a business and locks every one of its devices except `keepToken`. */
export async function setBusinessPin(
  businessId: string,
  newPin: string,
  keepToken?: string,
  now = new Date(),
): Promise<'ok' | 'taken'> {
  if (await pinTaken(newPin, businessId)) return 'taken';
  try {
    await db().transaction(async (tx) => {
      await tx
        .update(business)
        .set({
          pinLookup: pinLookup(newPin, dataKey()),
          pinEnc: encryptField(newPin),
          pinHash: '',
          pinChangedAt: now,
        })
        .where(eq(business.id, businessId));
      const mine = eq(deviceUnlock.businessId, businessId);
      await tx
        .delete(deviceUnlock)
        .where(keepToken ? and(mine, ne(deviceUnlock.tokenHash, hashToken(keepToken))) : mine);
    });
  } catch (err) {
    // Lost a race against another business choosing the same PIN: the unique index decides.
    if ((err as { code?: string }).code === '23505') return 'taken';
    throw err;
  }
  return 'ok';
}

/** A random 6-digit PIN that no business holds yet. */
export async function generateUniquePin(): Promise<string> {
  for (let i = 0; i < 50; i++) {
    const pin = generatePin();
    if (!(await pinTaken(pin))) return pin;
  }
  throw new Error('Could not find a free PIN');
}

/**
 * Changes the current business's PIN after checking the current one (counts toward the lockout)
 * and locks every other device of that business.
 */
export async function changePin(
  currentPin: string,
  newPin: string,
  currentToken: string | undefined,
  r: Requester,
  now = new Date(),
): Promise<ChangePinResult> {
  const retryAfter = await lockoutFor(r, now);
  if (retryAfter > 0) return { kind: 'locked', retryAfter };
  const current = await getBusiness();
  const matches = current.pinLookup
    ? lookupOf(currentPin) === current.pinLookup
    : Boolean(current.pinHash) && (await verifyPin(currentPin, current.pinHash));
  if (!matches) {
    return recordFailure(r, now);
  }
  await clearFailures(r);
  const result = await setBusinessPin(current.id, newPin, currentToken, now);
  return result === 'taken' ? { kind: 'taken' } : { kind: 'ok' };
}

/** Admin reset for a forgotten PIN: new PIN, every device of that business locked. */
export async function resetPin(
  businessId: string,
  newPin: string,
  now = new Date(),
): Promise<'ok' | 'taken'> {
  return withBusiness(businessId, async () => {
    const result = await setBusinessPin(businessId, newPin, undefined, now);
    if (result === 'ok') await db().delete(unlockAttempt);
    return result;
  });
}

/** Daily housekeeping: drop expired unlocks. */
export async function deleteExpiredUnlocks(now = new Date()): Promise<void> {
  await db().delete(deviceUnlock).where(lt(deviceUnlock.expiresAt, now));
}

export function setDeviceCookie(res: NextResponse, token: string): void {
  res.cookies.set(DEVICE_COOKIE, token, {
    httpOnly: true,
    secure: !env().PANTRY_INSECURE_COOKIES,
    sameSite: 'lax',
    path: '/',
    maxAge: Math.floor(UNLOCK_MS / 1000),
  });
}

/** Remembers the business language on this device so the PIN screen can use it while locked. */
export function setLocaleCookie(res: NextResponse, locale: string): void {
  res.cookies.set('pantry_locale', locale, {
    sameSite: 'lax',
    path: '/',
    maxAge: 400 * 24 * 60 * 60,
  });
}

export function clearDeviceCookie(res: NextResponse): void {
  res.cookies.set(DEVICE_COOKIE, '', {
    httpOnly: true,
    secure: !env().PANTRY_INSECURE_COOKIES,
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
}

export function setDeviceIdCookie(res: NextResponse, deviceId: string): void {
  res.cookies.set(DEVICE_ID_COOKIE, deviceId, {
    httpOnly: true,
    secure: !env().PANTRY_INSECURE_COOKIES,
    sameSite: 'lax',
    path: '/',
    maxAge: 400 * 24 * 60 * 60,
  });
}
