import { eq } from 'drizzle-orm';
import { business } from './db/schema';
import { db, type DbOrTx } from './db/client';
import { currentBusinessId } from './tenant';

export type Business = typeof business.$inferSelect;

/** A business by id (admin panel, worker). Throws when it does not exist. */
export async function getBusinessById(id: string, tx: DbOrTx = db()): Promise<Business> {
  const [row] = await tx.select().from(business).where(eq(business.id, id)).limit(1);
  if (!row) throw new Error(`Business ${id} not found`);
  return row;
}

/** The business of the current request or job (see tenant.ts). */
export async function getBusiness(tx: DbOrTx = db()): Promise<Business> {
  return getBusinessById(await currentBusinessId(), tx);
}

/** Locks the current business row for the rest of the transaction (before validated updates). */
export async function getBusinessForUpdate(tx: DbOrTx): Promise<Business> {
  const [row] = await tx
    .select()
    .from(business)
    .where(eq(business.id, await currentBusinessId()))
    .for('update')
    .limit(1);
  if (!row) throw new Error('Business row missing.');
  return row;
}

export async function updateBusiness(
  values: Partial<typeof business.$inferInsert>,
  tx: DbOrTx = db(),
): Promise<Business> {
  const [row] = await tx
    .update(business)
    .set(values)
    .where(eq(business.id, await currentBusinessId()))
    .returning();
  if (!row) throw new Error('Business row missing.');
  return row;
}

/** Ids of all active businesses, for scheduled jobs. Deactivated businesses get no jobs. */
export async function activeBusinessIds(tx: DbOrTx = db()): Promise<string[]> {
  const rows = await tx.select({ id: business.id, off: business.deactivatedAt }).from(business);
  return rows.filter((r) => r.off === null).map((r) => r.id);
}
