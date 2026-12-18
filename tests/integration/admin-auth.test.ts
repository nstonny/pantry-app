import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { GET as getMe } from '@/app/api/admin/me/route';
import { POST as signInRoute } from '@/app/api/admin/sign-in/route';
import { POST as signOutRoute } from '@/app/api/admin/sign-out/route';
import { GET as getSettings } from '@/app/api/settings/route';
import { POST as unlockRoute } from '@/app/api/unlock/route';
import { gate } from '@/server/access/gate';
import { hashPassword } from '@/server/admin/password';
import { safeReturnTo } from '@/server/admin/auth';
import { db } from '@/server/db/client';
import { adminAudit, adminSession, adminUser, unlockAttempt } from '@/server/db/schema';
import { noParams, request, setCookie, setupTestDatabase, unlockedCookie, TEST_PIN } from './setup';

setupTestDatabase();

const CSRF = { 'x-requested-with': 'pantry-admin' };
const PASSWORD = 'correct horse battery staple';

beforeEach(async () => {
  await db().delete(adminAudit);
  await db().delete(adminSession);
  await db().delete(adminUser);
  await db().delete(unlockAttempt);
  await db()
    .insert(adminUser)
    .values({ username: 'ada', passwordHash: await hashPassword(PASSWORD) });
});

const signIn = (username: string, password: string, ip = '203.0.113.5') =>
  signInRoute(
    request('POST', '/api/admin/sign-in', {
      body: { username, password },
      headers: { ...CSRF, 'x-forwarded-for': ip },
    }),
    noParams,
  );

async function adminCookie(): Promise<string> {
  const res = await signIn('ada', PASSWORD);
  return `pantry_admin=${setCookie(res, 'pantry_admin')!.value}`;
}

describe('admin sign-in', () => {
  it('sets an opaque HttpOnly SameSite=Lax cookie and stores only its SHA-256', async () => {
    const res = await signIn('ada', PASSWORD);
    expect(res.status).toBe(200);
    const cookie = setCookie(res, 'pantry_admin')!;
    expect(cookie.attributes).toMatch(/HttpOnly/i);
    expect(cookie.attributes).toMatch(/SameSite=lax/i);
    expect(cookie.attributes).toMatch(/Secure/i);
    expect(cookie.attributes).toMatch(/Max-Age=43200/);
    const [row] = await db().select().from(adminSession);
    expect(row!.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(row!.tokenHash).not.toBe(cookie.value);
    const ms = row!.expiresAt.getTime() - Date.now();
    expect(ms).toBeGreaterThan(11.9 * 3600_000);
    expect(ms).toBeLessThanOrEqual(12 * 3600_000);
  });

  it('answers the same for an unknown user and a wrong password', async () => {
    const a = await signIn('nobody', 'x');
    const b = await signIn('ada', 'wrong');
    expect(a.status).toBe(401);
    expect(b.status).toBe(401);
    expect((await a.json()).error.code).toBe('wrong_credentials');
    expect((await b.json()).error.code).toBe('wrong_credentials');
  });

  it('locks after 5 wrong attempts, even for the right password', async () => {
    for (let i = 0; i < 5; i++) await signIn('ada', 'wrong', '198.51.100.9');
    const locked = await signIn('ada', PASSWORD, '198.51.100.9');
    expect(locked.status).toBe(429);
    expect(Number(locked.headers.get('retry-after') ?? 1)).toBeGreaterThan(0);
  });

  it('rejects a sign-in without the CSRF header', async () => {
    const res = await signInRoute(
      request('POST', '/api/admin/sign-in', { body: { username: 'ada', password: PASSWORD } }),
      noParams,
    );
    expect(res.status).toBe(403);
  });

  it('stores a modern password hash, never the password', async () => {
    const [row] = await db().select().from(adminUser);
    expect(row!.passwordHash.startsWith('argon2id$')).toBe(true);
    expect(row!.passwordHash).not.toContain(PASSWORD);
  });

  it('writes the sign-in to the audit log', async () => {
    await signIn('ada', PASSWORD);
    const rows = await db().select().from(adminAudit).where(eq(adminAudit.action, 'auth.sign_in'));
    expect(rows).toHaveLength(1);
    expect(rows[0]!.adminName).toBe('ada');
  });
});

describe('admin session', () => {
  it('answers /me for a signed-in admin and 401 without a session', async () => {
    const cookie = await adminCookie();
    expect((await getMe(request('GET', '/api/admin/me', { cookie }), noParams)).status).toBe(200);
    expect((await getMe(request('GET', '/api/admin/me'), noParams)).status).toBe(401);
  });

  it('is checked on every request: an expired session is refused', async () => {
    const cookie = await adminCookie();
    await db()
      .update(adminSession)
      .set({ expiresAt: new Date(Date.now() - 1000) });
    expect((await getMe(request('GET', '/api/admin/me', { cookie }), noParams)).status).toBe(401);
  });

  it('sign-out deletes the session on the server', async () => {
    const cookie = await adminCookie();
    const res = await signOutRoute(
      request('POST', '/api/admin/sign-out', { cookie, headers: CSRF }),
      noParams,
    );
    expect(res.status).toBe(204);
    expect(await db().select().from(adminSession)).toHaveLength(0);
    // The old cookie no longer works.
    expect((await getMe(request('GET', '/api/admin/me', { cookie }), noParams)).status).toBe(401);
  });

  it('sign-out needs the CSRF header', async () => {
    const cookie = await adminCookie();
    const res = await signOutRoute(request('POST', '/api/admin/sign-out', { cookie }), noParams);
    expect(res.status).toBe(403);
    expect(await db().select().from(adminSession)).toHaveLength(1);
  });
});

describe('admin and customer access are separate', () => {
  it('a customer PIN session does not reach admin pages or APIs', async () => {
    const cookie = await unlockedCookie();
    const page = await gate(request('GET', '/admin', { cookie }));
    expect(page.status).toBe(307);
    expect(new URL(page.headers.get('location')!).pathname).toBe('/admin/sign-in');
    expect((await gate(request('GET', '/api/admin/me', { cookie }))).status).toBe(401);
    expect((await getMe(request('GET', '/api/admin/me', { cookie }), noParams)).status).toBe(401);
  });

  it('an admin session does not unlock the customer app', async () => {
    const cookie = await adminCookie();
    expect((await gate(request('GET', '/brief', { cookie }))).status).toBe(307);
    expect((await getSettings(request('GET', '/api/settings', { cookie }), noParams)).status).toBe(
      401,
    );
  });

  it('admin credentials are not accepted as a customer PIN', async () => {
    const res = await unlockRoute(
      request('POST', '/api/unlock', { body: { pin: PASSWORD.slice(0, 6) } }),
      noParams,
    );
    expect(res.status).toBe(401);
    // And the real customer PIN still works.
    const ok = await unlockRoute(
      request('POST', '/api/unlock', {
        body: { pin: TEST_PIN },
        headers: { 'x-forwarded-for': '203.0.113.77' },
      }),
      noParams,
    );
    expect(ok.status).toBe(204);
  });

  it('sends signed-out admin pages to sign-in with a safe return_to', async () => {
    const res = await gate(request('GET', '/admin/businesses?x=1'));
    expect(res.status).toBe(307);
    const loc = new URL(res.headers.get('location')!);
    expect(loc.pathname).toBe('/admin/sign-in');
    expect(loc.searchParams.get('return_to')).toBe('/admin/businesses?x=1');
    expect((await gate(request('GET', '/admin/sign-in'))).headers.get('x-middleware-next')).toBe(
      '1',
    );
  });
});

describe('safeReturnTo', () => {
  it('only accepts same-origin admin paths', () => {
    expect(safeReturnTo('/admin/businesses')).toBe('/admin/businesses');
    for (const bad of [
      '//evil.example',
      'https://evil.example',
      '/\\evil',
      '/brief',
      'admin',
      '',
      null,
      undefined,
      '/admin\r\nSet-Cookie: x=1',
    ]) {
      expect(safeReturnTo(bad as string | null | undefined), String(bad)).toBe('/admin');
    }
  });
});
