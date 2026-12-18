import { eq } from 'drizzle-orm';
import nodemailer from 'nodemailer';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { POST as retryRoute } from '@/app/api/orders/[id]/send/retry/route';
import { POST as sendRoute } from '@/app/api/orders/[id]/send/route';
import { POST as emailHook } from '@/app/api/webhooks/email/route';
import { setEmailTransport } from '@/server/channels/email';
import { resetEnvCache } from '@/server/env';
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
import { setPushSender } from '@/server/push';
import { createProduct } from '@/server/services/products';
import { createSupplier } from '@/server/services/suppliers';
import { sign } from '@/server/webhooks';
import {
  completeSetup,
  noParams,
  request,
  setupTestDatabase,
  unlockedCookie,
  withParams,
} from './setup';

setupTestDatabase();

const SECRET = 'whsec_test';
interface Mail {
  to: { address: string }[];
  subject: string;
  text: string;
}
const outbox: Mail[] = [];
let failNext = false;

beforeAll(() => {
  process.env.EMAIL_WEBHOOK_SECRET = SECRET;
  resetEnvCache();
  const t = nodemailer.createTransport({ jsonTransport: true });
  const original = t.sendMail.bind(t);
  t.sendMail = (async (mail: Parameters<typeof original>[0]) => {
    if (failNext) {
      failNext = false;
      throw new Error('550 mailbox unavailable');
    }
    const info = await original(mail);
    outbox.push(JSON.parse((info as unknown as { message: string }).message));
    return info;
  }) as typeof t.sendMail;
  setEmailTransport(t);
  setPushSender(null);
});
afterAll(() => {
  setEmailTransport(undefined);
  setPushSender(undefined);
  delete process.env.EMAIL_WEBHOOK_SECRET;
  resetEnvCache();
});

let cookie = '';
let orderId = '';
beforeEach(async () => {
  outbox.length = 0;
  for (const t of [idempotencyKey, sendAttempt, stockMovement, orderLine, order, product, supplier])
    await db().delete(t);
  await completeSetup({ alertEmail: 'owner@linde.de', locale: 'de' });
  cookie = await unlockedCookie();
  const s = await createSupplier({
    name: 'Molkerei Berg',
    channel: 'email',
    email: 'm@berg.de',
    whatsapp: '+4915112345678',
    business_whatsapp: '+493012345678',
  });
  await createProduct({
    name: 'Hafermilch',
    unit: 'L',
    supplier_id: s.id,
    on_hand: '2',
    daily_use: '4',
    min_stock: '10',
    max_order: '20',
  });
  orderId = (await db().select().from(order))[0]!.id;
});

const send = () =>
  sendRoute(
    request('POST', `/api/orders/${orderId}/send`, {
      cookie,
      headers: { 'idempotency-key': `k-${Math.random()}` },
    }),
    withParams({ id: orderId }),
  );
const hook = (body: unknown, secret = SECRET) => {
  const raw = JSON.stringify(body);
  return emailHook(
    request('POST', '/api/webhooks/email', {
      headers: { 'x-pantry-signature': sign(secret, raw), 'content-type': 'application/json' },
      body,
    }),
    noParams,
  );
};
const attempts = () => db().select().from(sendAttempt).where(eq(sendAttempt.orderId, orderId));
const orderRow = async () => (await db().select().from(order).where(eq(order.id, orderId)))[0]!;

describe('email webhook (T083)', () => {
  it('rejects unsigned or wrongly signed events, without an unlock', async () => {
    const raw = JSON.stringify({ message_id: 'x', event: 'delivered' });
    const unsigned = await emailHook(
      request('POST', '/api/webhooks/email', { body: JSON.parse(raw) }),
      noParams,
    );
    expect(unsigned.status).toBe(401);
    expect((await hook({ message_id: 'x', event: 'delivered' }, 'wrong')).status).toBe(401);
  });

  it('marks the attempt and the order delivered', async () => {
    await send();
    const [a] = await attempts();
    expect((await hook({ message_id: a!.providerMessageId, event: 'delivered' })).status).toBe(204);
    expect((await attempts())[0]!.status).toBe('delivered');
    expect((await orderRow()).deliveryStatus).toBe('delivered');
  });

  it('a bounce marks it failed and alerts the owner once, in German', async () => {
    await send();
    const [a] = await attempts();
    await hook({ message_id: a!.providerMessageId, event: 'bounced', error: '550 no such user' });
    await hook({ message_id: a!.providerMessageId, event: 'bounced' });
    expect((await orderRow()).deliveryStatus).toBe('failed');
    const alerts = outbox.filter((m) => m.to[0]!.address === 'owner@linde.de');
    expect(alerts).toHaveLength(1);
    expect(alerts[0]!.subject).toBe('Bestellung an Molkerei Berg nicht zugestellt');
    expect(alerts[0]!.text).toContain(`/orders/${orderId}`);
  });

  it('a failure reported by SMTP at send time also alerts', async () => {
    failNext = true;
    await send();
    expect((await orderRow()).deliveryStatus).toBe('failed');
    expect(outbox.some((m) => m.subject === 'Bestellung an Molkerei Berg nicht zugestellt')).toBe(
      true,
    );
  });
});

describe('retry and send another way (T084)', () => {
  it('only after a failure', async () => {
    await send();
    const res = await retryRoute(
      request('POST', `/api/orders/${orderId}/send/retry`, { cookie }),
      withParams({ id: orderId }),
    );
    expect(res.status).toBe(409);
    expect((await res.json()).error.code).toBe('not_failed');
  });

  it('Retry sends the same message again as a new attempt', async () => {
    failNext = true;
    await send();
    outbox.length = 0;
    const res = await retryRoute(
      request('POST', `/api/orders/${orderId}/send/retry`, { cookie }),
      withParams({ id: orderId }),
    );
    expect(res.status).toBe(202);
    const sent = outbox.filter((m) => m.to[0]!.address === 'm@berg.de');
    expect(sent).toHaveLength(1);
    expect(sent[0]!.text).toBe((await orderRow()).messageBody);
    expect((await attempts()).map((a) => a.status).sort()).toEqual(['failed', 'queued']);
    expect((await orderRow()).deliveryStatus).toBe('queued');
  });

  it('Send another way: WhatsApp link with the same message', async () => {
    failNext = true;
    await send();
    const res = await retryRoute(
      request('POST', `/api/orders/${orderId}/send/retry?channel_override=whatsapp`, { cookie }),
      withParams({ id: orderId }),
    );
    const body = await res.json();
    expect(body.open_url).toMatch(/^https:\/\/wa\.me\/4915112345678\?text=Hallo%20Molkerei%20Berg/);
    expect(body.order).toMatchObject({ sent_via: 'whatsapp_link', delivery_status: 'unknown' });
  });
});
