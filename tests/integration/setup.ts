import { randomBytes } from 'node:crypto';
import { NextRequest } from 'next/server';
import postgres from 'postgres';
import { afterAll, beforeAll, beforeEach } from 'vitest';
import { adminUrl, TEMPLATE_DB, urlForDatabase } from './db-url';

export const TEST_PIN = '246810';

// Environment for the code under test. Set before any module reads env().
process.env.PANTRY_DATA_KEY ??= Buffer.alloc(32, 7).toString('base64');
process.env.PANTRY_INSECURE_COOKIES = '';

let dbName = '';
let testBusinessIdValue = '';

/** Id of the business every test file starts with. */
export function testBusinessId(): string {
  return testBusinessIdValue;
}

/**
 * Gives the test file its own fresh database cloned from the migrated template, with the PIN set
 * so that service calls act for it. Call once at the top of each integration test file.
 */
export function setupTestDatabase() {
  beforeAll(async () => {
    dbName = `pantry_test_${randomBytes(6).toString('hex')}`;
    const admin = postgres(adminUrl, { max: 1, onnotice: () => {} });
    await admin.unsafe(`create database "${dbName}" template "${TEMPLATE_DB}"`);
    await admin.end();
    process.env.DATABASE_URL = urlForDatabase(dbName);
    const { resetEnvCache } = await import('@/server/env');
    resetEnvCache();
    const { closeDb } = await import('@/server/db/client');
    await closeDb();
    const { db } = await import('@/server/db/client');
    const { business } = await import('@/server/db/schema');
    const { pinLookup } = await import('@/server/access/policy');
    const { setFallbackBusinessForTests } = await import('@/server/tenant');
    // The first migration inserts one business; it is the test business, holding TEST_PIN.
    const [b] = await db()
      .update(business)
      .set({ pinLookup: pinLookup(TEST_PIN, process.env.PANTRY_DATA_KEY!) })
      .returning({ id: business.id });
    testBusinessIdValue = b!.id;
    setFallbackBusinessForTests(b!.id);
  });

  afterAll(async () => {
    const { closeDb } = await import('@/server/db/client');
    await closeDb();
    const admin = postgres(adminUrl, { max: 1, onnotice: () => {} });
    await admin.unsafe(`drop database if exists "${dbName}" with (force)`);
    await admin.end();
  });
}

/** Clears unlocks and attempts between tests so lockouts do not leak. */
export function resetAccessBetweenTests() {
  beforeEach(async () => {
    const { db } = await import('@/server/db/client');
    const { deviceUnlock, unlockAttempt } = await import('@/server/db/schema');
    await db().delete(deviceUnlock);
    await db().delete(unlockAttempt);
  });
}

/** Creates a valid device unlock and returns its cookie header value. */
export async function unlockedCookie(businessId: string = testBusinessId()): Promise<string> {
  const { db } = await import('@/server/db/client');
  const { deviceUnlock } = await import('@/server/db/schema');
  const { hashToken, newDeviceToken, unlockExpiry } = await import('@/server/access/policy');
  const token = newDeviceToken();
  await db()
    .insert(deviceUnlock)
    .values({ businessId, tokenHash: hashToken(token), expiresAt: unlockExpiry(new Date()) });
  return `pantry_device=${token}`;
}

/** Writes a completed setup straight into the business row. */
export async function completeSetup(overrides: Record<string, unknown> = {}) {
  const { updateBusiness } = await import('@/server/business');
  return updateBusiness({
    name: 'Café Linde',
    timeZone: 'Europe/Berlin',
    briefTime: '06:15',
    alertChannel: 'email',
    alertEmail: 'owner@example.com',
    contactPerson: 'Mara',
    deliveryAddress: 'Lindenstraße 1, 10969 Berlin',
    setupCompletedAt: new Date(),
    ...overrides,
  });
}

export interface RequestInit {
  body?: unknown;
  cookie?: string;
  headers?: Record<string, string>;
}

export function request(method: string, path: string, init: RequestInit = {}): NextRequest {
  const headers: Record<string, string> = { ...init.headers };
  if (init.cookie) headers.cookie = init.cookie;
  if (init.body !== undefined) headers['content-type'] = 'application/json';
  return new NextRequest(new URL(path, 'http://localhost:3000'), {
    method,
    headers,
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
}

export const noParams = { params: Promise.resolve({}) } as {
  params: Promise<Record<string, never>>;
};
export const withParams = <P>(params: P) => ({ params: Promise.resolve(params) });

/** Pulls `name=value` for a cookie out of a response's Set-Cookie headers. */
export function setCookie(
  res: Response,
  name: string,
): { value: string; attributes: string } | null {
  for (const header of res.headers.getSetCookie()) {
    const [pair = '', ...attrs] = header.split(';');
    const [k, ...v] = pair.split('=');
    if (k?.trim() === name) return { value: v.join('='), attributes: attrs.join(';').trim() };
  }
  return null;
}
