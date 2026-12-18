import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { POST as sendRoute } from '@/app/api/orders/[id]/send/route';
import { GET as verify, POST as hook } from '@/app/api/webhooks/whatsapp/route';
import { setGraphFetch, templateText } from '@/server/channels/whatsapp-cloud';
import { encryptField } from '@/server/crypto/fields';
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

const calls: { url: string; body: Record<string, unknown> }[] = [];
beforeAll(() => {
  process.env.WHATSAPP_TOKEN = 'tok';
  process.env.WHATSAPP_APP_SECRET = 'app-secret';
  process.env.WHATSAPP_VERIFY_TOKEN = 'verify-me';
  resetEnvCache();
  setPushSender(null);
  setGraphFetch(async (url, init) => {
    calls.push({ url: String(url), body: JSON.parse(String(init?.body)) });
    return new Response(JSON.stringify({ messages: [{ id: `wamid.${calls.length}` }] }), {
      status: 200,
    });
  });
});
afterAll(() => {
  for (const k of ['WHATSAPP_TOKEN', 'WHATSAPP_APP_SECRET', 'WHATSAPP_VERIFY_TOKEN'])
    delete process.env[k];
  resetEnvCache();
  setGraphFetch(undefined);
  setPushSender(undefined);
});

let cookie = '';
let orderId = '';
beforeEach(async () => {
  calls.length = 0;
  for (const t of [idempotencyKey, sendAttempt, stockMovement, orderLine, order, product, supplier])
    await db().delete(t);
  await completeSetup({
    whatsappEnc: encryptField('+493012345678'),
    whatsappCloud: { phoneNumberId: 'PN1', templates: { supplier_order: { de: 'approved' } } },
  });
  cookie = await unlockedCookie();
});

async function draftFor(language: 'de' | 'en') {
  const s = await createSupplier({
    name: 'Gemüse Kurt',
    channel: 'whatsapp',
    whatsapp: '+4915112345678',
    language,
    usual_delivery: 'Morgen',
  });
  await createProduct({
    name: 'Tomaten',
    unit: 'kg',
    supplier_id: s.id,
    on_hand: '1',
    daily_use: '2',
    min_stock: '4',
    max_order: '2.5',
  });
  orderId = (await db().select().from(order).where(eq(order.supplierId, s.id)))[0]!.id;
}
const send = () =>
  sendRoute(
    request('POST', `/api/orders/${orderId}/send`, {
      cookie,
      headers: { 'idempotency-key': `k-${Math.random()}` },
    }),
    withParams({ id: orderId }),
  );

describe('WhatsApp Cloud API (T086)', () => {
  it('sends the supplier_order template in the supplier language when approved', async () => {
    await draftFor('de');
    const body = await (await send()).json();
    expect(body.open_url).toBeUndefined();
    expect(body.order).toMatchObject({ sent_via: 'whatsapp_cloud', delivery_status: 'queued' });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toMatch(/graph\.facebook\.com\/v\d+\.\d+\/PN1\/messages$/);
    expect(calls[0]!.body).toMatchObject({
      to: '4915112345678',
      type: 'template',
      template: {
        name: 'supplier_order_de',
        language: { code: 'de' },
        components: [
          {
            type: 'body',
            parameters: [
              { type: 'text', text: 'Gemüse Kurt' },
              { type: 'text', text: 'Café Linde' },
              { type: 'text', text: 'Morgen' },
              { type: 'text', text: '2,5 kg Tomaten' },
              { type: 'text', text: 'Lindenstraße 1, 10969 Berlin' },
              { type: 'text', text: 'Mara' },
            ],
          },
        ],
      },
    });
    const [a] = await db().select().from(sendAttempt);
    expect(a).toMatchObject({ channel: 'whatsapp_cloud', providerMessageId: 'wamid.1' });
  });

  it('falls back to the deep link when the language template is not approved', async () => {
    await draftFor('en');
    const body = await (await send()).json();
    expect(body.order.sent_via).toBe('whatsapp_link');
    expect(body.open_url).toMatch(/^https:\/\/wa\.me\//);
    expect(calls).toHaveLength(0);
  });

  it('strips line breaks from template parameters', () => {
    expect(templateText('Lindenstraße 1\n10969 Berlin\t ')).toBe('Lindenstraße 1 10969 Berlin');
  });
});

describe('WhatsApp webhook', () => {
  it('answers the verification challenge only with the right token', async () => {
    const ok = await verify(
      request(
        'GET',
        '/api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=verify-me&hub.challenge=42',
      ),
      noParams,
    );
    expect(ok.status).toBe(200);
    expect(await ok.text()).toBe('42');
    const bad = await verify(
      request(
        'GET',
        '/api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=nope&hub.challenge=42',
      ),
      noParams,
    );
    expect(bad.status).toBe(403);
  });

  it('updates delivery status from signed status events', async () => {
    await draftFor('de');
    await send();
    const post = (body: unknown, secret = 'app-secret') => {
      const raw = JSON.stringify(body);
      return hook(
        request('POST', '/api/webhooks/whatsapp', {
          body,
          headers: { 'x-hub-signature-256': `sha256=${sign(secret, raw)}` },
        }),
        noParams,
      );
    };
    const event = (status: string) => ({
      entry: [{ changes: [{ value: { statuses: [{ id: 'wamid.1', status }] } }] }],
    });
    expect((await post(event('delivered'), 'wrong')).status).toBe(401);
    expect((await post(event('delivered'))).status).toBe(204);
    expect((await db().select().from(order).where(eq(order.id, orderId)))[0]!.deliveryStatus).toBe(
      'delivered',
    );
    await post(event('sent'));
    expect((await db().select().from(order).where(eq(order.id, orderId)))[0]!.deliveryStatus).toBe(
      'delivered',
    );
  });

  it('a failed status marks the order failed', async () => {
    await draftFor('de');
    await send();
    const raw = JSON.stringify({
      entry: [
        {
          changes: [
            {
              value: {
                statuses: [
                  { id: 'wamid.1', status: 'failed', errors: [{ title: 'Re-engagement message' }] },
                ],
              },
            },
          ],
        },
      ],
    });
    await hook(
      request('POST', '/api/webhooks/whatsapp', {
        body: JSON.parse(raw),
        headers: { 'x-hub-signature-256': `sha256=${sign('app-secret', raw)}` },
      }),
      noParams,
    );
    const [o] = await db().select().from(order).where(eq(order.id, orderId));
    expect(o!.deliveryStatus).toBe('failed');
    const [a] = await db().select().from(sendAttempt);
    expect(a!.error).toBe('Re-engagement message');
  });
});
