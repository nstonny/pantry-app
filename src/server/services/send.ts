import { createHash } from 'node:crypto';
import { and, eq, gt } from 'drizzle-orm';
import { checkSend, renderOrderMessage, renderOrderSubject } from '@/domain/message';
import { norm } from '@/domain/decimal';
import { formatDate, formatQuantity } from '@/i18n/format';
import { getBusiness, type Business } from '../business';
import { emailChannel } from '../channels/email';
import type { Channel, ChannelKind, SendResult } from '../channels/types';
import { whatsappCloudChannel, whatsappKindFor } from '../channels/whatsapp-cloud';
import { whatsappLink, whatsappLinkChannel } from '../channels/whatsapp-link';
import { decryptOptional, encryptField } from '../crypto/fields';
import { db, type DbOrTx } from '../db/client';
import { idempotencyKey, order, orderLine, product, sendAttempt, supplier } from '../db/schema';
import { ApiError } from '../http';
import { getTranslator } from '../messages/translator';
import { applyDeliveryStatus } from './delivery';
import { getOrder, getOrderRow, type OrderView } from './orders';

type SupplierRow = typeof supplier.$inferSelect;

const IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000;

/** Channels by kind; replaceable in tests. The Cloud API channel joins in T086. */
const channels: Record<ChannelKind, Channel | undefined> = {
  email: emailChannel,
  whatsapp_link: whatsappLinkChannel,
  whatsapp_cloud: undefined,
};
export function setChannel(kind: ChannelKind, channel: Channel | undefined) {
  channels[kind] = channel;
}

/** Lines of an order as the message renderer needs them. */
async function messageLines(tx: DbOrTx, orderId: string) {
  const rows = await tx
    .select({ l: orderLine, p: product })
    .from(orderLine)
    .innerJoin(product, eq(product.id, orderLine.productId))
    .where(eq(orderLine.orderId, orderId))
    .orderBy(orderLine.createdAt, product.name);
  return rows.map(({ l, p }) => ({
    quantity: norm(l.quantity),
    unit: p.unit,
    product: p.name,
    code: p.code,
    removed: l.removed,
  }));
}

/** The supplier message in the supplier's order language (FR-009, FR-025). */
export async function renderForSupplier(
  tx: DbOrTx,
  orderId: string,
  s: SupplierRow,
  b: Business,
): Promise<string> {
  const locale = s.language;
  return renderOrderMessage(
    {
      supplierName: s.name,
      businessName: b.name,
      usualDelivery: s.usualDelivery,
      deliveryAddress: b.deliveryAddress,
      contactPerson: b.contactPerson,
      lines: await messageLines(tx, orderId),
    },
    { t: getTranslator(locale), formatQuantity: (q) => formatQuantity(locale, q) },
  );
}

/**
 * Cloud API template parameters: supplier, business, usual delivery, items (one line, joined with
 * " • "), delivery address, contact person. Quantities in the supplier's language.
 */
async function templateParamsFor(
  tx: DbOrTx,
  orderId: string,
  s: SupplierRow,
  b: Business,
): Promise<string[]> {
  const items = (await messageLines(tx, orderId))
    .filter((l) => !l.removed && Number(l.quantity) > 0)
    .map((l) => `${formatQuantity(s.language, l.quantity)} ${l.unit} ${l.product}`)
    .join(' • ');
  return [s.name, b.name, s.usualDelivery, items, b.deliveryAddress, b.contactPerson];
}

export interface OrderDetail extends OrderView {
  /** Draft: what Send would send now. Sent: the exact message sent. */
  message_preview: string;
  recipient: string | null;
  supplier_language: 'de' | 'en';
}

export async function getOrderDetail(id: string): Promise<OrderDetail> {
  const o = await getOrder(id);
  const [s] = await db().select().from(supplier).where(eq(supplier.id, o.supplier_id));
  const b = await getBusiness();
  const preview =
    o.status === 'draft' ? await renderForSupplier(db(), o.id, s!, b) : (o.message_body ?? '');
  return {
    ...o,
    message_preview: preview,
    message_locale: o.status === 'draft' ? s!.language : o.message_locale,
    recipient:
      o.status === 'draft'
        ? s!.channel === 'email'
          ? decryptOptional(s!.emailEnc)
          : decryptOptional(s!.whatsappEnc)
        : decryptOptional((await getOrderRow(o.id)).sentToEnc),
    supplier_language: s!.language,
  };
}

export interface SendResponse {
  order: OrderDetail;
  open_url?: string;
}

function requestHash(orderId: string, channelOverride: string | null) {
  return createHash('sha256')
    .update(`${orderId}|${channelOverride ?? ''}`)
    .digest('hex');
}

/**
 * POST /orders/:id/send (FR-010, research §6). Idempotent per key: the key row is inserted first,
 * so a concurrent repeat waits for the first request and then gets its stored response. The order
 * row is locked, checked (rule 8 and setup), rendered, snapshotted as Sent and a send_attempt
 * stored in one transaction. Delivery runs after commit.
 */
export async function sendOrder(
  orderId: string,
  key: string | null,
  channelOverride: 'email' | 'whatsapp' | null,
): Promise<SendResponse> {
  if (!key || key.length > 200) throw new ApiError(400, 'idempotency_key_required');
  const hash = requestHash(orderId, channelOverride);
  const now = new Date();

  const outcome = await db().transaction(async (tx) => {
    const inserted = await tx
      .insert(idempotencyKey)
      .values({
        key,
        requestHash: hash,
        response: {},
        expiresAt: new Date(now.getTime() + IDEMPOTENCY_TTL_MS),
      })
      .onConflictDoNothing()
      .returning({ id: idempotencyKey.id });
    if (inserted.length === 0) {
      const [prev] = await tx
        .select()
        .from(idempotencyKey)
        .where(and(eq(idempotencyKey.key, key), gt(idempotencyKey.expiresAt, now)));
      if (!prev) throw new ApiError(409, 'idempotency_key_reused');
      if (prev.requestHash !== hash) throw new ApiError(422, 'idempotency_key_reused');
      return { kind: 'replay' as const, openUrl: (prev.response as { openUrl?: string }).openUrl };
    }

    const o = await getOrderRow(orderId, tx, true);
    const b = await getBusiness(tx);
    const [s] = await tx.select().from(supplier).where(eq(supplier.id, o.supplierId));
    const lines = await messageLines(tx, o.id);
    const guard = checkSend({
      status: o.status,
      lines,
      setupComplete: b.setupCompletedAt !== null,
    });
    if (!guard.ok) throw new ApiError(409, guard.code);

    const via = channelOverride ?? s!.channel;
    const recipient =
      via === 'email' ? decryptOptional(s!.emailEnc) : decryptOptional(s!.whatsappEnc);
    if (!recipient) throw new ApiError(409, 'no_contact_for_channel');
    const kind: ChannelKind = via === 'email' ? 'email' : whatsappKindFor(b, s!.language);
    const locale = s!.language;
    const body = await renderForSupplier(tx, o.id, s!, b);
    const subject = renderOrderSubject(b.name, now, {
      t: getTranslator(locale),
      formatDate: (d) => formatDate(locale, d, b.timeZone),
    });

    const deliveryStatus = kind === 'email' ? 'queued' : 'unknown';
    await tx
      .update(order)
      .set({
        status: 'sent',
        sentAt: now,
        sentVia: kind,
        sentToEnc: encryptField(recipient),
        messageBody: body,
        messageLocale: locale,
        deliveryStatus,
      })
      .where(eq(order.id, o.id));
    const [attempt] = await tx
      .insert(sendAttempt)
      .values({
        orderId: o.id,
        channel: kind,
        recipientEnc: encryptField(recipient),
        body,
        status: deliveryStatus,
      })
      .returning({ id: sendAttempt.id });
    return {
      kind: 'fresh' as const,
      fresh: {
        attemptId: attempt!.id,
        kind,
        recipient,
        subject,
        body,
        locale,
        replyTo: b.alertEmail,
        orderId: o.id,
        business: b,
        templateParams: await templateParamsFor(tx, o.id, s!, b),
      },
    };
  });

  if (outcome.kind === 'replay') {
    // Same key and same request hash means the same order: answer like the first request.
    const detail = await getOrderDetail(orderId);
    const openUrl =
      outcome.openUrl ??
      (detail.sent_via === 'whatsapp_link' && detail.recipient
        ? whatsappLink(detail.recipient, detail.message_preview)
        : undefined);
    return { order: detail, ...(openUrl ? { open_url: openUrl } : {}) };
  }

  const f = outcome.fresh;
  const channel = f.kind === 'whatsapp_cloud' ? whatsappCloudChannel(f.business) : channels[f.kind];
  const result: SendResult = channel
    ? await channel.send({
        orderId: f.orderId,
        recipient: f.recipient,
        subject: f.subject,
        body: f.body,
        replyTo: f.replyTo,
        locale: f.locale,
        templateParams: f.templateParams,
      })
    : { status: 'failed', error: `channel ${f.kind} unavailable` };
  await recordResult(f.attemptId, f.orderId, result);
  const stored = { orderId: f.orderId, ...(result.openUrl ? { openUrl: result.openUrl } : {}) };
  await db().update(idempotencyKey).set({ response: stored }).where(eq(idempotencyKey.key, key));
  return {
    order: await getOrderDetail(f.orderId),
    ...(result.openUrl ? { open_url: result.openUrl } : {}),
  };
}

async function recordResult(attemptId: string, _orderId: string, result: SendResult) {
  await applyDeliveryStatus({ attemptId }, result.status, {
    providerMessageId: result.providerMessageId ?? null,
    error: result.error ?? null,
  });
}

/**
 * POST /orders/:id/send/retry (T084): after a failed delivery, send the same stored message again,
 * through the same channel or another way (channel_override). Each try is its own send attempt.
 */
export async function retrySend(
  orderId: string,
  channelOverride: 'email' | 'whatsapp' | null,
): Promise<SendResponse> {
  const prepared = await db().transaction(async (tx) => {
    const o = await getOrderRow(orderId, tx, true);
    if (o.status === 'draft') throw new ApiError(409, 'order_not_sent');
    if (o.deliveryStatus !== 'failed') throw new ApiError(409, 'not_failed');
    const [s] = await tx.select().from(supplier).where(eq(supplier.id, o.supplierId));
    const b = await getBusiness(tx);
    const via = channelOverride ?? (o.sentVia === 'email' ? 'email' : 'whatsapp');
    const recipient =
      via === 'email' ? decryptOptional(s!.emailEnc) : decryptOptional(s!.whatsappEnc);
    if (!recipient) throw new ApiError(409, 'no_contact_for_channel');
    const kind: ChannelKind =
      via === 'email'
        ? 'email'
        : o.sentVia === 'whatsapp_cloud' && !channelOverride
          ? 'whatsapp_cloud'
          : 'whatsapp_link';
    const locale = o.messageLocale ?? s!.language;
    const body = o.messageBody ?? '';
    const subject = renderOrderSubject(b.name, o.sentAt ?? new Date(), {
      t: getTranslator(locale),
      formatDate: (d) => formatDate(locale, d, b.timeZone),
    });
    const status = kind === 'whatsapp_link' ? 'unknown' : 'queued';
    const [attempt] = await tx
      .insert(sendAttempt)
      .values({ orderId: o.id, channel: kind, recipientEnc: encryptField(recipient), body, status })
      .returning({ id: sendAttempt.id });
    await tx
      .update(order)
      .set({ sentVia: kind, sentToEnc: encryptField(recipient), deliveryStatus: status })
      .where(eq(order.id, o.id));
    return {
      attemptId: attempt!.id,
      kind,
      recipient,
      subject,
      body,
      locale,
      replyTo: b.alertEmail,
      business: b,
      templateParams: await templateParamsFor(tx, o.id, s!, b),
    };
  });
  const channel =
    prepared.kind === 'whatsapp_cloud'
      ? whatsappCloudChannel(prepared.business)
      : channels[prepared.kind];
  const result: SendResult = channel
    ? await channel.send({
        orderId,
        recipient: prepared.recipient,
        subject: prepared.subject,
        body: prepared.body,
        replyTo: prepared.replyTo,
        locale: prepared.locale,
        templateParams: prepared.templateParams,
      })
    : { status: 'failed', error: `channel ${prepared.kind} unavailable` };
  await recordResult(prepared.attemptId, orderId, result);
  return {
    order: await getOrderDetail(orderId),
    ...(result.openUrl ? { open_url: result.openUrl } : {}),
  };
}
