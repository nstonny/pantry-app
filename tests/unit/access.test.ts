import { describe, expect, it } from 'vitest';
import {
  afterFailure,
  attemptsLeft,
  generatePin,
  hashPin,
  hashToken,
  isUnlockValid,
  isValidPin,
  lockoutMinutes,
  newDeviceToken,
  pinLookup,
  retryAfterSeconds,
  unlockExpiry,
  unlocksToKeepOnPinChange,
  verifyPin,
} from '@/server/access/policy';

const now = new Date('2026-11-08T10:00:00Z');

describe('PIN format', () => {
  it('accepts exactly 6 digits', () => {
    for (const ok of ['123456', '000000', '246810']) expect(isValidPin(ok), ok).toBe(true);
    for (const bad of ['12345', '1234567', '12a456', ' 12345', '', '12.456', 123456, '1234']) {
      expect(isValidPin(bad), String(bad)).toBe(false);
    }
  });

  it('generates 6-digit PINs', () => {
    for (let i = 0; i < 50; i++) expect(isValidPin(generatePin())).toBe(true);
  });
});

describe('PIN lookup', () => {
  const key = Buffer.alloc(32, 7).toString('base64');
  it('is deterministic, keyed and never contains the PIN', () => {
    expect(pinLookup('246810', key)).toBe(pinLookup('246810', key));
    expect(pinLookup('246810', key)).not.toBe(pinLookup('246811', key));
    expect(pinLookup('246810', key)).not.toBe(
      pinLookup('246810', Buffer.alloc(32, 8).toString('base64')),
    );
    expect(pinLookup('246810', key)).toMatch(/^[0-9a-f]{64}$/);
    expect(pinLookup('246810', key)).not.toContain('246810');
  });
  it('rejects a PIN that is not 6 digits', () => {
    expect(() => pinLookup('1234', key)).toThrow();
  });
});

describe('legacy scrypt hash', () => {
  it('verifies the right PIN and rejects a wrong one', async () => {
    const stored = await hashPin('2468');
    expect(stored.startsWith('scrypt$')).toBe(true);
    expect(stored).not.toContain('2468');
    expect(await verifyPin('2468', stored)).toBe(true);
    expect(await verifyPin('2469', stored)).toBe(false);
  });

  it('salts every hash', async () => {
    expect(await hashPin('2468')).not.toBe(await hashPin('2468'));
  });

  it('rejects malformed stored hashes and refuses to hash invalid PINs', async () => {
    expect(await verifyPin('2468', '')).toBe(false);
    expect(await verifyPin('2468', 'plain$2468')).toBe(false);
    await expect(hashPin('12')).rejects.toThrow();
  });
});

describe('lockout', () => {
  it('locks for 15 minutes on the 5th wrong PIN in a row', () => {
    let state = afterFailure(undefined, now);
    expect(attemptsLeft(state)).toBe(4);
    for (let i = 0; i < 3; i++) state = afterFailure(state, now);
    expect(state.failures).toBe(4);
    expect(state.lockedUntil).toBeNull();
    expect(attemptsLeft(state)).toBe(1);
    state = afterFailure(state, now);
    expect(state.lockedUntil?.toISOString()).toBe('2026-11-08T10:15:00.000Z');
    expect(retryAfterSeconds(state, now)).toBe(900);
    expect(lockoutMinutes(retryAfterSeconds(state, now))).toBe(15);
  });

  it('allows attempts again once the lockout has passed, starting a fresh count', () => {
    const locked = { failures: 5, lockedUntil: new Date(now.getTime() + 1000) };
    const later = new Date(now.getTime() + 2000);
    expect(retryAfterSeconds(locked, later)).toBe(0);
    expect(afterFailure(locked, later)).toEqual({ failures: 1, lockedUntil: null });
  });

  it('never shows zero minutes', () => {
    expect(lockoutMinutes(1)).toBe(1);
    expect(lockoutMinutes(61)).toBe(2);
  });
});

describe('device unlock', () => {
  it('lasts 30 days', () => {
    const expiry = unlockExpiry(now);
    expect(expiry.toISOString()).toBe('2026-12-08T10:00:00.000Z');
    expect(isUnlockValid(expiry, new Date('2026-12-08T09:59:59Z'))).toBe(true);
    expect(isUnlockValid(expiry, new Date('2026-12-08T10:00:00Z'))).toBe(false);
  });

  it('stores only a SHA-256 of a random token', () => {
    const token = newDeviceToken();
    expect(token.length).toBeGreaterThanOrEqual(43);
    expect(hashToken(token)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashToken(token)).not.toContain(token);
    expect(newDeviceToken()).not.toBe(token);
  });

  it('a PIN change keeps only the changing device unlocked', () => {
    expect(unlocksToKeepOnPinChange('a', ['a', 'b', 'c'])).toEqual(['a']);
    expect(unlocksToKeepOnPinChange(null, ['a', 'b'])).toEqual([]);
  });
});
