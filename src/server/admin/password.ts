import * as nodeCrypto from 'node:crypto';
import { randomBytes, timingSafeEqual } from 'node:crypto';

// crypto.argon2 exists from Node 24.7; the installed type definitions predate it.
const argon2 = (
  nodeCrypto as unknown as {
    argon2: (
      algorithm: 'argon2id',
      params: Record<string, unknown>,
      cb: (err: Error | null, key: Buffer) => void,
    ) => void;
  }
).argon2;

/**
 * Admin password hashing: argon2id (Node's built-in implementation, no native dependency).
 * Stored as `argon2id$m$t$p$<salt b64>$<hash b64>`; the parameters travel with the hash so they can
 * be raised later without breaking existing admins. Cost follows the OWASP minimum (19 MiB, t=2).
 */
const PARAMS = { memory: 19456, passes: 2, parallelism: 1, tagLength: 32 } as const;

function derive(
  password: string,
  nonce: Buffer,
  p: { memory: number; passes: number; parallelism: number; tagLength: number },
): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    argon2('argon2id', { message: password, nonce, ...p }, (err, key) =>
      err ? reject(err) : resolve(key),
    ),
  );
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(password, salt, PARAMS);
  return [
    'argon2id',
    PARAMS.memory,
    PARAMS.passes,
    PARAMS.parallelism,
    salt.toString('base64'),
    key.toString('base64'),
  ].join('$');
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split('$');
  if (parts.length !== 6 || parts[0] !== 'argon2id') return false;
  const [, m, t, p, saltB64, hashB64] = parts as [string, string, string, string, string, string];
  const expected = Buffer.from(hashB64, 'base64');
  const key = await derive(password, Buffer.from(saltB64, 'base64'), {
    memory: Number(m),
    passes: Number(t),
    parallelism: Number(p),
    tagLength: expected.length,
  });
  return key.length === expected.length && timingSafeEqual(key, expected);
}
