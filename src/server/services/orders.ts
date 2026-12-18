import { and, asc, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import { norm } from '@/domain/decimal';
import {
  evaluateProduct,
  planLineEdit,
  planManualAdd,
  type DraftLine,
  type OrderStatus,
} from '@/domain/reorder';
import { db, type DbOrTx, type Tx } from '../db/client';
import { order, orderLine, product, supplier } from '../db/schema';
import { ApiError, validationError } from '../http';
import { currentBusinessId } from '../tenant';

type OrderRow = typeof order.$inferSelect;

/** Draft lines of a product on any supplier's draft. */
async function draftLinesFor(tx: DbOrTx, productId: string): Promise<DraftLine[]> {
  const rows = await tx
    .select({ line: orderLine, supplierId: order.supplierId })
    .from(orderLine)
    .innerJoin(order, eq(order.id, orderLine.orderId))
    .where(and(eq(orderLine.productId, productId), eq(order.status, 'draft')));
  return rows.map(({ line, supplierId }) => ({
    id: line.id,
    supplierId,
    quantity: norm(line.quantity),
    source: line.source,
    removed: line.removed,
    quantityEdited: line.quantityEdited,
  }));
}

/** On a sent or partially received order, with the line still waiting to be received (rule 4). */
async function isOnOpenSentOrder(tx: DbOrTx, productId: string): Promise<boolean> {
  const rows = await tx
    .select({ id: orderLine.id })
    .from(orderLine)
    .innerJoin(order, eq(order.id, orderLine.orderId))
    .where(
      and(
        eq(orderLine.productId, productId),
        inArray(order.status, ['sent', 'partially_received']),
        eq(orderLine.removed, false),
        sql`${orderLine.quantity} > 0`,
        isNull(orderLine.receivedAt),
      ),
    )
    .limit(1);
  return rows.length > 0;
}

/** The supplier's single draft (FR-007), created on first need. */
export async function getOrCreateDraft(tx: DbOrTx, supplierId: string): Promise<OrderRow> {
  await tx
    .insert(order)
    .values({ businessId: await currentBusinessId(), supplierId, status: 'draft' })
    .onConflictDoNothing();
  const [row] = await tx
    .select()
    .from(order)
    .where(and(eq(order.supplierId, supplierId), eq(order.status, 'draft')));
  return row!;
}

/**
 * Re-evaluates a product after its on hand, minimum, max order or supplier changed (FR-006) and
 * applies the domain's actions in the caller's transaction.
 */
export async function reevaluateProduct(tx: Tx, productId: string): Promise<void> {
  const [p] = await tx.select().from(product).where(eq(product.id, productId));
  if (!p || p.deletedAt) return;
  const actions = evaluateProduct({
    product: {
      id: p.id,
      supplierId: p.supplierId,
      onHand: norm(p.onHand),
      minStock: norm(p.minStock),
      maxOrder: norm(p.maxOrder),
    },
    draftLines: await draftLinesFor(tx, p.id),
    onOpenSentOrder: await isOnOpenSentOrder(tx, p.id),
  });
  for (const action of actions) {
    if (action.type === 'remove_line') {
      await tx.delete(orderLine).where(eq(orderLine.id, action.lineId));
    } else if (action.type === 'set_quantity') {
      await tx
        .update(orderLine)
        .set({ quantity: action.quantity })
        .where(eq(orderLine.id, action.lineId));
    } else {
      const draft = await getOrCreateDraft(tx, action.supplierId);
      await tx
        .insert(orderLine)
        .values({
          orderId: draft.id,
          productId: action.productId,
          source: 'auto',
          quantity: action.quantity,
        })
        .onConflictDoNothing();
    }
  }
}

export interface OrderLineView {
  id: string;
  product_id: string;
  code: string | null;
  name: string;
  unit: string;
  step: string;
  max_order: string;
  source: 'auto' | 'manual';
  quantity: string;
  removed: boolean;
  received_qty: string | null;
}

export interface OrderView {
  id: string;
  supplier_id: string;
  supplier_name: string;
  channel: 'email' | 'whatsapp';
  status: OrderStatus;
  sent_at: string | null;
  sent_via: string | null;
  delivery_status: 'queued' | 'delivered' | 'failed' | 'unknown' | null;
  message_locale: 'de' | 'en' | null;
  message_body: string | null;
  received_at: string | null;
  lines: OrderLineView[];
  /** Lines that would be sent: not removed and quantity > 0. */
  line_count: number;
}

const included = (l: OrderLineView) => !l.removed && Number(l.quantity) > 0;

async function linesFor(tx: DbOrTx, orderIds: string[]): Promise<Map<string, OrderLineView[]>> {
  const out = new Map<string, OrderLineView[]>();
  if (orderIds.length === 0) return out;
  const rows = await tx
    .select({ line: orderLine, p: product })
    .from(orderLine)
    .innerJoin(product, eq(product.id, orderLine.productId))
    .where(inArray(orderLine.orderId, orderIds))
    .orderBy(asc(orderLine.createdAt), asc(product.name));
  for (const { line, p } of rows) {
    const list = out.get(line.orderId) ?? [];
    list.push({
      id: line.id,
      product_id: p.id,
      code: p.code,
      name: p.name,
      unit: p.unit,
      step: norm(p.step),
      max_order: norm(p.maxOrder),
      source: line.source,
      quantity: norm(line.quantity),
      removed: line.removed,
      received_qty: line.receivedQty === null ? null : norm(line.receivedQty),
    });
    out.set(line.orderId, list);
  }
  return out;
}

function view(o: OrderRow, s: typeof supplier.$inferSelect, lines: OrderLineView[]): OrderView {
  return {
    id: o.id,
    supplier_id: o.supplierId,
    supplier_name: s.name,
    channel: s.channel,
    status: o.status,
    sent_at: o.sentAt?.toISOString() ?? null,
    sent_via: o.sentVia,
    delivery_status: o.deliveryStatus,
    message_locale: o.messageLocale,
    message_body: o.messageBody,
    received_at: o.receivedAt?.toISOString() ?? null,
    lines,
    line_count: lines.filter(included).length,
  };
}

/** Orders, newest first; drafts with nothing to send are hidden (FR-007). */
export async function listOrders(status?: OrderStatus, tx: DbOrTx = db()): Promise<OrderView[]> {
  const rows = await tx
    .select({ o: order, s: supplier })
    .from(order)
    .innerJoin(supplier, eq(supplier.id, order.supplierId))
    .where(
      and(
        eq(order.businessId, await currentBusinessId()),
        status ? eq(order.status, status) : undefined,
      ),
    )
    .orderBy(desc(order.updatedAt));
  const lines = await linesFor(
    tx,
    rows.map((r) => r.o.id),
  );
  return rows
    .map(({ o, s }) => view(o, s, lines.get(o.id) ?? []))
    .filter((o) => o.status !== 'draft' || o.lines.some((l) => !l.removed));
}

export async function getOrderRow(id: string, tx: DbOrTx = db(), lock = false): Promise<OrderRow> {
  if (!z.uuid().safeParse(id).success) throw new ApiError(404, 'not_found');
  const q = tx
    .select()
    .from(order)
    .where(and(eq(order.id, id), eq(order.businessId, await currentBusinessId())));
  const [row] = lock ? await q.for('update') : await q;
  if (!row) throw new ApiError(404, 'not_found');
  return row;
}

export async function getOrder(id: string, tx: DbOrTx = db()): Promise<OrderView> {
  const o = await getOrderRow(id, tx);
  const [s] = await tx.select().from(supplier).where(eq(supplier.id, o.supplierId));
  return view(o, s!, (await linesFor(tx, [o.id])).get(o.id) ?? []);
}

/** Products of the order's supplier that can still be added (not already on it). */
export async function addableProducts(orderId: string, tx: DbOrTx = db()) {
  const o = await getOrderRow(orderId, tx);
  const onOrder = tx
    .select({ id: orderLine.productId })
    .from(orderLine)
    .where(and(eq(orderLine.orderId, o.id), eq(orderLine.removed, false)));
  return tx
    .select({
      id: product.id,
      code: product.code,
      name: product.name,
      unit: product.unit,
      max_order: product.maxOrder,
    })
    .from(product)
    .where(
      and(
        eq(product.supplierId, o.supplierId),
        isNull(product.deletedAt),
        sql`${product.id} not in (${onOrder})`,
      ),
    )
    .orderBy(asc(product.name));
}

export const AddLineInput = z.object({ product_id: z.string(), quantity: z.string().optional() });
export const EditLineInput = z.union([
  z.object({ quantity: z.string() }).strict(),
  z.object({ removed: z.boolean() }).strict(),
]);

const conflict = (code: string) => new ApiError(409, code);

/** Rule 5: manual add from the same supplier (POST /orders/:id/lines). */
export async function addLine(
  orderId: string,
  input: z.infer<typeof AddLineInput>,
): Promise<OrderView> {
  return db().transaction(async (tx) => {
    const o = await getOrderRow(orderId, tx, true);
    if (!z.uuid().safeParse(input.product_id).success)
      throw validationError({ product_id: 'invalid' });
    const [p] = await tx
      .select()
      .from(product)
      .where(
        and(
          eq(product.id, input.product_id),
          isNull(product.deletedAt),
          eq(product.businessId, await currentBusinessId()),
        ),
      );
    if (!p) throw validationError({ product_id: 'invalid' });
    const [existing] = await tx
      .select()
      .from(orderLine)
      .where(and(eq(orderLine.orderId, o.id), eq(orderLine.productId, p.id)));
    const plan = planManualAdd({
      orderSupplierId: o.supplierId,
      orderStatus: o.status,
      product: {
        id: p.id,
        supplierId: p.supplierId,
        onHand: norm(p.onHand),
        minStock: norm(p.minStock),
        maxOrder: norm(p.maxOrder),
      },
      existing: existing
        ? {
            id: existing.id,
            supplierId: o.supplierId,
            quantity: norm(existing.quantity),
            source: existing.source,
            removed: existing.removed,
            quantityEdited: existing.quantityEdited,
          }
        : null,
      quantity: input.quantity,
    });
    if (!plan.ok) {
      if (plan.code === 'order_not_draft' || plan.code === 'already_on_order')
        throw conflict(plan.code);
      throw validationError({
        [plan.code === 'invalid_quantity' ? 'quantity' : 'product_id']: 'invalid',
      });
    }
    if (plan.action.type === 'restore_line') {
      await tx
        .update(orderLine)
        .set({
          removed: false,
          quantity: plan.action.quantity,
          quantityEdited: input.quantity !== undefined,
        })
        .where(eq(orderLine.id, plan.action.lineId));
    } else {
      await tx.insert(orderLine).values({
        orderId: o.id,
        productId: p.id,
        source: 'manual',
        quantity: plan.action.quantity,
        quantityEdited: input.quantity !== undefined,
      });
    }
    await tx.update(order).set({ updatedAt: new Date() }).where(eq(order.id, o.id));
    return getOrder(o.id, tx);
  });
}

/** FR-008: change quantity or remove a line on a draft (PATCH /orders/:id/lines/:lineId). */
export async function editLine(
  orderId: string,
  lineId: string,
  input: z.infer<typeof EditLineInput>,
): Promise<OrderView> {
  return db().transaction(async (tx) => {
    const o = await getOrderRow(orderId, tx, true);
    if (!z.uuid().safeParse(lineId).success) throw new ApiError(404, 'not_found');
    const [l] = await tx
      .select()
      .from(orderLine)
      .where(and(eq(orderLine.id, lineId), eq(orderLine.orderId, o.id)));
    if (!l) throw new ApiError(404, 'not_found');
    const plan = planLineEdit({ orderStatus: o.status, edit: input });
    if (!plan.ok) {
      if (plan.code === 'order_not_draft') throw conflict(plan.code);
      throw validationError({ quantity: 'invalid' });
    }
    await tx.update(orderLine).set(plan.patch).where(eq(orderLine.id, l.id));
    await tx.update(order).set({ updatedAt: new Date() }).where(eq(order.id, o.id));
    return getOrder(o.id, tx);
  });
}

/** Received and partially received orders of a supplier, newest first, ordered vs received (T085). */
export async function supplierHistory(supplierId: string, tx: DbOrTx = db()): Promise<OrderView[]> {
  if (!z.uuid().safeParse(supplierId).success) throw new ApiError(404, 'not_found');
  const [s] = await tx
    .select()
    .from(supplier)
    .where(and(eq(supplier.id, supplierId), eq(supplier.businessId, await currentBusinessId())));
  if (!s) throw new ApiError(404, 'not_found');
  const rows = await tx
    .select()
    .from(order)
    .where(
      and(
        eq(order.supplierId, supplierId),
        inArray(order.status, ['received', 'partially_received']),
      ),
    )
    .orderBy(desc(order.sentAt));
  const lines = await linesFor(
    tx,
    rows.map((o) => o.id),
  );
  return rows.map((o) =>
    view(
      o,
      s,
      (lines.get(o.id) ?? []).filter((l) => !l.removed && Number(l.quantity) > 0),
    ),
  );
}
