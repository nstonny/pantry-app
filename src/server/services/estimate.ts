import { and, eq, isNull } from 'drizzle-orm';
import { dec, max, sub, toStr, ZERO } from '@/domain/decimal';
import { localDate } from '@/domain/usage';
import { getBusiness } from '../business';
import { db } from '../db/client';
import { jobRun, product } from '../db/schema';
import { localTime } from './brief';
import { reevaluateProduct } from './orders';
import { applyStockChange } from './stock';

const RUN_AT = '00:30';

/**
 * Nightly estimate (FR-021, on by default): after 00:30 local time, every product loses one day of
 * use (never below 0) as an `estimate` movement, whenever it was last counted, then the re-order
 * rules run. Runs at most once per local date (job_run).
 */
export async function runNightlyEstimate(
  now = new Date(),
): Promise<{ ran: boolean; changed: number }> {
  const b = await getBusiness();
  if (!b.nightlyEstimate || !b.setupCompletedAt) return { ran: false, changed: 0 };
  if (localTime(now, b.timeZone) < RUN_AT) return { ran: false, changed: 0 };
  const today = localDate(now, b.timeZone);
  const claimed = await db()
    .insert(jobRun)
    .values({ businessId: b.id, name: 'estimate', localDate: today })
    .onConflictDoNothing()
    .returning({ id: jobRun.id });
  if (claimed.length === 0) return { ran: false, changed: 0 };

  const products = await db()
    .select()
    .from(product)
    .where(and(isNull(product.deletedAt), eq(product.businessId, b.id)));
  let changed = 0;
  for (const p of products) {
    const after = max(sub(dec(p.onHand), dec(p.dailyUse)), ZERO);
    if (after === dec(p.onHand)) continue;
    await db().transaction(async (tx) => {
      await applyStockChange(
        { productId: p.id, kind: 'estimate', quantityAfter: toStr(after), occurredAt: now },
        tx,
      );
      await reevaluateProduct(tx, p.id);
    });
    changed++;
  }
  return { ran: true, changed };
}

/** Same claim mechanism for other once-a-day housekeeping. */
export async function claimDaily(
  businessId: string,
  name: string,
  now: Date,
  timeZone: string,
): Promise<boolean> {
  const rows = await db()
    .insert(jobRun)
    .values({ businessId, name, localDate: localDate(now, timeZone) })
    .onConflictDoNothing()
    .returning({ id: jobRun.id });
  return rows.length > 0;
}
