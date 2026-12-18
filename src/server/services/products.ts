import { and, eq, inArray, isNull, ne, sql } from 'drizzle-orm';
import { z } from 'zod';
import { dec, norm, toStr } from '@/domain/decimal';
import { compareForStock, daysLeft, isLow } from '@/domain/stock';
import { db, type DbOrTx } from '../db/client';
import { order, orderLine, product, supplier } from '../db/schema';
import { ApiError, validationError, type FieldCode } from '../http';
import { isDecimal } from '@/domain/decimal';
import { currentBusinessId } from '../tenant';
import { reevaluateProduct } from './orders';
import { applyStockChange } from './stock';

export type ProductRow = typeof product.$inferSelect;

export const ProductInput = z.object({
  name: z.string().optional(),
  unit: z.string().optional(),
  supplier_id: z.string().optional(),
  on_hand: z.string().optional(),
  daily_use: z.string().optional(),
  min_stock: z.string().optional(),
  max_order: z.string().optional(),
  step: z.string().optional(),
});
export type ProductInput = z.infer<typeof ProductInput>;

export interface ProductView {
  id: string;
  /** The customer's own product code (Artikelnummer), when known. */
  code: string | null;
  name: string;
  unit: string;
  supplier_id: string;
  supplier_name?: string;
  on_hand: string;
  daily_use: string;
  min_stock: string;
  max_order: string;
  step: string;
  low: boolean;
  days_left: string;
  on_order: boolean;
  last_counted_at: string | null;
}

export function productView(
  p: ProductRow,
  extra: { onOrder?: boolean; supplierName?: string } = {},
): ProductView {
  const figures = {
    on_hand: norm(p.onHand),
    min_stock: norm(p.minStock),
    daily_use: norm(p.dailyUse),
  };
  return {
    id: p.id,
    code: p.code,
    name: p.name,
    unit: p.unit,
    supplier_id: p.supplierId,
    ...(extra.supplierName !== undefined ? { supplier_name: extra.supplierName } : {}),
    on_hand: figures.on_hand,
    daily_use: figures.daily_use,
    min_stock: figures.min_stock,
    max_order: norm(p.maxOrder),
    step: norm(p.step),
    low: isLow(figures),
    days_left: daysLeft(figures),
    on_order: extra.onOrder ?? false,
    last_counted_at: p.lastCountedAt?.toISOString() ?? null,
  };
}

type Num = 'nonNegative' | 'positive';
const numberRules: Record<'on_hand' | 'daily_use' | 'min_stock' | 'max_order' | 'step', Num> = {
  on_hand: 'nonNegative',
  daily_use: 'positive',
  min_stock: 'nonNegative',
  max_order: 'positive',
  step: 'positive',
};

function checkNumber(value: string, rule: Num): FieldCode | null {
  if (value.trim() === '') return 'required';
  if (!isDecimal(value.trim())) return 'invalid';
  const d = dec(value.trim());
  if (rule === 'positive' ? d <= 0n : d < 0n) return 'invalid';
  return null;
}

interface Resolved {
  name: string;
  unit: string;
  supplierId: string;
  onHand: string;
  dailyUse: string;
  minStock: string;
  maxOrder: string;
  step: string;
}

async function validate(r: Resolved, tx: DbOrTx): Promise<Record<string, FieldCode>> {
  const fields: Record<string, FieldCode> = {};
  if (!r.name) fields.name = 'required';
  if (!r.unit) fields.unit = 'required';
  if (!r.supplierId) fields.supplier_id = 'required';
  else if (!z.uuid().safeParse(r.supplierId).success) fields.supplier_id = 'invalid';
  else {
    const [s] = await tx
      .select({ id: supplier.id })
      .from(supplier)
      .where(
        and(
          eq(supplier.id, r.supplierId),
          isNull(supplier.archivedAt),
          eq(supplier.businessId, await currentBusinessId()),
        ),
      );
    if (!s) fields.supplier_id = 'invalid';
  }
  const values = {
    on_hand: r.onHand,
    daily_use: r.dailyUse,
    min_stock: r.minStock,
    max_order: r.maxOrder,
    step: r.step,
  };
  for (const [key, rule] of Object.entries(numberRules) as [keyof typeof numberRules, Num][]) {
    const problem = checkNumber(values[key], rule);
    if (problem) fields[key] = problem;
  }
  return fields;
}

/** Warns (never refuses) when another active product of the same supplier has the same name. */
async function duplicateWarning(r: Resolved, tx: DbOrTx, exceptId?: string): Promise<string[]> {
  const rows = await tx
    .select({ id: product.id })
    .from(product)
    .where(
      and(
        eq(product.businessId, await currentBusinessId()),
        eq(product.supplierId, r.supplierId),
        isNull(product.deletedAt),
        sql`lower(${product.name}) = lower(${r.name})`,
        ...(exceptId ? [ne(product.id, exceptId)] : []),
      ),
    );
  return rows.length ? ['duplicate_name'] : [];
}

function resolve(input: ProductInput, current?: ProductRow): Resolved {
  const pick = (v: string | undefined, fallback: string) => (v === undefined ? fallback : v).trim();
  return {
    name: pick(input.name, current?.name ?? ''),
    unit: pick(input.unit, current?.unit ?? ''),
    supplierId: pick(input.supplier_id, current?.supplierId ?? ''),
    onHand: pick(input.on_hand, current ? norm(current.onHand) : '0'),
    dailyUse: pick(input.daily_use, current ? norm(current.dailyUse) : ''),
    minStock: pick(input.min_stock, current ? norm(current.minStock) : ''),
    maxOrder: pick(input.max_order, current ? norm(current.maxOrder) : ''),
    step: pick(input.step, current ? norm(current.step) : '1'),
  };
}

/** Product ids on a sent order whose line is still waiting to be received. */
export async function onOrderIds(tx: DbOrTx, productIds?: string[]): Promise<Set<string>> {
  const rows = await tx
    .selectDistinct({ productId: orderLine.productId })
    .from(orderLine)
    .innerJoin(order, eq(order.id, orderLine.orderId))
    .where(
      and(
        eq(order.businessId, await currentBusinessId()),
        inArray(order.status, ['sent', 'partially_received']),
        eq(orderLine.removed, false),
        sql`${orderLine.quantity} > 0`,
        isNull(orderLine.receivedAt),
        ...(productIds ? [inArray(orderLine.productId, productIds)] : []),
      ),
    );
  return new Set(rows.map((r) => r.productId));
}

export async function getProductRow(id: string, tx: DbOrTx = db()): Promise<ProductRow> {
  if (!z.uuid().safeParse(id).success) throw new ApiError(404, 'not_found');
  const [row] = await tx
    .select()
    .from(product)
    .where(
      and(
        eq(product.id, id),
        isNull(product.deletedAt),
        eq(product.businessId, await currentBusinessId()),
      ),
    );
  if (!row) throw new ApiError(404, 'not_found');
  return row;
}

export async function getProduct(id: string, tx: DbOrTx = db()): Promise<ProductView> {
  const row = await getProductRow(id, tx);
  const [s] = await tx
    .select({ name: supplier.name })
    .from(supplier)
    .where(eq(supplier.id, row.supplierId));
  return productView(row, { onOrder: (await onOrderIds(tx, [id])).has(id), supplierName: s?.name });
}

export type StockFilter = 'all' | 'at_minimum' | 'above';

export async function listProducts(
  filter: StockFilter = 'all',
  tx: DbOrTx = db(),
): Promise<ProductView[]> {
  const rows = await tx
    .select({ p: product, supplierName: supplier.name })
    .from(product)
    .innerJoin(supplier, eq(supplier.id, product.supplierId))
    .where(and(isNull(product.deletedAt), eq(product.businessId, await currentBusinessId())));
  const onOrder = await onOrderIds(tx);
  const views = rows.map(({ p, supplierName }) =>
    productView(p, { onOrder: onOrder.has(p.id), supplierName }),
  );
  const filtered =
    filter === 'all' ? views : views.filter((v) => (filter === 'at_minimum' ? v.low : !v.low));
  return filtered.sort(compareForStock);
}

export async function createProduct(
  input: ProductInput,
): Promise<{ product: ProductView; warnings: string[] }> {
  return db().transaction(async (tx) => {
    const r = resolve(input);
    const fields = await validate(r, tx);
    if (Object.keys(fields).length) throw validationError(fields);
    const warnings = await duplicateWarning(r, tx);
    const [row] = await tx
      .insert(product)
      .values({
        businessId: await currentBusinessId(),
        name: r.name,
        unit: r.unit,
        supplierId: r.supplierId,
        onHand: '0',
        dailyUse: norm(r.dailyUse),
        minStock: norm(r.minStock),
        maxOrder: norm(r.maxOrder),
        step: norm(r.step),
      })
      .returning();
    // The opening stock is an audited movement like any other (constitution II).
    if (dec(norm(r.onHand)) !== 0n) {
      await applyStockChange(
        { productId: row!.id, kind: 'edit', quantityAfter: norm(r.onHand) },
        tx,
      );
    }
    await reevaluateProduct(tx, row!.id);
    return { product: await getProduct(row!.id, tx), warnings };
  });
}

export async function updateProduct(
  id: string,
  input: ProductInput,
): Promise<{ product: ProductView; warnings: string[] }> {
  return db().transaction(async (tx) => {
    const current = await getProductRow(id, tx);
    const r = resolve(input, current);
    const fields = await validate(r, tx);
    if (Object.keys(fields).length) throw validationError(fields);
    const warnings =
      input.name !== undefined || input.supplier_id !== undefined
        ? await duplicateWarning(r, tx, id)
        : [];
    await tx
      .update(product)
      .set({
        name: r.name,
        unit: r.unit,
        supplierId: r.supplierId,
        dailyUse: norm(r.dailyUse),
        minStock: norm(r.minStock),
        maxOrder: norm(r.maxOrder),
        step: norm(r.step),
      })
      .where(eq(product.id, id));
    if (toStr(dec(norm(r.onHand))) !== norm(current.onHand)) {
      await applyStockChange({ productId: id, kind: 'edit', quantityAfter: norm(r.onHand) }, tx);
    }
    await reevaluateProduct(tx, id);
    return { product: await getProduct(id, tx), warnings };
  });
}

/** Soft delete; the product leaves every draft, sent orders keep their lines. */
export async function deleteProduct(id: string): Promise<void> {
  await db().transaction(async (tx) => {
    await getProductRow(id, tx);
    await tx.update(product).set({ deletedAt: new Date() }).where(eq(product.id, id));
    const drafts = tx
      .select({ id: order.id })
      .from(order)
      .where(and(eq(order.status, 'draft'), eq(order.businessId, await currentBusinessId())));
    await tx
      .delete(orderLine)
      .where(and(eq(orderLine.productId, id), inArray(orderLine.orderId, drafts)));
  });
}
