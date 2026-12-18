import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { db } from '@/server/db/client';
import { product, stockMovement, supplier } from '@/server/db/schema';
import { applyStockChange } from '@/server/services/stock';
import { setupTestDatabase, testBusinessId } from './setup';

setupTestDatabase();

async function makeProduct(onHand = '15') {
  const [s] = await db()
    .insert(supplier)
    .values({ businessId: testBusinessId(), name: 'Bäckerei Hof', channel: 'email' })
    .returning();
  const [p] = await db()
    .insert(product)
    .values({
      businessId: testBusinessId(),
      name: 'Milch',
      unit: 'L',
      supplierId: s!.id,
      onHand,
      dailyUse: '4',
      minStock: '10',
      maxOrder: '20',
    })
    .returning();
  return p!;
}

describe('applyStockChange', () => {
  it('writes on hand and an audited movement in one transaction', async () => {
    const p = await makeProduct();
    const result = await applyStockChange({
      productId: p.id,
      kind: 'count',
      quantityAfter: '9',
      counted: true,
    });
    expect(result).toMatchObject({ before: '15', after: '9' });
    const [row] = await db().select().from(product).where(eq(product.id, p.id));
    expect(row!.onHand).toBe('9.000');
    expect(row!.lastCountedAt).not.toBeNull();
    const moves = await db().select().from(stockMovement).where(eq(stockMovement.productId, p.id));
    expect(moves).toHaveLength(1);
    expect(moves[0]).toMatchObject({
      kind: 'count',
      quantityBefore: '15.000',
      quantityAfter: '9.000',
    });
  });

  it('rolls back both writes when the movement cannot be stored', async () => {
    const p = await makeProduct('5');
    const mutation = '7a1c3f7e-2b6f-4c55-9a7e-1d1f0c9b2a10';
    await applyStockChange({
      productId: p.id,
      kind: 'count',
      quantityAfter: '4',
      clientMutationId: mutation,
    });
    await expect(
      applyStockChange({
        productId: p.id,
        kind: 'count',
        quantityAfter: '1',
        clientMutationId: mutation,
      }),
    ).rejects.toThrow();
    const [row] = await db().select().from(product).where(eq(product.id, p.id));
    expect(row!.onHand).toBe('4.000');
  });

  it('refuses negative on hand', async () => {
    const p = await makeProduct();
    await expect(
      applyStockChange({ productId: p.id, kind: 'edit', quantityAfter: '-1' }),
    ).rejects.toThrow();
  });
});
