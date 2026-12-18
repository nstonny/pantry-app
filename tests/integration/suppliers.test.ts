import { describe, expect, it } from 'vitest';
import { POST as archive } from '@/app/api/suppliers/[id]/archive/route';
import { GET as getOne, PATCH } from '@/app/api/suppliers/[id]/route';
import { GET as list, POST } from '@/app/api/suppliers/route';
import { getBusiness, updateBusiness } from '@/server/business';
import { db } from '@/server/db/client';
import { product, supplier } from '@/server/db/schema';
import {
  noParams,
  request,
  setupTestDatabase,
  testBusinessId,
  unlockedCookie,
  withParams,
} from './setup';

setupTestDatabase();

async function create(body: Record<string, unknown>) {
  const cookie = await unlockedCookie();
  return POST(request('POST', '/api/suppliers', { cookie, body }), noParams);
}

describe('POST /suppliers', () => {
  it('creates an email supplier with German as the default order language', async () => {
    const res = await create({
      name: 'Bäckerei Hof',
      channel: 'email',
      email: 'bestellung@hof.de',
      lead_days: 1,
      cutoff: '15 Uhr',
      usual_delivery: 'Nächster Tag, 7 Uhr',
    });
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body).toMatchObject({
      name: 'Bäckerei Hof',
      channel: 'email',
      language: 'de',
      email: 'bestellung@hof.de',
      whatsapp: null,
      lead_days: 1,
    });
  });

  it('stores contacts encrypted at rest', async () => {
    await create({ name: 'Rösterei', channel: 'email', email: 'kaffee@roesterei.de' });
    const rows = await db().select().from(supplier);
    for (const row of rows) {
      if (row.emailEnc)
        expect(row.emailEnc.includes(Buffer.from('kaffee@roesterei.de'))).toBe(false);
    }
  });

  it('requires the contact for the chosen channel', async () => {
    let res = await create({ name: 'Hof', channel: 'email' });
    expect(res.status).toBe(422);
    expect((await res.json()).error.fields).toEqual({ email: 'required' });

    await updateBusiness({ whatsappEnc: null });
    res = await create({
      name: 'Gemüse Kurt',
      channel: 'whatsapp',
      business_whatsapp: '+4915111111111',
    });
    expect((await res.json()).error.fields).toMatchObject({ whatsapp: 'required' });
  });

  it('requires a name and a channel', async () => {
    const res = await create({ email: 'a@b.de' });
    expect((await res.json()).error.fields).toEqual({ name: 'required', channel: 'required' });
  });

  it('requires E.164 WhatsApp numbers and valid emails', async () => {
    let res = await create({
      name: 'Kurt',
      channel: 'whatsapp',
      whatsapp: '0151 123456',
      business_whatsapp: '+4915111111111',
    });
    expect((await res.json()).error.fields).toMatchObject({ whatsapp: 'invalid' });
    res = await create({ name: 'Hof', channel: 'email', email: 'not-an-email' });
    expect((await res.json()).error.fields).toEqual({ email: 'invalid' });
  });

  it('asks for the business WhatsApp number before the first WhatsApp supplier, then stores it', async () => {
    await updateBusiness({ whatsappEnc: null });
    let res = await create({ name: 'Kurt', channel: 'whatsapp', whatsapp: '+4915112345678' });
    expect(res.status).toBe(422);
    expect((await res.json()).error.fields).toEqual({ business_whatsapp: 'required' });

    res = await create({
      name: 'Kurt',
      channel: 'whatsapp',
      whatsapp: '+4915112345678',
      business_whatsapp: '+493012345678',
    });
    expect(res.status).toBe(201);
    expect((await getBusiness()).whatsappEnc).not.toBeNull();

    // Once set, it is not asked again.
    res = await create({ name: 'Fisch Ole', channel: 'whatsapp', whatsapp: '+4915199999999' });
    expect(res.status).toBe(201);
  });

  it('accepts English as the order language', async () => {
    const res = await create({
      name: 'London Tea',
      channel: 'email',
      email: 'orders@tea.co.uk',
      language: 'en',
    });
    expect((await res.json()).language).toBe('en');
    const bad = await create({ name: 'X', channel: 'email', email: 'x@y.de', language: 'fr' });
    expect((await bad.json()).error.fields).toEqual({ language: 'invalid' });
  });
});

describe('PATCH /suppliers/:id', () => {
  it('edits fields and re-validates the merged supplier', async () => {
    const created = await (
      await create({ name: 'Molkerei', channel: 'email', email: 'm@molkerei.de' })
    ).json();
    const cookie = await unlockedCookie();
    let res = await PATCH(
      request('PATCH', `/api/suppliers/${created.id}`, {
        cookie,
        body: { name: 'Molkerei Berg', language: 'en' },
      }),
      withParams({ id: created.id }),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      name: 'Molkerei Berg',
      language: 'en',
      email: 'm@molkerei.de',
    });

    res = await PATCH(
      request('PATCH', `/api/suppliers/${created.id}`, { cookie, body: { channel: 'whatsapp' } }),
      withParams({ id: created.id }),
    );
    expect(res.status).toBe(422);
    expect((await res.json()).error.fields).toMatchObject({ whatsapp: 'required' });
  });

  it('404s for unknown ids', async () => {
    const cookie = await unlockedCookie();
    const res = await getOne(
      request('GET', '/api/suppliers/x', { cookie }),
      withParams({ id: 'x' }),
    );
    expect(res.status).toBe(404);
  });
});

describe('GET /suppliers and archive', () => {
  it('lists active suppliers with product counts; archive refuses while products are linked', async () => {
    const s = await (
      await create({ name: 'Aaa Archiv', channel: 'email', email: 'a@a.de' })
    ).json();
    await db().insert(product).values({
      businessId: testBusinessId(),
      name: 'Mehl',
      unit: 'kg',
      supplierId: s.id,
      dailyUse: '1',
      minStock: '5',
      maxOrder: '10',
    });
    const cookie = await unlockedCookie();
    const all = await (await list(request('GET', '/api/suppliers', { cookie }), noParams)).json();
    expect(all.find((x: { id: string }) => x.id === s.id)).toMatchObject({
      product_count: 1,
      order_ready: false,
    });

    const refused = await archive(
      request('POST', `/api/suppliers/${s.id}/archive`, { cookie }),
      withParams({ id: s.id }),
    );
    expect(refused.status).toBe(409);
    expect((await refused.json()).error.code).toBe('supplier_has_products');

    await db().update(product).set({ deletedAt: new Date() });
    const ok = await archive(
      request('POST', `/api/suppliers/${s.id}/archive`, { cookie }),
      withParams({ id: s.id }),
    );
    expect(ok.status).toBe(200);
    const after = await (await list(request('GET', '/api/suppliers', { cookie }), noParams)).json();
    expect(after.some((x: { id: string }) => x.id === s.id)).toBe(false);
  });
});
