import { eq } from 'drizzle-orm';
import { dec, gte, toStr, ZERO } from '@/domain/decimal';
import { db, type DbOrTx, type Tx } from '../db/client';
import { product, stockMovement } from '../db/schema';

export type MovementKind = (typeof stockMovement.$inferInsert)['kind'];

export interface StockChange {
  productId: string;
  kind: MovementKind;
  /** New absolute on-hand quantity, API decimal string. */
  quantityAfter: string;
  orderLineId?: string | null;
  clientMutationId?: string | null;
  occurredAt?: Date;
  /** Also set last_counted_at (counts only). */
  counted?: boolean;
}

export interface StockChangeResult {
  before: string;
  after: string;
  movementId: string;
}

/**
 * The only way on-hand stock changes (constitution II): locks the product row, writes
 * product.on_hand and a stock_movement with before/after in the same transaction.
 * Pass `tx` to join a caller's transaction (e.g. the order service re-running rules).
 */
export async function applyStockChange(change: StockChange, tx?: Tx): Promise<StockChangeResult> {
  const run = async (t: DbOrTx) => {
    const after = dec(change.quantityAfter);
    if (!gte(after, ZERO)) throw new RangeError('On hand cannot be negative');
    const [row] = await t
      .select({ onHand: product.onHand })
      .from(product)
      .where(eq(product.id, change.productId))
      .for('update');
    if (!row) throw new Error(`Product ${change.productId} not found`);
    const occurredAt = change.occurredAt ?? new Date();
    await t
      .update(product)
      .set({ onHand: toStr(after), ...(change.counted ? { lastCountedAt: occurredAt } : {}) })
      .where(eq(product.id, change.productId));
    const [movement] = await t
      .insert(stockMovement)
      .values({
        productId: change.productId,
        kind: change.kind,
        quantityBefore: row.onHand,
        quantityAfter: toStr(after),
        orderLineId: change.orderLineId ?? null,
        clientMutationId: change.clientMutationId ?? null,
        occurredAt,
      })
      .returning({ id: stockMovement.id });
    return { before: toStr(dec(row.onHand)), after: toStr(after), movementId: movement!.id };
  };
  return tx ? run(tx) : db().transaction(run);
}
