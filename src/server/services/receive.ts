import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { norm } from '@/domain/decimal';
import { isIncluded } from '@/domain/message';
import { orderStatusAfterReceipt, planReceiveLine } from '@/domain/receive';
import { db, type Tx } from '../db/client';
import { order, orderLine, product, stockMovement } from '../db/schema';
import { ApiError, validationError } from '../http';
import { decimalString } from '../validation';
import { getOrder, getOrderRow, reevaluateProduct, type OrderView } from './orders';
import { applyStockChange } from './stock';

export const ReceiveLineInput = z.object({
  received_qty: decimalString('nonNegative'),
  client_mutation_id: z.uuid().optional(),
});
export const ReceiveAllInput = z
  .object({
    lines: z.record(z.string(), decimalString('nonNegative')).optional(),
    client_mutation_id: z.uuid().optional(),
  })
  .optional()
  .transform((v) => v ?? {});

type OrderRow = Awaited<ReturnType<typeof getOrderRow>>;

async function receiveOne(
  tx: Tx,
  o: OrderRow,
  lineId: string,
  receivedQty: string,
  now: Date,
  clientMutationId: string | null = null,
) {
  const [l] = await tx
    .select()
    .from(orderLine)
    .where(and(eq(orderLine.id, lineId), eq(orderLine.orderId, o.id)))
    .for('update');
  if (!l) throw new ApiError(404, 'not_found');
  const [p] = await tx.select().from(product).where(eq(product.id, l.productId)).for('update');
  const plan = planReceiveLine({
    orderStatus: o.status,
    line: {
      id: l.id,
      quantity: norm(l.quantity),
      removed: l.removed,
      receivedQty: l.receivedQty === null ? null : norm(l.receivedQty),
    },
    receivedQty,
    onHand: norm(p!.onHand),
  });
  if (!plan.ok) {
    if (plan.code === 'invalid_quantity') throw validationError({ received_qty: 'invalid' });
    throw new ApiError(409, plan.code);
  }
  // Receipts go through the stock ledger like every other on-hand change (constitution II).
  await applyStockChange(
    {
      productId: p!.id,
      kind: 'receipt',
      quantityAfter: plan.onHandAfter,
      orderLineId: l.id,
      occurredAt: now,
      clientMutationId,
    },
    tx,
  );
  await tx.update(orderLine).set({ receivedQty, receivedAt: now }).where(eq(orderLine.id, l.id));
  return p!.id;
}

async function finish(tx: Tx, orderId: string, productIds: string[], now: Date) {
  const lines = await tx.select().from(orderLine).where(eq(orderLine.orderId, orderId));
  const status = orderStatusAfterReceipt(
    lines.map((l) => ({
      id: l.id,
      quantity: norm(l.quantity),
      removed: l.removed,
      receivedQty: l.receivedQty === null ? null : norm(l.receivedQty),
    })),
  );
  await tx
    .update(order)
    .set({ status, ...(status === 'received' ? { receivedAt: now } : {}) })
    .where(eq(order.id, orderId));
  // On hand changed and the product is no longer on the way: re-run the re-order rules.
  for (const id of productIds) await reevaluateProduct(tx, id);
}

/** POST /orders/:id/lines/:lineId/receive */
/** True when an offline replay of this mutation was already applied (T081). */
async function alreadyApplied(tx: Tx, clientMutationId: string | undefined): Promise<boolean> {
  if (!clientMutationId) return false;
  const rows = await tx
    .select({ id: stockMovement.id })
    .from(stockMovement)
    .where(eq(stockMovement.clientMutationId, clientMutationId));
  return rows.length > 0;
}

export async function receiveLine(
  orderId: string,
  lineId: string,
  receivedQty: string,
  clientMutationId?: string,
): Promise<OrderView> {
  return db().transaction(async (tx) => {
    if (await alreadyApplied(tx, clientMutationId)) return getOrder(orderId, tx);
    const o = await getOrderRow(orderId, tx, true);
    if (!z.uuid().safeParse(lineId).success) throw new ApiError(404, 'not_found');
    const now = new Date();
    const productId = await receiveOne(tx, o, lineId, receivedQty, now, clientMutationId ?? null);
    await finish(tx, o.id, [productId], now);
    return getOrder(o.id, tx);
  });
}

/** POST /orders/:id/receive: every remaining line, at the ordered quantity unless given. */
export async function receiveAll(
  orderId: string,
  quantities: Record<string, string>,
  clientMutationId?: string,
): Promise<OrderView> {
  return db().transaction(async (tx) => {
    if (await alreadyApplied(tx, clientMutationId)) return getOrder(orderId, tx);
    const o = await getOrderRow(orderId, tx, true);
    if (o.status !== 'sent' && o.status !== 'partially_received')
      throw new ApiError(409, 'order_not_sent');
    const lines = await tx.select().from(orderLine).where(eq(orderLine.orderId, o.id));
    const remaining = lines.filter(
      (l) =>
        l.receivedQty === null && isIncluded({ quantity: norm(l.quantity), removed: l.removed }),
    );
    const now = new Date();
    const productIds: string[] = [];
    for (const [i, l] of remaining.entries()) {
      // The mutation id marks the first receipt, so a replay of the whole batch is recognised.
      productIds.push(
        await receiveOne(
          tx,
          o,
          l.id,
          quantities[l.id] ?? norm(l.quantity),
          now,
          i === 0 ? (clientMutationId ?? null) : null,
        ),
      );
    }
    await finish(tx, o.id, productIds, now);
    return getOrder(o.id, tx);
  });
}
