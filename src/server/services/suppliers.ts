import { and, asc, count, eq, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import { decryptOptional, encryptOptional } from '../crypto/fields';
import { db, type DbOrTx } from '../db/client';
import { business, order, orderLine, product, supplier } from '../db/schema';
import { getBusiness } from '../business';
import { currentBusinessId } from '../tenant';
import { ApiError, validationError, type FieldCode } from '../http';
import { blankToNull, isE164, isEmail } from '../validation';

export type SupplierRow = typeof supplier.$inferSelect;

export const SupplierInput = z.object({
  name: z.string().optional(),
  lead_days: z.number().int().min(0).nullable().optional(),
  cutoff: z.string().optional(),
  usual_delivery: z.string().optional(),
  channel: z.enum(['whatsapp', 'email']).optional(),
  language: z.enum(['de', 'en']).optional(),
  whatsapp: z.string().nullable().optional(),
  email: z.string().nullable().optional(),
  /** Business WhatsApp number, given when switching a supplier to WhatsApp without one (FR-001). */
  business_whatsapp: z.string().nullable().optional(),
});
export type SupplierInput = z.infer<typeof SupplierInput>;

export interface SupplierView {
  id: string;
  name: string;
  lead_days: number | null;
  cutoff: string;
  usual_delivery: string;
  channel: 'whatsapp' | 'email';
  language: 'de' | 'en';
  whatsapp: string | null;
  email: string | null;
  archived: boolean;
  product_count?: number;
  order_ready?: boolean;
}

export function supplierView(s: SupplierRow): SupplierView {
  return {
    id: s.id,
    name: s.name,
    lead_days: s.leadDays,
    cutoff: s.cutoff,
    usual_delivery: s.usualDelivery,
    channel: s.channel,
    language: s.language,
    whatsapp: decryptOptional(s.whatsappEnc),
    email: decryptOptional(s.emailEnc),
    archived: s.archivedAt !== null,
  };
}

interface Resolved {
  name: string;
  leadDays: number | null;
  cutoff: string;
  usualDelivery: string;
  channel: 'whatsapp' | 'email';
  language: 'de' | 'en';
  whatsapp: string | null;
  email: string | null;
}

/**
 * Validates a full supplier (after merging an edit onto the stored values). The contact for the
 * chosen channel is required; WhatsApp numbers must be E.164; other given contacts must be valid.
 */
export function validateSupplier(r: Resolved): Record<string, FieldCode> {
  const fields: Record<string, FieldCode> = {};
  if (!r.name) fields.name = 'required';
  if (r.channel === 'whatsapp' && !r.whatsapp) fields.whatsapp = 'required';
  if (r.channel === 'email' && !r.email) fields.email = 'required';
  if (r.whatsapp && !isE164(r.whatsapp)) fields.whatsapp = 'invalid';
  if (r.email && !isEmail(r.email)) fields.email = 'invalid';
  return fields;
}

function resolve(input: SupplierInput, current?: SupplierRow): Resolved {
  const prev = current ? supplierView(current) : undefined;
  const pick = <T>(v: T | undefined, fallback: T): T => (v === undefined ? fallback : v);
  return {
    name: pick(input.name, prev?.name ?? '').trim(),
    leadDays: pick(input.lead_days, prev?.lead_days ?? null),
    cutoff: pick(input.cutoff, prev?.cutoff ?? '').trim(),
    usualDelivery: pick(input.usual_delivery, prev?.usual_delivery ?? '').trim(),
    channel: pick(input.channel, prev?.channel ?? (undefined as unknown as 'email')),
    language: pick(input.language, prev?.language ?? 'de'),
    whatsapp: blankToNull(pick(input.whatsapp, prev?.whatsapp ?? null)),
    email: blankToNull(pick(input.email, prev?.email ?? null)),
  };
}

/**
 * A supplier on WhatsApp needs the business WhatsApp number (FR-001). When it is missing, the save
 * is refused with field `business_whatsapp` unless the request supplies a valid one, which is stored.
 */
async function ensureBusinessWhatsapp(
  tx: DbOrTx,
  channel: string,
  given: string | null | undefined,
  fields: Record<string, FieldCode>,
) {
  if (channel !== 'whatsapp') return;
  const b = await getBusiness(tx);
  if (b.whatsappEnc) return;
  const number = blankToNull(given);
  if (!number) fields.business_whatsapp = 'required';
  else if (!isE164(number)) fields.business_whatsapp = 'invalid';
  else if (Object.keys(fields).length === 0) {
    await tx
      .update(business)
      .set({ whatsappEnc: encryptOptional(number) })
      .where(eq(business.id, b.id));
  }
}

export async function createSupplier(
  input: SupplierInput,
  tx: DbOrTx = db(),
): Promise<SupplierView> {
  const r = resolve(input);
  const fields = validateSupplier(r);
  if (!r.channel) fields.channel = 'required';
  await ensureBusinessWhatsapp(tx, r.channel, input.business_whatsapp, fields);
  if (Object.keys(fields).length) throw validationError(fields);
  const [row] = await tx
    .insert(supplier)
    .values({
      businessId: await currentBusinessId(),
      name: r.name,
      leadDays: r.leadDays,
      cutoff: r.cutoff,
      usualDelivery: r.usualDelivery,
      channel: r.channel,
      language: r.language,
      whatsappEnc: encryptOptional(r.whatsapp),
      emailEnc: encryptOptional(r.email),
    })
    .returning();
  return supplierView(row!);
}

export async function getSupplierRow(id: string, tx: DbOrTx = db()): Promise<SupplierRow> {
  if (!z.uuid().safeParse(id).success) throw new ApiError(404, 'not_found');
  const [row] = await tx
    .select()
    .from(supplier)
    .where(and(eq(supplier.id, id), eq(supplier.businessId, await currentBusinessId())));
  if (!row) throw new ApiError(404, 'not_found');
  return row;
}

export async function updateSupplier(
  id: string,
  input: SupplierInput,
  tx: DbOrTx = db(),
): Promise<SupplierView> {
  const current = await getSupplierRow(id, tx);
  const r = resolve(input, current);
  const fields = validateSupplier(r);
  await ensureBusinessWhatsapp(tx, r.channel, input.business_whatsapp, fields);
  if (Object.keys(fields).length) throw validationError(fields);
  const [row] = await tx
    .update(supplier)
    .set({
      name: r.name,
      leadDays: r.leadDays,
      cutoff: r.cutoff,
      usualDelivery: r.usualDelivery,
      channel: r.channel,
      language: r.language,
      whatsappEnc: encryptOptional(r.whatsapp),
      emailEnc: encryptOptional(r.email),
    })
    .where(eq(supplier.id, id))
    .returning();
  return supplierView(row!);
}

/** Active suppliers with their product count and whether a draft with lines is ready. */
export async function listSuppliers(tx: DbOrTx = db()): Promise<SupplierView[]> {
  const businessId = await currentBusinessId();
  const rows = await tx
    .select()
    .from(supplier)
    .where(and(isNull(supplier.archivedAt), eq(supplier.businessId, businessId)))
    .orderBy(asc(supplier.name));
  const counts = await tx
    .select({ supplierId: product.supplierId, n: count() })
    .from(product)
    .where(and(isNull(product.deletedAt), eq(product.businessId, businessId)))
    .groupBy(product.supplierId);
  const ready = await tx
    .selectDistinct({ supplierId: order.supplierId })
    .from(order)
    .innerJoin(orderLine, eq(orderLine.orderId, order.id))
    .where(
      and(
        eq(order.businessId, businessId),
        eq(order.status, 'draft'),
        eq(orderLine.removed, false),
        sql`${orderLine.quantity} > 0`,
      ),
    );
  const countBy = new Map(counts.map((c) => [c.supplierId, Number(c.n)]));
  const readySet = new Set(ready.map((r) => r.supplierId));
  return rows.map((s) => ({
    ...supplierView(s),
    product_count: countBy.get(s.id) ?? 0,
    order_ready: readySet.has(s.id),
  }));
}

export async function getSupplier(id: string, tx: DbOrTx = db()): Promise<SupplierView> {
  const all = await listSuppliers(tx);
  const found = all.find((s) => s.id === id);
  return found ?? supplierView(await getSupplierRow(id, tx));
}

/** Archive only when no active products are linked. */
export async function archiveSupplier(id: string, tx: DbOrTx = db()): Promise<SupplierView> {
  await getSupplierRow(id, tx);
  const [{ n } = { n: 0 }] = await tx
    .select({ n: count() })
    .from(product)
    .where(and(eq(product.supplierId, id), isNull(product.deletedAt)));
  if (Number(n) > 0) throw new ApiError(409, 'supplier_has_products', { count: Number(n) });
  const [row] = await tx
    .update(supplier)
    .set({ archivedAt: new Date() })
    .where(eq(supplier.id, id))
    .returning();
  return supplierView(row!);
}

/**
 * The delivery time to show in the app ("on the way"), or '' when the business has not filled in
 * all of lead time, order cutoff and usual delivery: then nobody knows when to expect it.
 */
export function expectedDelivery(s: {
  leadDays: number | null;
  cutoff: string;
  usualDelivery: string;
}): string {
  return s.leadDays !== null && s.cutoff.trim() && s.usualDelivery.trim()
    ? s.usualDelivery.trim()
    : '';
}
