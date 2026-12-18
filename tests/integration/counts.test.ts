import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { POST as count } from '@/app/api/products/[id]/counts/route';
import { db } from '@/server/db/client';
import { stockMovement } from '@/server/db/schema';
import { createProduct } from '@/server/services/products';
import { createSupplier } from '@/server/services/suppliers';
import { request, setupTestDatabase, unlockedCookie, withParams } from './setup';

setupTestDatabase();

let supplierId = '';
let cookie = '';
beforeAll(async () => {
  supplierId = (
    await createSupplier({ name: 'Molkerei Berg', channel: 'email', email: 'm@berg.de' })
  ).id;
  cookie = await unlockedCookie();
});

async function newProduct(on_hand = '15') {
  return (
    await createProduct({
      name: `Milch ${Math.random()}`,
      unit: 'L',
      supplier_id: supplierId,
      on_hand,
      daily_use: '4',
      min_stock: '10',
      max_order: '20',
    })
  ).product;
}

const post = (id: string, body: unknown) =>
  count(request('POST', `/api/products/${id}/counts`, { cookie, body }), withParams({ id }));

describe('POST /products/:id/counts', () => {
  it('US2 AC1: on hand 15, count 9 → on hand 9, variance −6, last counted set, count movement', async () => {
    const p = await newProduct('15');
    const res = await post(p.id, { quantity: '9' });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.variance).toBe('-6');
    expect(body.product).toMatchObject({ on_hand: '9', low: true });
    expect(body.product.last_counted_at).not.toBeNull();
    const moves = await db().select().from(stockMovement).where(eq(stockMovement.productId, p.id));
    expect(moves.filter((m) => m.kind === 'count')).toEqual([
      expect.objectContaining({ quantityBefore: '15.000', quantityAfter: '9.000' }),
    ]);
  });

  it('accepts decimals and a client count time', async () => {
    const p = await newProduct('2');
    const body = await (
      await post(p.id, { quantity: '1.5', counted_at: '2026-11-08T07:30:00+01:00' })
    ).json();
    expect(body).toMatchObject({
      variance: '-0.5',
      product: { on_hand: '1.5', last_counted_at: '2026-11-08T06:30:00.000Z' },
    });
  });

  it('is idempotent on client_mutation_id (offline replay)', async () => {
    const p = await newProduct('15');
    const id = '0b5c6a1e-6f0b-4d0e-9a55-2b8f1f3a7c11';
    const first = await (await post(p.id, { quantity: '12', client_mutation_id: id })).json();
    const again = await (await post(p.id, { quantity: '12', client_mutation_id: id })).json();
    expect(again.variance).toBe(first.variance);
    const moves = await db()
      .select()
      .from(stockMovement)
      .where(eq(stockMovement.clientMutationId, id));
    expect(moves).toHaveLength(1);
  });

  it('rejects negative, comma-formatted and missing quantities', async () => {
    const p = await newProduct();
    for (const quantity of ['-1', '1,5', '', undefined]) {
      const res = await post(p.id, { quantity });
      expect(res.status, String(quantity)).toBe(422);
    }
  });

  it('404s for unknown or deleted products', async () => {
    const res = await post('00000000-0000-4000-8000-000000000000', { quantity: '1' });
    expect(res.status).toBe(404);
  });
});
