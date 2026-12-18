import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { POST as receiveLineRoute } from '@/app/api/orders/[id]/lines/[lineId]/receive/route';
import { POST as receiveAllRoute } from '@/app/api/orders/[id]/receive/route';
import { db } from '@/server/db/client';
import {
  order,
  orderLine,
  product,
  sendAttempt,
  stockMovement,
  supplier,
} from '@/server/db/schema';
import { createProduct } from '@/server/services/products';
import { createSupplier } from '@/server/services/suppliers';
import { request, setupTestDatabase, unlockedCookie, withParams } from './setup';

setupTestDatabase();

let cookie = '';
let supplierId = '';
beforeEach(async () => {
  for (const t of [sendAttempt, stockMovement, orderLine, order, product, supplier])
    await db().delete(t);
  supplierId = (
    await createSupplier({ name: 'Molkerei Berg', channel: 'email', email: 'm@berg.de' })
  ).id;
  cookie = await unlockedCookie();
});

/** A sent order with one line per product (quantities = max order). */
async function sentOrder(products: { name: string; onHand: string; max: string }[]) {
  const ids: string[] = [];
  for (const p of products) {
    ids.push(
      (
        await createProduct({
          name: p.name,
          unit: 'L',
          supplier_id: supplierId,
          on_hand: p.onHand,
          daily_use: '4',
          min_stock: '10',
          max_order: p.max,
        })
      ).product.id,
    );
  }
  const [o] = await db().select().from(order).where(eq(order.supplierId, supplierId));
  await db().update(order).set({ status: 'sent', sentAt: new Date() }).where(eq(order.id, o!.id));
  const lines = await db().select().from(orderLine).where(eq(orderLine.orderId, o!.id));
  return {
    orderId: o!.id,
    productIds: ids,
    lineFor: (pid: string) => lines.find((l) => l.productId === pid)!.id,
  };
}

const receiveLine = (orderId: string, lineId: string, received_qty: unknown) =>
  receiveLineRoute(
    request('POST', `/api/orders/${orderId}/lines/${lineId}/receive`, {
      cookie,
      body: { received_qty },
    }),
    withParams({ id: orderId, lineId }),
  );
const onHand = async (id: string) =>
  (await db().select().from(product).where(eq(product.id, id)))[0]!.onHand;

describe('receiving', () => {
  it('AC5: a 36 L line received at 30 → on hand +30, line shows −6 difference', async () => {
    const o = await sentOrder([
      { name: 'Milch', onHand: '4', max: '36' },
      { name: 'Sahne', onHand: '2', max: '6' },
    ]);
    const lineId = o.lineFor(o.productIds[0]!);
    const res = await receiveLine(o.orderId, lineId, '30');
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.status).toBe('partially_received');
    expect(body.lines.find((l: { id: string }) => l.id === lineId)).toMatchObject({
      quantity: '36',
      received_qty: '30',
    });
    expect(await onHand(o.productIds[0]!)).toBe('34.000');
    const moves = await db()
      .select()
      .from(stockMovement)
      .where(eq(stockMovement.orderLineId, lineId));
    expect(moves).toEqual([
      expect.objectContaining({
        kind: 'receipt',
        quantityBefore: '4.000',
        quantityAfter: '34.000',
      }),
    ]);
  });

  it('AC6: receiving the rest sets Received; the product above minimum leaves no draft', async () => {
    const o = await sentOrder([
      { name: 'Milch', onHand: '4', max: '36' },
      { name: 'Sahne', onHand: '2', max: '12' },
    ]);
    await receiveLine(o.orderId, o.lineFor(o.productIds[0]!), '30');
    const res = await receiveAllRoute(
      request('POST', `/api/orders/${o.orderId}/receive`, { cookie }),
      withParams({ id: o.orderId }),
    );
    const body = await res.json();
    expect(body.status).toBe('received');
    expect(body.received_at).not.toBeNull();
    expect(await onHand(o.productIds[1]!)).toBe('14.000');
    const drafts = await db().select().from(order).where(eq(order.status, 'draft'));
    expect(drafts).toEqual([]);
  });

  it('receive all takes per-line quantities', async () => {
    const o = await sentOrder([{ name: 'Milch', onHand: '0', max: '20' }]);
    const lineId = o.lineFor(o.productIds[0]!);
    const res = await receiveAllRoute(
      request('POST', `/api/orders/${o.orderId}/receive`, {
        cookie,
        body: { lines: { [lineId]: '18' } },
      }),
      withParams({ id: o.orderId }),
    );
    expect((await res.json()).lines[0].received_qty).toBe('18');
  });

  it('a line can be received only once (409)', async () => {
    const o = await sentOrder([
      { name: 'Milch', onHand: '4', max: '36' },
      { name: 'Sahne', onHand: '2', max: '6' },
    ]);
    const lineId = o.lineFor(o.productIds[0]!);
    await receiveLine(o.orderId, lineId, '30');
    const again = await receiveLine(o.orderId, lineId, '6');
    expect(again.status).toBe(409);
    expect((await again.json()).error.code).toBe('already_received');
    expect(await onHand(o.productIds[0]!)).toBe('34.000');
  });

  it('a still-low product goes onto a new draft once it is no longer on the way', async () => {
    const o = await sentOrder([{ name: 'Milch', onHand: '1', max: '5' }]);
    await receiveLine(o.orderId, o.lineFor(o.productIds[0]!), '5');
    const [draft] = await db().select().from(order).where(eq(order.status, 'draft'));
    expect(draft).toBeDefined();
    const lines = await db().select().from(orderLine).where(eq(orderLine.orderId, draft!.id));
    expect(lines.map((l) => l.productId)).toEqual([o.productIds[0]]);
  });

  it('refuses drafts, negative quantities and unknown lines', async () => {
    await createProduct({
      name: 'Milch',
      unit: 'L',
      supplier_id: supplierId,
      on_hand: '1',
      daily_use: '4',
      min_stock: '10',
      max_order: '5',
    });
    const [draft] = await db().select().from(order);
    const [line] = await db().select().from(orderLine);
    expect((await receiveLine(draft!.id, line!.id, '5')).status).toBe(409);
    await db().update(order).set({ status: 'sent' });
    expect((await receiveLine(draft!.id, line!.id, '-1')).status).toBe(422);
    expect((await receiveLine(draft!.id, '00000000-0000-4000-8000-000000000000', '1')).status).toBe(
      404,
    );
  });
});

describe('offline replay (T081)', () => {
  it('a replayed receipt with the same client_mutation_id is applied once', async () => {
    const o = await sentOrder([
      { name: 'Milch', onHand: '4', max: '36' },
      { name: 'Sahne', onHand: '2', max: '6' },
    ]);
    const lineId = o.lineFor(o.productIds[0]!);
    const id = '6f1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
    const send = () =>
      receiveLineRoute(
        request('POST', `/api/orders/${o.orderId}/lines/${lineId}/receive`, {
          cookie,
          body: { received_qty: '30', client_mutation_id: id },
        }),
        withParams({ id: o.orderId, lineId }),
      );
    expect((await send()).status).toBe(200);
    expect((await send()).status).toBe(200);
    expect(await onHand(o.productIds[0]!)).toBe('34.000');
    expect(
      await db().select().from(stockMovement).where(eq(stockMovement.orderLineId, lineId)),
    ).toHaveLength(1);
  });

  it('a replayed receive-all is applied once', async () => {
    const o = await sentOrder([{ name: 'Milch', onHand: '4', max: '36' }]);
    const id = '7a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
    const send = () =>
      receiveAllRoute(
        request('POST', `/api/orders/${o.orderId}/receive`, {
          cookie,
          body: { client_mutation_id: id },
        }),
        withParams({ id: o.orderId }),
      );
    expect((await send()).status).toBe(200);
    expect((await send()).status).toBe(200);
    expect(await onHand(o.productIds[0]!)).toBe('40.000');
  });
});

describe('supplier history (T085)', () => {
  it('lists received orders with ordered vs received per line', async () => {
    const { GET: history } = await import('@/app/api/suppliers/[id]/history/route');
    const o = await sentOrder([{ name: 'Milch', onHand: '4', max: '36' }]);
    await receiveLine(o.orderId, o.lineFor(o.productIds[0]!), '30');
    const res = await history(
      request('GET', `/api/suppliers/${supplierId}/history`, { cookie }),
      withParams({ id: supplierId }),
    );
    const body = await res.json();
    expect(body).toHaveLength(1);
    expect(body[0]).toMatchObject({
      status: 'received',
      lines: [{ name: 'Milch', quantity: '36', received_qty: '30' }],
    });
  });
});
