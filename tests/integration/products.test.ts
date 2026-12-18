import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { DELETE, GET as getOne, PATCH } from '@/app/api/products/[id]/route';
import { GET as list, POST } from '@/app/api/products/route';
import { db } from '@/server/db/client';
import { order, orderLine, product, stockMovement } from '@/server/db/schema';
import { createSupplier } from '@/server/services/suppliers';
import {
  noParams,
  request,
  setupTestDatabase,
  testBusinessId,
  unlockedCookie,
  withParams,
} from './setup';

setupTestDatabase();

let supplierId = '';
let otherSupplierId = '';
let cookie = '';

beforeAll(async () => {
  supplierId = (
    await createSupplier({ name: 'Molkerei Berg', channel: 'email', email: 'm@berg.de' })
  ).id;
  otherSupplierId = (
    await createSupplier({ name: 'Bäckerei Hof', channel: 'email', email: 'b@hof.de' })
  ).id;
  cookie = await unlockedCookie();
});

const valid = () => ({
  name: 'Hafermilch',
  unit: 'L',
  supplier_id: supplierId,
  on_hand: '15',
  daily_use: '4',
  min_stock: '10',
  max_order: '20',
});

async function create(body: Record<string, unknown>) {
  return POST(request('POST', '/api/products', { cookie, body }), noParams);
}

describe('POST /products', () => {
  it('creates a product with derived figures and step 1 by default', async () => {
    const res = await create(valid());
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body).toMatchObject({
      name: 'Hafermilch',
      unit: 'L',
      on_hand: '15',
      step: '1',
      low: false,
      days_left: '3.8',
      on_order: false,
      warnings: [],
    });
  });

  it('records the opening stock as an audited movement', async () => {
    const body = await (await create({ ...valid(), name: 'Butter', on_hand: '6' })).json();
    const moves = await db()
      .select()
      .from(stockMovement)
      .where(eq(stockMovement.productId, body.id));
    expect(moves).toHaveLength(1);
    expect(moves[0]).toMatchObject({
      kind: 'edit',
      quantityBefore: '0.000',
      quantityAfter: '6.000',
    });
  });

  it('validates every field', async () => {
    const res = await create({
      name: ' ',
      unit: '',
      supplier_id: 'nope',
      on_hand: '-1',
      daily_use: '0',
      min_stock: 'x',
      max_order: '0',
      step: '0',
    });
    expect(res.status).toBe(422);
    expect((await res.json()).error.fields).toEqual({
      name: 'required',
      unit: 'required',
      supplier_id: 'invalid',
      on_hand: 'invalid',
      daily_use: 'invalid',
      min_stock: 'invalid',
      max_order: 'invalid',
      step: 'invalid',
    });
  });

  it('requires daily use, minimum and max order', async () => {
    const res = await create({ name: 'Zucker', unit: 'kg', supplier_id: supplierId });
    expect((await res.json()).error.fields).toEqual({
      daily_use: 'required',
      min_stock: 'required',
      max_order: 'required',
    });
  });

  it('accepts minimum 0 and decimal values', async () => {
    const res = await create({
      ...valid(),
      name: 'Vanille',
      min_stock: '0',
      daily_use: '0.25',
      step: '0.5',
      on_hand: '1.5',
    });
    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({
      min_stock: '0',
      daily_use: '0.25',
      step: '0.5',
      on_hand: '1.5',
      days_left: '6',
    });
  });

  it('warns about a duplicate name under the same supplier, without refusing', async () => {
    await create({ ...valid(), name: 'Sahne' });
    const res = await create({ ...valid(), name: 'sahne' });
    expect(res.status).toBe(201);
    expect((await res.json()).warnings).toEqual(['duplicate_name']);
    const other = await create({ ...valid(), name: 'Sahne', supplier_id: otherSupplierId });
    expect((await other.json()).warnings).toEqual([]);
  });
});

describe('GET /products', () => {
  it('lists lowest ratio first with At minimum / Above filters', async () => {
    await db().delete(stockMovement);
    await db().delete(orderLine);
    await db().delete(order);
    await db().delete(product);
    for (const [name, on_hand] of [
      ['A', '30'],
      ['B', '9'],
      ['C', '10'],
      ['D', '2'],
    ] as const) {
      await create({ ...valid(), name, on_hand });
    }
    const all = await (await list(request('GET', '/api/products', { cookie }), noParams)).json();
    expect(all.map((p: { name: string }) => p.name)).toEqual(['D', 'B', 'C', 'A']);
    expect(all[0].supplier_name).toBe('Molkerei Berg');
    const low = await (
      await list(request('GET', '/api/products?filter=at_minimum', { cookie }), noParams)
    ).json();
    expect(low.map((p: { name: string }) => p.name)).toEqual(['D', 'B', 'C']);
    const above = await (
      await list(request('GET', '/api/products?filter=above', { cookie }), noParams)
    ).json();
    expect(above.map((p: { name: string }) => p.name)).toEqual(['A']);
  });
});

describe('PATCH and DELETE /products/:id', () => {
  it('edits the three numbers and audits an on-hand edit', async () => {
    const p = await (await create({ ...valid(), name: 'Kakao' })).json();
    const res = await PATCH(
      request('PATCH', `/api/products/${p.id}`, {
        cookie,
        body: { min_stock: '16', on_hand: '12' },
      }),
      withParams({ id: p.id }),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ min_stock: '16', on_hand: '12', low: true });
    const moves = await db().select().from(stockMovement).where(eq(stockMovement.productId, p.id));
    expect(moves.map((m) => m.quantityAfter)).toEqual(['15.000', '12.000']);
  });

  it('rejects invalid edits', async () => {
    const p = await (await create({ ...valid(), name: 'Tee' })).json();
    const res = await PATCH(
      request('PATCH', `/api/products/${p.id}`, { cookie, body: { max_order: '0' } }),
      withParams({ id: p.id }),
    );
    expect((await res.json()).error.fields).toEqual({ max_order: 'invalid' });
  });

  it('soft deletes: gone from lists, removed from drafts, kept on sent orders', async () => {
    // Created low, so it lands on the supplier's draft automatically.
    const p = await (await create({ ...valid(), name: 'Honig', on_hand: '2' })).json();
    const [draft] = await db().select().from(order).where(eq(order.supplierId, supplierId));
    expect(draft!.status).toBe('draft');
    const [sent] = await db()
      .insert(order)
      .values({ businessId: testBusinessId(), supplierId: otherSupplierId, status: 'sent' })
      .returning();
    await db()
      .insert(orderLine)
      .values({ orderId: sent!.id, productId: p.id, source: 'auto', quantity: '20' });
    const res = await DELETE(
      request('DELETE', `/api/products/${p.id}`, { cookie }),
      withParams({ id: p.id }),
    );
    expect(res.status).toBe(204);
    const [row] = await db().select().from(product).where(eq(product.id, p.id));
    expect(row!.deletedAt).not.toBeNull();
    const lines = await db().select().from(orderLine).where(eq(orderLine.productId, p.id));
    expect(lines.map((l) => l.orderId)).toEqual([sent!.id]);
    expect(
      (await getOne(request('GET', `/api/products/${p.id}`, { cookie }), withParams({ id: p.id })))
        .status,
    ).toBe(404);
  });
});
