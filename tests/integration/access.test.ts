import { readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { eq } from 'drizzle-orm';
import { afterEach, describe, expect, it } from 'vitest';
import { POST as lockRoute } from '@/app/api/lock/route';
import { GET as getSettings } from '@/app/api/settings/route';
import { PUT as changePinRoute } from '@/app/api/settings/pin/route';
import { POST as unlockRoute } from '@/app/api/unlock/route';
import { gate } from '@/server/access/gate';
import { updateBusiness } from '@/server/business';
import { db } from '@/server/db/client';
import { deviceUnlock, unlockAttempt } from '@/server/db/schema';
import {
  completeSetup,
  noParams,
  request,
  resetAccessBetweenTests,
  setCookie,
  testBusinessId,
  TEST_PIN,
  unlockedCookie,
  setupTestDatabase,
} from './setup';

setupTestDatabase();
resetAccessBetweenTests();

const deviceA = 'pantry_did=11111111-1111-4111-8111-111111111111';
const deviceB = 'pantry_did=22222222-2222-4222-8222-222222222222';

function unlockReq(pin: string, opts: { cookie?: string; ip?: string } = {}) {
  return request('POST', '/api/unlock', {
    body: { pin },
    cookie: opts.cookie ?? deviceA,
    headers: { 'x-forwarded-for': opts.ip ?? '203.0.113.7' },
  });
}

describe('POST /unlock', () => {
  it('sets an httpOnly, Secure, SameSite=Lax device cookie for the right PIN', async () => {
    const res = await unlockRoute(unlockReq(TEST_PIN), noParams);
    expect(res.status).toBe(204);
    const cookie = setCookie(res, 'pantry_device');
    expect(cookie?.value).toBeTruthy();
    expect(cookie?.attributes).toMatch(/HttpOnly/i);
    expect(cookie?.attributes).toMatch(/Secure/i);
    expect(cookie?.attributes).toMatch(/SameSite=lax/i);
    expect(cookie?.attributes).toMatch(/Max-Age=2592000/);
    // Only the SHA-256 of the token is stored.
    const rows = await db().select().from(deviceUnlock);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.tokenHash).not.toBe(cookie!.value);
    expect(rows[0]!.tokenHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('answers 401 wrong_pin with attempts left, in German by default', async () => {
    const res = await unlockRoute(unlockReq('000000'), noParams);
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.error).toMatchObject({
      code: 'wrong_pin',
      message: 'Falsche PIN',
      attempts_left: 4,
    });
    expect(setCookie(res, 'pantry_device')).toBeNull();
  });

  it('treats a malformed PIN as wrong', async () => {
    const res = await unlockRoute(unlockReq('12'), noParams);
    expect(res.status).toBe(401);
  });

  it('locks a device out for 15 minutes after 5 wrong PINs (429 with retry_after)', async () => {
    for (let i = 4; i >= 1; i--) {
      const res = await unlockRoute(unlockReq('000000'), noParams);
      expect((await res.json()).error.attempts_left).toBe(i);
    }
    const fifth = await unlockRoute(unlockReq('000000'), noParams);
    expect(fifth.status).toBe(429);
    const body = await fifth.json();
    expect(body.error.code).toBe('too_many_attempts');
    expect(body.error.retry_after).toBeGreaterThan(890);
    expect(body.error.message).toBe('Zu viele Versuche. Bitte in 15 Minuten erneut versuchen.');
    expect(fifth.headers.get('retry-after')).toBe(String(body.error.retry_after));

    // Even the right PIN is refused while locked.
    const right = await unlockRoute(unlockReq(TEST_PIN), noParams);
    expect(right.status).toBe(429);
  });

  it('locks per network address too, so another device on the same IP is refused', async () => {
    for (let i = 0; i < 5; i++)
      await unlockRoute(unlockReq('0000', { ip: '198.51.100.1' }), noParams);
    const other = await unlockRoute(
      unlockReq(TEST_PIN, { cookie: deviceB, ip: '198.51.100.1' }),
      noParams,
    );
    expect(other.status).toBe(429);
    // A different device on a different address is not affected.
    const elsewhere = await unlockRoute(
      unlockReq(TEST_PIN, { cookie: deviceB, ip: '198.51.100.2' }),
      noParams,
    );
    expect(elsewhere.status).toBe(204);
  });

  it('records wrong attempts and resets them after a success', async () => {
    await unlockRoute(unlockReq('000000'), noParams);
    await unlockRoute(unlockReq('000000'), noParams);
    let [row] = await db()
      .select()
      .from(unlockAttempt)
      .where(eq(unlockAttempt.key, 'ip:203.0.113.7'));
    expect(row!.failures).toBe(2);
    expect(row!.lastFailedAt).not.toBeNull();
    await unlockRoute(unlockReq(TEST_PIN), noParams);
    [row] = await db().select().from(unlockAttempt).where(eq(unlockAttempt.key, 'ip:203.0.113.7'));
    expect(row!.failures).toBe(0);
  });

  it('assigns a device id cookie when the device has none', async () => {
    const res = await unlockRoute(
      request('POST', '/api/unlock', {
        body: { pin: '0000' },
        headers: { 'x-forwarded-for': '192.0.2.9' },
      }),
      noParams,
    );
    expect(setCookie(res, 'pantry_did')?.value).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('answers in English when the business locale is English', async () => {
    await updateBusiness({ locale: 'en' });
    const res = await unlockRoute(unlockReq('000000'), noParams);
    expect((await res.json()).error.message).toBe('Wrong PIN');
    await updateBusiness({ locale: 'de' });
  });
});

describe('POST /lock', () => {
  it('deletes this device unlock and clears the cookie', async () => {
    const cookie = await unlockedCookie();
    const res = await lockRoute(request('POST', '/api/lock', { cookie }), noParams);
    expect(res.status).toBe(204);
    expect(setCookie(res, 'pantry_device')?.attributes).toMatch(/Max-Age=0/);
    const after = await getSettings(request('GET', '/api/settings', { cookie }), noParams);
    expect(after.status).toBe(401);
  });
});

describe('PUT /settings/pin', () => {
  it('changes the PIN and locks every other device', async () => {
    const mine = await unlockedCookie();
    const other = await unlockedCookie();
    const res = await changePinRoute(
      request('PUT', '/api/settings/pin', {
        cookie: `${mine}; ${deviceA}`,
        body: { current_pin: TEST_PIN, new_pin: '135790' },
      }),
      noParams,
    );
    expect(res.status).toBe(204);
    expect(
      (await getSettings(request('GET', '/api/settings', { cookie: mine }), noParams)).status,
    ).toBe(200);
    expect(
      (await getSettings(request('GET', '/api/settings', { cookie: other }), noParams)).status,
    ).toBe(401);

    expect((await unlockRoute(unlockReq(TEST_PIN), noParams)).status).toBe(401);
    expect((await unlockRoute(unlockReq('135790'), noParams)).status).toBe(204);

    // Restore the test PIN for the following tests.
    await changePinRoute(
      request('PUT', '/api/settings/pin', {
        cookie: mine,
        body: { current_pin: '135790', new_pin: TEST_PIN },
      }),
      noParams,
    );
  });

  it('refuses a wrong current PIN (401) and counts it toward the lockout', async () => {
    const cookie = `${await unlockedCookie()}; ${deviceA}`;
    const res = await changePinRoute(
      request('PUT', '/api/settings/pin', {
        cookie,
        headers: { 'x-forwarded-for': '203.0.113.7' },
        body: { current_pin: '0000', new_pin: '135799' },
      }),
      noParams,
    );
    expect(res.status).toBe(401);
    expect((await res.json()).error.attempts_left).toBe(4);
    const [row] = await db()
      .select()
      .from(unlockAttempt)
      .where(eq(unlockAttempt.key, 'ip:203.0.113.7'));
    expect(row!.failures).toBe(1);
  });

  it('refuses a new PIN that is not 4–8 digits (422)', async () => {
    const cookie = await unlockedCookie();
    const res = await changePinRoute(
      request('PUT', '/api/settings/pin', {
        cookie,
        body: { current_pin: TEST_PIN, new_pin: '12a' },
      }),
      noParams,
    );
    expect(res.status).toBe(422);
    expect((await res.json()).error.fields).toEqual({ new_pin: 'invalid' });
  });
});

describe('device unlock expiry', () => {
  it('asks for the PIN again after 30 days', async () => {
    const cookie = await unlockedCookie();
    await db()
      .update(deviceUnlock)
      .set({ expiresAt: new Date(Date.now() - 1000) });
    expect((await getSettings(request('GET', '/api/settings', { cookie }), noParams)).status).toBe(
      401,
    );
  });
});

describe('multiple businesses and unique PINs', () => {
  afterEach(async () => {
    const { business } = await import('@/server/db/schema');
    const { ne } = await import('drizzle-orm');
    await db().delete(business).where(ne(business.id, testBusinessId()));
  });

  async function secondBusiness(pin: string) {
    const { business } = await import('@/server/db/schema');
    const { pinLookup } = await import('@/server/access/policy');
    const [b] = await db()
      .insert(business)
      .values({ name: 'Zweites Café', pinLookup: pinLookup(pin, process.env.PANTRY_DATA_KEY!) })
      .returning();
    return b!;
  }

  it('the PIN alone unlocks the business that holds it', async () => {
    const other = await secondBusiness('135790');
    const res = await unlockRoute(unlockReq('135790'), noParams);
    expect(res.status).toBe(204);
    const [row] = await db().select().from(deviceUnlock);
    expect(row!.businessId).toBe(other.id);
  });

  it('gives the same answer for an unknown PIN as for a wrong one', async () => {
    const res = await unlockRoute(unlockReq('999999'), noParams);
    expect(res.status).toBe(401);
    expect((await res.json()).error.code).toBe('wrong_pin');
  });

  it('refuses a new PIN that another business already holds, without saying who', async () => {
    await secondBusiness('135790');
    const cookie = await unlockedCookie();
    const res = await changePinRoute(
      request('PUT', '/api/settings/pin', {
        body: { current_pin: TEST_PIN, new_pin: '135790' },
        cookie,
        headers: { 'x-forwarded-for': '203.0.113.9' },
      }),
      noParams,
    );
    expect(res.status).toBe(409);
    const { error } = await res.json();
    expect(error.code).toBe('pin_taken');
    expect(JSON.stringify(error)).not.toContain('Zweites');
  });

  it('changing one business PIN locks only that business devices', async () => {
    const other = await secondBusiness('135790');
    const mine = await unlockedCookie();
    const theirs = await unlockedCookie(other.id);
    const { resetPin } = await import('@/server/access/service');
    expect(await resetPin(other.id, '112233')).toBe('ok');
    const ok = await getSettings(request('GET', '/api/settings', { cookie: mine }), noParams);
    expect(ok.status).toBe(200);
    const locked = await getSettings(request('GET', '/api/settings', { cookie: theirs }), noParams);
    expect(locked.status).toBe(401);
  });

  it('a device unlocked for one business cannot read another business data', async () => {
    const other = await secondBusiness('135790');
    const cookie = await unlockedCookie(other.id);
    const settings = await (
      await getSettings(request('GET', '/api/settings', { cookie }), noParams)
    ).json();
    expect(settings.business_name).toBe('Zweites Café');
  });
});

/** Every API route file under src/app/api, as a URL path with sample ids. */
function apiRoutes(): string[] {
  const root = join(import.meta.dirname, '../../src/app/api');
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry);
      if (statSync(full).isDirectory()) walk(full);
      else if (entry === 'route.ts') {
        const rel = relative(root, dir).replace(
          /\[[^\]]+\]/g,
          '00000000-0000-4000-8000-000000000000',
        );
        out.push(`/api/${rel}`);
      }
    }
  };
  walk(root);
  return out;
}

describe('PIN gate', () => {
  const pages = ['/', '/brief', '/stock', '/orders', '/suppliers', '/settings', '/stock/x/count'];

  it('redirects every page to /unlock?next=… when locked', async () => {
    for (const path of pages) {
      const res = await gate(request('GET', `${path}?a=1`));
      expect(res.status, path).toBe(307);
      const location = new URL(res.headers.get('location')!);
      expect(location.pathname, path).toBe('/unlock');
      expect(location.searchParams.get('next'), path).toBe(`${path}?a=1`);
    }
  });

  it('answers 401 locked on every API route except unlock, i18n and webhooks', async () => {
    const routes = apiRoutes();
    expect(routes.length).toBeGreaterThan(3);
    for (const path of routes) {
      const res = await gate(request('GET', path));
      if (path.startsWith('/api/admin/')) {
        // Admin APIs have their own gate (see admin-auth.test.ts).
        if (path !== '/api/admin/sign-in') expect(res.status, path).toBe(401);
        continue;
      }
      const isPublic =
        path === '/api/unlock' ||
        path.startsWith('/api/i18n/') ||
        path.startsWith('/api/webhooks/');
      if (isPublic) {
        expect(res.headers.get('x-middleware-next'), path).toBe('1');
      } else {
        expect(res.status, path).toBe(401);
        expect((await res.json()).error.code, path).toBe('locked');
      }
    }
  });

  it('lets the PIN screen and static assets through when locked', async () => {
    for (const path of [
      '/unlock',
      '/api/unlock',
      '/api/i18n/de',
      '/manifest.webmanifest',
      '/sw.js',
      '/_next/static/x.js',
    ]) {
      expect((await gate(request('GET', path))).headers.get('x-middleware-next'), path).toBe('1');
    }
  });

  it('lets an unlocked device through once setup is complete', async () => {
    await completeSetup();
    const cookie = await unlockedCookie();
    for (const path of pages.filter((p) => p !== '/setup')) {
      expect(
        (await gate(request('GET', path, { cookie }))).headers.get('x-middleware-next'),
        path,
      ).toBe('1');
    }
  });

  it('never redirects off-site after unlocking', async () => {
    const { safeNext } = await import('@/server/access/gate');
    expect(safeNext('//evil.example')).toBe('/brief');
    expect(safeNext('https://evil.example')).toBe('/brief');
    expect(safeNext('/unlock?next=/x')).toBe('/brief');
    expect(safeNext('/orders/1')).toBe('/orders/1');
    expect(safeNext(undefined)).toBe('/brief');
  });
});
