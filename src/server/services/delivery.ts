import { desc, eq } from 'drizzle-orm';
import { sendFailureAlert } from '../alerts';
import { db } from '../db/client';
import { order, sendAttempt, supplier } from '../db/schema';
import { withBusiness } from '../tenant';

export type DeliveryStatus = 'queued' | 'delivered' | 'failed' | 'unknown';

const rank: Record<DeliveryStatus, number> = { unknown: 0, queued: 1, delivered: 2, failed: 2 };

/**
 * Records a delivery status for one send attempt (FR-015): from the channel right after sending,
 * or later from a provider webhook. The order shows the status of its latest attempt. A new
 * failure alerts the owner once (FR-034). Statuses never move backwards (delivered stays).
 */
export async function applyDeliveryStatus(
  where: { attemptId: string } | { providerMessageId: string },
  status: DeliveryStatus,
  details: { providerMessageId?: string | null; error?: string | null } = {},
): Promise<{ updated: boolean }> {
  const result = await db().transaction(async (tx) => {
    const [attempt] = await tx
      .select()
      .from(sendAttempt)
      .where(
        'attemptId' in where
          ? eq(sendAttempt.id, where.attemptId)
          : eq(sendAttempt.providerMessageId, where.providerMessageId),
      )
      .for('update');
    if (!attempt) return null;
    const current = attempt.status as DeliveryStatus;
    if (rank[status] < rank[current] && current !== 'unknown')
      return { attempt, changed: false, newlyFailed: false };
    await tx
      .update(sendAttempt)
      .set({
        status,
        ...(details.providerMessageId !== undefined
          ? { providerMessageId: details.providerMessageId }
          : {}),
        ...(details.error !== undefined ? { error: details.error } : {}),
      })
      .where(eq(sendAttempt.id, attempt.id));
    const [latest] = await tx
      .select({ id: sendAttempt.id })
      .from(sendAttempt)
      .where(eq(sendAttempt.orderId, attempt.orderId))
      .orderBy(desc(sendAttempt.createdAt))
      .limit(1);
    if (latest?.id === attempt.id) {
      await tx.update(order).set({ deliveryStatus: status }).where(eq(order.id, attempt.orderId));
    }
    return {
      attempt,
      changed: true,
      newlyFailed: status === 'failed' && current !== 'failed' && latest?.id === attempt.id,
    };
  });
  if (!result) return { updated: false };
  if (result.newlyFailed) {
    const [row] = await db()
      .select({ name: supplier.name, businessId: order.businessId })
      .from(order)
      .innerJoin(supplier, eq(supplier.id, order.supplierId))
      .where(eq(order.id, result.attempt.orderId));
    try {
      if (row)
        await withBusiness(row.businessId, () =>
          sendFailureAlert(result.attempt.orderId, row.name),
        );
    } catch (err) {
      console.error('failure alert could not be sent', err);
    }
  }
  return { updated: result.changed };
}
