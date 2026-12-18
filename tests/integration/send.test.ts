import { eq } from 'drizzle-orm';
import nodemailer from 'nodemailer';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PATCH as editLine } from '@/app/api/orders/[id]/lines/[lineId]/route';
import { GET as getOrderRoute } from '@/app/api/orders/[id]/route';
import { POST as sendRoute } from '@/app/api/orders/[id]/send/route';
import { updateBusiness } from '@/server/business';
import { setEmailTransport } from '@/server/channels/email';
import { db } from '@/server/db/client';
import {
  idempotencyKey,
  order,
  orderLine,
  product,
  sendAttempt,
  stockMovement,
  supplier,
} from '@/server/db/schema';
import { createProduct } from '@/server/services/products';
import { createSupplier } from '@/server/services/suppliers';
import { completeSetup, request, setupTestDatabase, unlockedCookie, withParams } from './setup';

setupTestDatabase();

interface Mail {
  to: { address: string }[];
  subject: string;
  text: string;
  replyTo?: { address: string }[];
}
const outbox: Mail[] = [];

beforeAll(() => {
  const t = nodemailer.createTransport({ jsonTransport: true });
  const original = t.sendMail.bind(t);
  t.sendMail = (async (mail: Parameters<typeof original>[0]) => {
    const info = await original(mail);
    outbox.push(JSON.parse((info as unknown as { message: string }).message));
    return info;
  }) as typeof t.sendMail;
  setEmailTransport(t);
});
afterAll(() => setEmailTransport(undefined));

let cookie = '';
beforeEach(async () => {
  outbox.length = 0;
  for (const table of [
    idempotencyKey,
    sendAttempt,
    stockMovement,
    orderLine,
    order,
    product,
    supplier,
  ])
    await db().delete(table);
  await completeSetup({
    name: 'Café Linde',
    contactPerson: 'Mara',
    deliveryAddress: 'Lindenstraße 1, 10969 Berlin',
    alertEmail: 'owner@linde.de',
  });
  cookie = await unlockedCookie();
});

async function draftWithLine(
  opts: { language?: 'de' | 'en'; channel?: 'email' | 'whatsapp'; quantity?: string } = {},
) {
  const s = await createSupplier({
    name: 'Molkerei Berg',
    channel: opts.channel ?? 'email',
    email: 'bestellung@berg.de',
    whatsapp: opts.channel === 'whatsapp' ? '+4915112345678' : null,
    business_whatsapp: '+493012345678',
    language: opts.language ?? 'de',
    usual_delivery: opts.language === 'en' ? 'Next day, 7am' : 'Nächster Tag, 7 Uhr',
  });
  await createProduct({
    name: 'Hafermilch',
    unit: 'L',
    supplier_id: s.id,
    on_hand: '2',
    daily_use: '4',
    min_stock: '10',
    max_order: opts.quantity ?? '1.5',
  });
  const [o] = await db().select().from(order).where(eq(order.supplierId, s.id));
  return o!;
}

const send = (id: string, key: string | null, query = '') =>
  sendRoute(
    request('POST', `/api/orders/${id}/send${query}`, {
      cookie,
      headers: key ? { 'idempotency-key': key } : {},
    }),
    withParams({ id }),
  );

describe('POST /orders/:id/send', () => {
  it('AC4: sends exactly one email with the documented German text, then the order is Sent and locked', async () => {
    const o = await draftWithLine();
    const res = await send(o.id, 'key-1');
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.order).toMatchObject({
      status: 'sent',
      sent_via: 'email',
      message_locale: 'de',
      delivery_status: 'queued',
    });
    expect(outbox).toHaveLength(1);
    const today = new Intl.DateTimeFormat('de-DE', {
      timeZone: 'Europe/Berlin',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).format(new Date());
    expect(outbox[0]).toMatchObject({
      to: [{ address: 'bestellung@berg.de' }],
      replyTo: [{ address: 'owner@linde.de' }],
      subject: `Bestellung von Café Linde – ${today}`,
      text: 'Hallo Molkerei Berg, Bestellung von Café Linde zur Lieferung Nächster Tag, 7 Uhr:\n• Hafermilch – 1,5 L\nLieferadresse: Lindenstraße 1, 10969 Berlin\nDanke, Mara',
    });
    const [stored] = await db().select().from(order).where(eq(order.id, o.id));
    expect(stored!.messageBody).toBe(outbox[0]!.text);
    const attempts = await db().select().from(sendAttempt).where(eq(sendAttempt.orderId, o.id));
    expect(attempts).toHaveLength(1);
    expect(attempts[0]).toMatchObject({
      channel: 'email',
      status: 'queued',
      body: outbox[0]!.text,
    });
    expect(attempts[0]!.recipientEnc.includes(Buffer.from('bestellung@berg.de'))).toBe(false);

    const [line] = await db().select().from(orderLine).where(eq(orderLine.orderId, o.id));
    const edit = await editLine(
      request('PATCH', `/api/orders/${o.id}/lines/${line!.id}`, {
        cookie,
        body: { quantity: '3' },
      }),
      withParams({ id: o.id, lineId: line!.id }),
    );
    expect(edit.status).toBe(409);
  });

  it('renders an English order for an English supplier while the app is German', async () => {
    const o = await draftWithLine({ language: 'en' });
    await send(o.id, 'key-en');
    expect(outbox[0]!.text).toBe(
      'Hi Molkerei Berg, order from Café Linde for delivery Next day, 7am:\n• Hafermilch – 1.5 L\nDeliver to: Lindenstraße 1, 10969 Berlin\nThanks, Mara',
    );
    expect(outbox[0]!.subject).toMatch(/^Order from Café Linde – \d{2}\/\d{2}\/\d{4}$/);
  });

  it('a repeated request with the same key sends nothing new and answers the same', async () => {
    const o = await draftWithLine();
    const first = await (await send(o.id, 'same')).json();
    const again = await send(o.id, 'same');
    expect(again.status).toBe(200);
    expect((await again.json()).order.status).toBe(first.order.status);
    expect(outbox).toHaveLength(1);
    expect(await db().select().from(sendAttempt)).toHaveLength(1);
  });

  it('a double submit with two keys at once sends one message; the other gets 409', async () => {
    const o = await draftWithLine();
    const [a, b] = await Promise.all([send(o.id, 'tap-1'), send(o.id, 'tap-2')]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    expect(outbox).toHaveLength(1);
  });

  it('two concurrent requests with the same key send one message', async () => {
    const o = await draftWithLine();
    const [a, b] = await Promise.all([send(o.id, 'dup'), send(o.id, 'dup')]);
    expect([a.status, b.status]).toEqual([200, 200]);
    expect(outbox).toHaveLength(1);
  });

  it('needs an Idempotency-Key', async () => {
    const o = await draftWithLine();
    const res = await send(o.id, null);
    expect(res.status).toBe(400);
    expect((await res.json()).error.code).toBe('idempotency_key_required');
  });

  it('409 when setup is not complete, or nothing is left to send', async () => {
    const o = await draftWithLine();
    await updateBusiness({ setupCompletedAt: null });
    let res = await send(o.id, 'k-setup');
    expect(res.status).toBe(409);
    expect((await res.json()).error.code).toBe('setup_incomplete');
    await updateBusiness({ setupCompletedAt: new Date() });
    await db().update(orderLine).set({ removed: true });
    res = await send(o.id, 'k-empty');
    expect((await res.json()).error.code).toBe('nothing_to_send');
    expect(outbox).toHaveLength(0);
  });

  it('WhatsApp supplier: returns the wa.me link, records delivery as unknown', async () => {
    const o = await draftWithLine({ channel: 'whatsapp' });
    const body = await (await send(o.id, 'wa')).json();
    expect(body.open_url).toMatch(/^https:\/\/wa\.me\/4915112345678\?text=Hallo%20Molkerei%20Berg/);
    expect(body.order).toMatchObject({
      status: 'sent',
      sent_via: 'whatsapp_link',
      delivery_status: 'unknown',
    });
    expect(outbox).toHaveLength(0);
    const replay = await (await send(o.id, 'wa')).json();
    expect(replay.open_url).toBe(body.open_url);
  });

  it('send another way: channel_override=email for a WhatsApp supplier with an email', async () => {
    const o = await draftWithLine({ channel: 'whatsapp' });
    const body = await (await send(o.id, 'other', '?channel_override=email')).json();
    expect(body.order.sent_via).toBe('email');
    expect(outbox).toHaveLength(1);
  });

  it('GET /orders/:id previews the message in the supplier language', async () => {
    const o = await draftWithLine({ language: 'en' });
    const body = await (
      await getOrderRoute(
        request('GET', `/api/orders/${o.id}`, { cookie }),
        withParams({ id: o.id }),
      )
    ).json();
    expect(body.message_locale).toBe('en');
    expect(body.message_preview).toContain('• Hafermilch – 1.5 L');
    expect(body.recipient).toBe('bestellung@berg.de');
  });
});
