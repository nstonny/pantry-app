import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { env } from '../env';

/**
 * AES-256-GCM field encryption for contact details at rest (research §9).
 * Layout: version (1 byte) | IV (12 bytes) | auth tag (16 bytes) | ciphertext.
 */

const VERSION = 1;
const IV_LENGTH = 12;
const TAG_LENGTH = 16;

export function parseKey(base64: string | undefined): Buffer {
  if (!base64) throw new Error('PANTRY_DATA_KEY is required to encrypt contact details');
  const key = Buffer.from(base64, 'base64');
  if (key.length !== 32) throw new Error('PANTRY_DATA_KEY must be 32 bytes, base64-encoded');
  return key;
}

export function encryptWith(key: Buffer, plaintext: string): Buffer {
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  return Buffer.concat([Buffer.from([VERSION]), iv, cipher.getAuthTag(), ciphertext]);
}

export function decryptWith(key: Buffer, payload: Buffer): string {
  if (payload.length < 1 + IV_LENGTH + TAG_LENGTH || payload[0] !== VERSION) {
    throw new Error('Unsupported encrypted field');
  }
  const iv = payload.subarray(1, 1 + IV_LENGTH);
  const tag = payload.subarray(1 + IV_LENGTH, 1 + IV_LENGTH + TAG_LENGTH);
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([
    decipher.update(payload.subarray(1 + IV_LENGTH + TAG_LENGTH)),
    decipher.final(),
  ]).toString('utf8');
}

export function encryptField(plaintext: string): Buffer {
  return encryptWith(parseKey(env().PANTRY_DATA_KEY), plaintext);
}

export function decryptField(payload: Buffer): string {
  return decryptWith(parseKey(env().PANTRY_DATA_KEY), payload);
}

export function encryptOptional(plaintext: string | null | undefined): Buffer | null {
  return plaintext ? encryptField(plaintext) : null;
}

export function decryptOptional(payload: Buffer | null | undefined): string | null {
  return payload ? decryptField(payload) : null;
}
