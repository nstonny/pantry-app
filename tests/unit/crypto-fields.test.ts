import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { decryptWith, encryptWith, parseKey } from '@/server/crypto/fields';

const key = randomBytes(32);

describe('AES-GCM field encryption', () => {
  it('round-trips text including non-ASCII', () => {
    const plain = 'bäckerei@example.de';
    expect(decryptWith(key, encryptWith(key, plain))).toBe(plain);
  });

  it('uses a fresh IV each time and never stores the plaintext', () => {
    const a = encryptWith(key, '+4915112345678');
    const b = encryptWith(key, '+4915112345678');
    expect(a.equals(b)).toBe(false);
    expect(a.toString('utf8')).not.toContain('4915112345678');
  });

  it('rejects tampered ciphertext and the wrong key', () => {
    const payload = encryptWith(key, 'secret');
    const tampered = Buffer.from(payload);
    tampered[tampered.length - 1]! ^= 0xff;
    expect(() => decryptWith(key, tampered)).toThrow();
    expect(() => decryptWith(randomBytes(32), payload)).toThrow();
  });

  it('requires a 32-byte base64 key', () => {
    expect(() => parseKey(undefined)).toThrow(/required/);
    expect(() => parseKey(Buffer.alloc(16).toString('base64'))).toThrow(/32 bytes/);
    expect(parseKey(key.toString('base64')).equals(key)).toBe(true);
  });
});
