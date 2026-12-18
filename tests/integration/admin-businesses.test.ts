import { eq, ne } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { GET as listRoute, POST as createRoute } from '@/app/api/admin/businesses/route';
import { GET as getRoute, PATCH as patchRoute } from '@/app/api/admin/businesses/[id]/route';
import { PUT as pinRoute } from '@/app/api/admin/businesses/[id]/pin/route';
import { GET as getSettings } from '@/app/api/settings/route';
import { POST as unlockRoute } from '@/app/api/unlock/route';
import { pinOverview } from '@/server/admin/businesses';
import { hashPassword } from '@/server/admin/password';
import { db } from '@/server/db/client';
import {
  adminAudit,
  adminSession,
  adminUser,
  business,
  deviceUnlock,
  unlockAttempt,
} from '@/server/db/schema';
import {
  noParams,
  request,
  setCookie,
  setupTestDatabase,
  testBusinessId,
  withParams,
  TEST_PIN,
} from './setup';

setupTestDatabase();

const CSRF = { 'x-requested-with': 'pantry-admin' };
let cookie = '';

beforeEach(async () => {
  const { POST: signIn } = await import('@/app/api/admin/sign-in/route');
  await db().delete(adminAudit);
  await db().delete(adminSession);
  await db().delete(adminUser);
  await db().delete(unlockAttempt);
  await db().delete(deviceUnlock);
  await db().delete(business).where(ne(business.id, testBusinessId()));
  await db()
    .insert(adminUser)
    .values({ username: 'ada', passwordHash: await hashPassword('pw-pw-pw-pw') });
  const res = await signIn(
    request('POST', '/api/admin/sign-in', {
      body: { username: 'ada', password: 'pw-pw-pw-pw' },
      headers: CSRF,
    }),
    noParams,
  );
  cookie = `pantry_admin=${setCookie(res, 'pantry_admin')!.value}`;
});

const valid = (over: Record<string, unknown> = {}) => ({
  business_name: 'Café Neu',
  time_zone: 'Europe/Berlin',
  brief_time: '06:15',
  alert_channel: 'email',
  alert_email: 'neu@example.com',
  contact_person: 'Jana',
  delivery_address: 'Hauptstraße 1, 10115 Berlin',
  ...over,
});

const create = (body: unknown, c = cookie) =>
  createRoute(
    request('POST', '/api/admin/businesses', { body, cookie: c, headers: CSRF }),
    noParams,
  );

const unlock = (pin: string, ip = '203.0.113.50') =>
  unlockRoute(
    request('POST', '/api/unlock', { body: { pin }, headers: { 'x-forwarded-for': ip } }),
    noParams,
  );

describe('admin creates a business', () => {
  it('requires an admin session', async () => {
    const res = await createRoute(
      request('POST', '/api/admin/businesses', {
        body: valid({ generate_pin: true }),
        headers: CSRF,
      }),
      noParams,
    );
    expect(res.status).toBe(401);
    expect((await listRoute(request('GET', '/api/admin/businesses'), noParams)).status).toBe(401);
  });

  it('validates every setup field and the PIN', async () => {
    const res = await create({
      ...valid({ business_name: '', alert_email: '', contact_person: '' }),
      pin: '12',
    });
    expect(res.status).toBe(422);
    const { error } = await res.json();
    expect(error.fields).toMatchObject({
      business_name: 'required',
      alert_email: 'required',
      contact_person: 'required',
      pin: 'invalid',
    });
  });

  it('generates a PIN, shows it once, and the customer unlocks with it', async () => {
    const res = await create(valid({ generate_pin: true }));
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.pin).toMatch(/^\d{6}$/);
    expect(body.setup_completed).toBe(true);
    // Never stored in plain text.
    const [row] = await db().select().from(business).where(eq(business.id, body.id));
    expect(row!.pinLookup).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(row)).not.toContain(body.pin);
    // The detail endpoint does not return it again.
    const again = await (
      await getRoute(
        request('GET', `/api/admin/businesses/${body.id}`, { cookie }),
        withParams({ id: body.id }),
      )
    ).json();
    expect(again.pin).toBeUndefined();
    // The PIN alone opens that business.
    expect((await unlock(body.pin)).status).toBe(204);
    const [d] = await db().select().from(deviceUnlock);
    expect(d!.businessId).toBe(body.id);
  });

  it('refuses a PIN another business holds, without naming it', async () => {
    const res = await create(valid({ pin: TEST_PIN }));
    expect(res.status).toBe(409);
    expect((await res.json()).error.code).toBe('pin_taken');
  });

  it('writes create, update and PIN reset to the audit log', async () => {
    const made = await (await create(valid({ pin: '482916' }))).json();
    await patchRoute(
      request('PATCH', `/api/admin/businesses/${made.id}`, {
        body: { contact_person: 'Lea' },
        cookie,
        headers: CSRF,
      }),
      withParams({ id: made.id }),
    );
    await pinRoute(
      request('PUT', `/api/admin/businesses/${made.id}/pin`, {
        body: { generate: true },
        cookie,
        headers: CSRF,
      }),
      withParams({ id: made.id }),
    );
    const actions = (await db().select().from(adminAudit)).map((a) => a.action);
    expect(actions).toEqual(
      expect.arrayContaining(['business.create', 'business.update', 'business.pin_reset']),
    );
    const entry = (await db().select().from(adminAudit)).find(
      (a) => a.action === 'business.create',
    )!;
    expect(entry).toMatchObject({
      adminName: 'ada',
      businessId: made.id,
      businessName: 'Café Neu',
    });
  });
});

describe('admin edits and resets a PIN', () => {
  it('edits details with the same validation', async () => {
    const made = await (await create(valid({ pin: '482916' }))).json();
    const bad = await patchRoute(
      request('PATCH', `/api/admin/businesses/${made.id}`, {
        body: { alert_email: 'not-an-email' },
        cookie,
        headers: CSRF,
      }),
      withParams({ id: made.id }),
    );
    expect(bad.status).toBe(422);
    const ok = await patchRoute(
      request('PATCH', `/api/admin/businesses/${made.id}`, {
        body: { business_name: 'Café Neu', delivery_address: 'Neue Straße 2' },
        cookie,
        headers: CSRF,
      }),
      withParams({ id: made.id }),
    );
    expect((await ok.json()).delivery_address).toBe('Neue Straße 2');
  });

  it('the admin can read the current PIN back, also after a reset', async () => {
    const made = await (await create(valid({ generate_pin: true }))).json();
    const current = async () =>
      (await pinOverview()).find((r) => r.id === made.id)?.current_pin ?? null;
    expect(await current()).toBe(made.pin);
    // Stored encrypted, not as the digits.
    const [row] = await db().select().from(business).where(eq(business.id, made.id));
    expect(row!.pinEnc!.toString('utf8')).not.toContain(made.pin);
    await pinRoute(
      request('PUT', `/api/admin/businesses/${made.id}/pin`, {
        body: { pin: '777123' },
        cookie,
        headers: CSRF,
      }),
      withParams({ id: made.id }),
    );
    expect(await current()).toBe('777123');
    // A PIN set before PINs were kept cannot be shown.
    await db().update(business).set({ pinEnc: null }).where(eq(business.id, made.id));
    expect(await current()).toBeNull();
  });

  it('a reset locks that business devices only and the old PIN stops working', async () => {
    const made = await (await create(valid({ pin: '482916' }))).json();
    expect((await unlock('482916')).status).toBe(204);
    const [mine] = await db().select().from(deviceUnlock);
    expect(mine!.businessId).toBe(made.id);
    // Another business has its own device.
    expect((await unlock(TEST_PIN, '203.0.113.51')).status).toBe(204);

    const res = await pinRoute(
      request('PUT', `/api/admin/businesses/${made.id}/pin`, {
        body: { pin: '777123' },
        cookie,
        headers: CSRF,
      }),
      withParams({ id: made.id }),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({});
    const rows = await db().select().from(deviceUnlock);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.businessId).not.toBe(made.id);
    expect((await unlock('482916', '203.0.113.52')).status).toBe(401);
    expect((await unlock('777123', '203.0.113.53')).status).toBe(204);
  });

  it('keeps the business isolated from the customer settings of another', async () => {
    const made = await (await create(valid({ pin: '482916' }))).json();
    const res = await unlock('482916');
    const token = setCookie(res, 'pantry_device')!.value;
    const settings = await (
      await getSettings(
        request('GET', '/api/settings', { cookie: `pantry_device=${token}` }),
        noParams,
      )
    ).json();
    expect(settings.business_name).toBe('Café Neu');
    expect(made.id).toBeTruthy();
  });
});

describe('deactivate, reactivate and delete', () => {
  const call = (route: typeof pinRoute, method: string, path: string, id: string, body?: unknown) =>
    route(request(method, path, { body, cookie, headers: CSRF }), withParams({ id }));

  it('deactivating locks devices at once, keeps data and the PIN, and reactivating restores it', async () => {
    const made = await (await create(valid({ pin: '482916' }))).json();
    const token = setCookie(await unlock('482916'), 'pantry_device')!.value;
    const customer = `pantry_device=${token}`;
    const ok = () => getSettings(request('GET', '/api/settings', { cookie: customer }), noParams);
    expect((await ok()).status).toBe(200);

    const { POST: deactivate } = await import('@/app/api/admin/businesses/[id]/deactivate/route');
    expect((await call(deactivate as never, 'POST', `/x/${made.id}`, made.id)).status).toBe(200);
    expect((await ok()).status).toBe(401);
    // The right PIN says why instead of unlocking.
    const res = await unlock('482916', '203.0.113.60');
    expect(res.status).toBe(403);
    expect((await res.json()).error.code).toBe('account_deactivated');
    // The PIN stays reserved: nobody else can take it.
    expect((await create(valid({ business_name: 'Café Neu', pin: '482916' }))).status).toBe(409);
    expect(await db().select().from(business).where(eq(business.id, made.id))).toHaveLength(1);

    const { POST: reactivate } = await import('@/app/api/admin/businesses/[id]/reactivate/route');
    expect((await call(reactivate as never, 'POST', `/x/${made.id}`, made.id)).status).toBe(200);
    expect((await unlock('482916', '203.0.113.61')).status).toBe(204);
  });

  it('deactivated businesses get no scheduled jobs', async () => {
    const made = await (await create(valid({ pin: '482916' }))).json();
    const { activeBusinessIds } = await import('@/server/business');
    expect(await activeBusinessIds()).toContain(made.id);
    const { POST: deactivate } = await import('@/app/api/admin/businesses/[id]/deactivate/route');
    await call(deactivate as never, 'POST', `/x/${made.id}`, made.id);
    expect(await activeBusinessIds()).not.toContain(made.id);
  });

  it('delete needs the typed name, removes all data and frees the PIN', async () => {
    const made = await (await create(valid({ pin: '482916' }))).json();
    const { withBusiness } = await import('@/server/tenant');
    const { createSupplier } = await import('@/server/services/suppliers');
    const { createProduct } = await import('@/server/services/products');
    const { supplier, product, pushSubscription } = await import('@/server/db/schema');
    await withBusiness(made.id, async () => {
      const s = await createSupplier({ name: 'Bäcker', channel: 'email', email: 'b@example.com' });
      await createProduct({
        name: 'Mehl',
        unit: 'kg',
        supplier_id: s.id,
        on_hand: '5',
        daily_use: '1',
        min_stock: '2',
        max_order: '10',
      });
    });
    await db()
      .insert(pushSubscription)
      .values({ businessId: made.id, endpoint: 'https://x.example/1', p256dh: 'a', auth: 'b' });
    await unlock('482916');

    const { DELETE } = await import('@/app/api/admin/businesses/[id]/route');
    const wrong = await call(DELETE as never, 'DELETE', `/x/${made.id}`, made.id, {
      confirm_name: 'nope',
    });
    expect(wrong.status).toBe(422);
    expect(await db().select().from(business).where(eq(business.id, made.id))).toHaveLength(1);

    const res = await call(DELETE as never, 'DELETE', `/x/${made.id}`, made.id, {
      confirm_name: 'Café Neu',
    });
    expect(res.status).toBe(204);
    expect(await db().select().from(business).where(eq(business.id, made.id))).toHaveLength(0);
    for (const t of [supplier, product, pushSubscription, deviceUnlock]) {
      const rows = await db().select().from(t);
      expect(rows.filter((r) => (r as { businessId: string }).businessId === made.id)).toHaveLength(
        0,
      );
    }
    expect((await create(valid({ pin: '482916' }))).status).toBe(201);
    const actions = (await db().select().from(adminAudit)).map((a) => a.action);
    expect(actions).toContain('business.delete');
  });
});
