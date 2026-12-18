import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { PATCH as editLineRoute } from '@/app/api/orders/[id]/lines/[lineId]/route';
import { POST as addLineRoute } from '@/app/api/orders/[id]/lines/route';
import { GET as getOrderRoute } from '@/app/api/orders/[id]/route';
import { GET as listOrdersRoute } from '@/app/api/orders/route';
import { PATCH as patchProduct } from '@/app/api/products/[id]/route';
import { POST as countRoute } from '@/app/api/products/[id]/counts/route';
import { db } from '@/server/db/client';
import { order, orderLine, product, stockMovement, supplier } from '@/server/db/schema';
import { createProduct } from '@/server/services/products';
import { createSupplier } from '@/server/services/suppliers';
import { noParams, request, setupTestDatabase, unlockedCookie, withParams } from './setup';

setupTestDatabase();

let cookie = '';
let berg = '';
let hof = '';

beforeEach(async () => {
  await db().delete(stockMovement);
  await db().delete(orderLine);
  await db().delete(order);
  await db().delete(product);
  await db().delete(supplier);
  berg = (await createSupplier({ name: 'Molkerei Berg', channel: 'email', email: 'm@berg.de' })).id;
  hof = (await createSupplier({ name: 'Bäckerei Hof', channel: 'email', email: 'b@hof.de' })).id;
  cookie = await unlockedCookie();
});

const make = async (over: Record<string, string> = {}) =>
  (
    await createProduct({
      name: 'Hafermilch',
      unit: 'L',
      supplier_id: berg,
      on_hand: '15',
      daily_use: '4',
      min_stock: '10',
      max_order: '20',
      ...over,
    })
  ).product;
const countTo = (id: string, quantity: string) =>
  countRoute(
    request('POST', `/api/products/${id}/counts`, { cookie, body: { quantity } }),
    withParams({ id }),
  );
const orders = async (q = '') =>
  (await listOrdersRoute(request('GET', `/api/orders${q}`, { cookie }), noParams)).json();
const draftFor = async (supplierId: string) =>
  (await orders('?status=draft')).find(
    (o: { supplier_id: string }) => o.supplier_id === supplierId,
  );

describe('auto drafts', () => {
  it('AC1: count 9 with min 10 / max 20 → one auto line of 20 on the supplier draft', async () => {
    const p = await make();
    await countTo(p.id, '9');
    const draft = await draftFor(berg);
    expect(draft.lines).toEqual([
      expect.objectContaining({ product_id: p.id, source: 'auto', quantity: '20', removed: false }),
    ]);
    expect(draft.line_count).toBe(1);
  });

  it('a product created low joins the draft straight away', async () => {
    const p = await make({ on_hand: '3' });
    expect((await draftFor(berg)).lines[0].product_id).toBe(p.id);
  });

  it('keeps one draft per supplier and one line per product', async () => {
    const a = await make({ name: 'A', on_hand: '1' });
    const b = await make({ name: 'B', on_hand: '1' });
    await countTo(a.id, '0');
    const drafts = (await orders('?status=draft')).filter(
      (o: { supplier_id: string }) => o.supplier_id === berg,
    );
    expect(drafts).toHaveLength(1);
    expect(drafts[0].lines.map((l: { product_id: string }) => l.product_id).sort()).toEqual(
      [a.id, b.id].sort(),
    );
  });

  it('hides drafts with nothing on them', async () => {
    await make();
    expect(await orders()).toEqual([]);
  });

  it('AC2: a removed line does not come back on the same draft', async () => {
    const p = await make();
    await countTo(p.id, '9');
    const draft = await draftFor(berg);
    const lineId = draft.lines[0].id;
    const removed = await editLineRoute(
      request('PATCH', `/api/orders/${draft.id}/lines/${lineId}`, {
        cookie,
        body: { removed: true },
      }),
      withParams({ id: draft.id, lineId }),
    );
    expect(removed.status).toBe(200);
    await countTo(p.id, '8');
    const [l] = await db().select().from(orderLine).where(eq(orderLine.id, lineId));
    expect(l!.removed).toBe(true);
    expect(await db().select().from(orderLine)).toHaveLength(1);
  });

  it('does not draft a product that is on a sent order not yet received (no double ordering)', async () => {
    const p = await make();
    await countTo(p.id, '9');
    await db().update(order).set({ status: 'sent' });
    await countTo(p.id, '2');
    expect(await draftFor(berg)).toBeUndefined();
  });

  it('a product moved to another supplier leaves the old draft and, if low, joins the new one', async () => {
    const p = await make({ on_hand: '5' });
    const res = await patchProduct(
      request('PATCH', `/api/products/${p.id}`, { cookie, body: { supplier_id: hof } }),
      withParams({ id: p.id }),
    );
    expect(res.status).toBe(200);
    expect(await draftFor(berg)).toBeUndefined();
    expect((await draftFor(hof)).lines[0]).toMatchObject({ product_id: p.id, quantity: '20' });
  });

  it('an untouched auto line follows a new max order; an edited one stays', async () => {
    const p = await make({ on_hand: '5' });
    await patchProduct(
      request('PATCH', `/api/products/${p.id}`, { cookie, body: { max_order: '24' } }),
      withParams({ id: p.id }),
    );
    const draft = await draftFor(berg);
    expect(draft.lines[0].quantity).toBe('24');
    const lineId = draft.lines[0].id;
    await editLineRoute(
      request('PATCH', `/api/orders/${draft.id}/lines/${lineId}`, {
        cookie,
        body: { quantity: '12' },
      }),
      withParams({ id: draft.id, lineId }),
    );
    await patchProduct(
      request('PATCH', `/api/products/${p.id}`, { cookie, body: { max_order: '30' } }),
      withParams({ id: p.id }),
    );
    expect((await draftFor(berg)).lines[0].quantity).toBe('12');
  });

  it('raising the minimum above on hand drafts the product', async () => {
    const p = await make({ on_hand: '12' });
    await patchProduct(
      request('PATCH', `/api/products/${p.id}`, { cookie, body: { min_stock: '12' } }),
      withParams({ id: p.id }),
    );
    expect((await draftFor(berg)).lines[0].product_id).toBe(p.id);
  });
});

describe('POST /orders/:id/lines (manual add)', () => {
  it('AC3: adds another product of that supplier at its max order', async () => {
    const low = await make({ on_hand: '1' });
    const other = await make({ name: 'Butter', max_order: '6', on_hand: '30' });
    const draft = await draftFor(berg);
    const res = await addLineRoute(
      request('POST', `/api/orders/${draft.id}/lines`, { cookie, body: { product_id: other.id } }),
      withParams({ id: draft.id }),
    );
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(
      body.lines.map((l: { product_id: string; source: string; quantity: string }) => [
        l.product_id,
        l.source,
        l.quantity,
      ]),
    ).toEqual([
      [low.id, 'auto', '20'],
      [other.id, 'manual', '6'],
    ]);
  });

  it('refuses products of another supplier and products already on the draft', async () => {
    await make({ on_hand: '1' });
    const bread = (
      await createProduct({
        name: 'Brot',
        unit: 'Stück',
        supplier_id: hof,
        on_hand: '30',
        daily_use: '10',
        min_stock: '5',
        max_order: '40',
      })
    ).product;
    const draft = await draftFor(berg);
    const wrong = await addLineRoute(
      request('POST', `/api/orders/${draft.id}/lines`, { cookie, body: { product_id: bread.id } }),
      withParams({ id: draft.id }),
    );
    expect(wrong.status).toBe(422);
    expect((await wrong.json()).error.fields).toEqual({ product_id: 'invalid' });
    const dup = await addLineRoute(
      request('POST', `/api/orders/${draft.id}/lines`, {
        cookie,
        body: { product_id: draft.lines[0].product_id },
      }),
      withParams({ id: draft.id }),
    );
    expect(dup.status).toBe(409);
  });
});

describe('PATCH /orders/:id/lines/:lineId', () => {
  it('changes quantity, never below 0, and 409s once sent', async () => {
    await make({ on_hand: '1' });
    const draft = await draftFor(berg);
    const lineId = draft.lines[0].id;
    const edit = (body: unknown) =>
      editLineRoute(
        request('PATCH', `/api/orders/${draft.id}/lines/${lineId}`, { cookie, body }),
        withParams({ id: draft.id, lineId }),
      );
    expect((await (await edit({ quantity: '18' })).json()).lines[0].quantity).toBe('18');
    expect((await edit({ quantity: '-1' })).status).toBe(422);
    await db().update(order).set({ status: 'sent' });
    const locked = await edit({ quantity: '5' });
    expect(locked.status).toBe(409);
    expect((await locked.json()).error.code).toBe('order_not_draft');
  });

  it('GET /orders/:id returns lines with product names', async () => {
    await make({ on_hand: '1' });
    const draft = await draftFor(berg);
    const res = await getOrderRoute(
      request('GET', `/api/orders/${draft.id}`, { cookie }),
      withParams({ id: draft.id }),
    );
    expect(await res.json()).toMatchObject({
      supplier_name: 'Molkerei Berg',
      status: 'draft',
      lines: [{ name: 'Hafermilch', unit: 'L', step: '1' }],
    });
  });
});
