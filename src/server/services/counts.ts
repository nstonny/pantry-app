import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { dec, sub, toStr } from '@/domain/decimal';
import { db } from '../db/client';
import { stockMovement } from '../db/schema';
import { validationError } from '../http';
import { decimalString } from '../validation';
import { reevaluateProduct } from './orders';
import { getProduct, getProductRow, type ProductView } from './products';
import { applyStockChange } from './stock';

export const CountInput = z.object({
  quantity: decimalString('nonNegative'),
  counted_at: z.iso.datetime({ offset: true }).optional(),
  client_mutation_id: z.uuid().optional(),
});
export type CountInput = z.infer<typeof CountInput>;

export interface CountResult {
  product: ProductView;
  variance: string;
}

/**
 * Saves a count (FR-005): sets on hand and last counted time, records a count movement and
 * returns the variance against the previous figure. A replay with the same client_mutation_id
 * returns the first result without a second movement (offline outbox).
 */
export async function saveCount(productId: string, input: CountInput): Promise<CountResult> {
  if (input.client_mutation_id) {
    const [existing] = await db()
      .select()
      .from(stockMovement)
      .where(eq(stockMovement.clientMutationId, input.client_mutation_id));
    if (existing) {
      if (existing.productId !== productId)
        throw validationError({ client_mutation_id: 'invalid' });
      return {
        product: await getProduct(productId),
        variance: toStr(sub(dec(existing.quantityAfter), dec(existing.quantityBefore))),
      };
    }
  }
  return db().transaction(async (tx) => {
    await getProductRow(productId, tx);
    const occurredAt = input.counted_at ? new Date(input.counted_at) : new Date();
    const result = await applyStockChange(
      {
        productId,
        kind: 'count',
        quantityAfter: input.quantity,
        counted: true,
        occurredAt,
        clientMutationId: input.client_mutation_id ?? null,
      },
      tx,
    );
    await reevaluateProduct(tx, productId);
    return {
      product: await getProduct(productId, tx),
      variance: toStr(sub(dec(result.after), dec(result.before))),
    };
  });
}
