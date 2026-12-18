import nodemailer from 'nodemailer';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { GET as briefRoute } from '@/app/api/brief/today/route';
import { POST as subscribe } from '@/app/api/push/subscriptions/route';
import { sendFailureAlert, setWhatsappAlertSender } from '@/server/alerts';
import { updateBusiness } from '@/server/business';
import { setEmailTransport } from '@/server/channels/email';
import { encryptField } from '@/server/crypto/fields';
import { db } from '@/server/db/client';
import {
  brief,
  jobRun,
  order,
  orderLine,
  product,
  pushSubscription,
  stockMovement,
  supplier,
} from '@/server/db/schema';
import { setPushSender } from '@/server/push';
import { runBriefTick } from '@/server/services/brief';
import { runNightlyEstimate } from '@/server/services/estimate';
import { createProduct } from '@/server/services/products';
import { createSupplier } from '@/server/services/suppliers';
import { completeSetup, noParams, request, setupTestDatabase, unlockedCookie } from './setup';

setupTestDatabase();

interface Mail {
  to: { address: string }[];
  subject: string;
  text: string;
}
const outbox: Mail[] = [];
const pushes: { endpoint: string; payload: { title: string; body: string; url: string } }[] = [];

beforeAll(() => {
  const t = nodemailer.createTransport({ jsonTransport: true });
  const original = t.sendMail.bind(t);
  t.sendMail = (async (mail: Parameters<typeof original>[0]) => {
    const info = await original(mail);
    outbox.push(JSON.parse((info as unknown as { message: string }).message));
    return info;
  }) as typeof t.sendMail;
  setEmailTransport(t);
  setPushSender(async (target, payload) => {
    if (target.endpoint.includes('gone'))
      throw Object.assign(new Error('gone'), { statusCode: 410 });
    pushes.push({ endpoint: target.endpoint, payload: JSON.parse(payload) });
  });
});
afterAll(() => {
  setEmailTransport(undefined);
  setPushSender(undefined);
  setWhatsappAlertSender(null);
});

let cookie = '';
beforeEach(async () => {
  outbox.length = 0;
  pushes.length = 0;
  for (const t of [
    brief,
    jobRun,
    stockMovement,
    orderLine,
    order,
    product,
    supplier,
    pushSubscription,
  ])
    await db().delete(t);
  await completeSetup({
    timeZone: 'Europe/Berlin',
    briefTime: '06:15',
    locale: 'de',
    alertChannel: 'email',
    alertEmail: 'owner@linde.de',
    whatsappEnc: null,
    nightlyEstimate: false,
  });
  cookie = await unlockedCookie();
  const s = await createSupplier({
    name: 'Molkerei Berg',
    channel: 'email',
    email: 'm@berg.de',
    cutoff: '15 Uhr',
  });
  await createProduct({
    name: 'Hafermilch',
    unit: 'L',
    supplier_id: s.id,
    on_hand: '4',
    daily_use: '4',
    min_stock: '10',
    max_order: '20',
  });
  await subscribe(
    request('POST', '/api/push/subscriptions', {
      cookie,
      body: { endpoint: 'https://push.example/abc', keys: { p256dh: 'k', auth: 'a' } },
    }),
    noParams,
  );
});

describe('brief tick timing', () => {
  it('waits for the local brief time in the business time zone', async () => {
    // 05:14 UTC = 06:14 in Berlin (CET): too early. 05:15 UTC = 06:15: build.
    expect(await runBriefTick(new Date('2026-11-06T05:14:00Z'))).toEqual({
      kind: 'skipped',
      reason: 'too_early',
    });
    const built = await runBriefTick(new Date('2026-11-06T05:15:00Z'));
    expect(built).toMatchObject({ kind: 'built', localDate: '2026-11-06' });
  });

  it('builds once per local date, however often it ticks', async () => {
    await runBriefTick(new Date('2026-11-06T05:20:00Z'));
    expect(await runBriefTick(new Date('2026-11-06T05:25:00Z'))).toEqual({
      kind: 'skipped',
      reason: 'already_built',
    });
    expect(await runBriefTick(new Date('2026-11-06T22:00:00Z'))).toEqual({
      kind: 'skipped',
      reason: 'already_built',
    });
    expect(await db().select().from(brief)).toHaveLength(1);
    // The next local day builds again.
    expect((await runBriefTick(new Date('2026-11-07T05:20:00Z'))).kind).toBe('built');
  });

  it('follows another time zone', async () => {
    await updateBusiness({ timeZone: 'America/New_York', briefTime: '07:00' });
    expect((await runBriefTick(new Date('2026-11-06T11:59:00Z'))).kind).toBe('skipped'); // 06:59 EST
    expect(await runBriefTick(new Date('2026-11-06T12:00:00Z'))).toMatchObject({
      kind: 'built',
      localDate: '2026-11-06',
    });
  });

  it('does nothing before setup is complete', async () => {
    await updateBusiness({ setupCompletedAt: null });
    expect(await runBriefTick(new Date('2026-11-06T09:00:00Z'))).toEqual({
      kind: 'skipped',
      reason: 'setup_incomplete',
    });
  });
});

describe('the brief stays in the app (FR-014)', () => {
  it('sends no email, WhatsApp message or push, however much is low', async () => {
    const sent: string[] = [];
    setWhatsappAlertSender(async (_b, alert) => void sent.push(alert.pushBody));
    await updateBusiness({ alertChannel: 'whatsapp', whatsappEnc: encryptField('+493012345678') });
    const r = await runBriefTick(new Date('2026-11-06T05:30:00Z'));
    expect(r.kind).toBe('built');
    expect(outbox).toHaveLength(0);
    expect(pushes).toHaveLength(0);
    expect(sent).toHaveLength(0);
    setWhatsappAlertSender(null);
    await updateBusiness({ alertChannel: 'email', whatsappEnc: null });
  });

  it('stores the snapshot summary in the business language at build time', async () => {
    await runBriefTick(new Date('2026-11-06T05:30:00Z'));
    const [row] = await db().select().from(brief);
    expect(row).toMatchObject({ locale: 'de', localDate: '2026-11-06' });
    expect(row!.summary).toContain('1 Artikel ist am Minimum.');
    await db().delete(brief);
    await updateBusiness({ locale: 'en' });
    await runBriefTick(new Date('2026-11-06T05:30:00Z'));
    const [en] = await db().select().from(brief);
    expect(en!.summary).toMatch(/^1 item is at minimum\./);
  });
});

describe('send-failure alerts still push, and drop subscriptions the push service reports gone', () => {
  it('pushes the failure and removes the gone endpoint', async () => {
    await subscribe(
      request('POST', '/api/push/subscriptions', {
        cookie,
        body: { endpoint: 'https://push.example/gone', keys: { p256dh: 'k', auth: 'a' } },
      }),
      noParams,
    );
    await sendFailureAlert('7d1c3f6e-0000-4000-8000-000000000001', 'Molkerei Berg');
    expect(outbox[0]!.to[0]!.address).toBe('owner@linde.de');
    expect(pushes.map((p) => p.endpoint)).toEqual(['https://push.example/abc']);
    const subs = await db().select().from(pushSubscription);
    expect(subs.map((s) => s.endpoint)).toEqual(['https://push.example/abc']);
  });
});

describe('GET /brief/today', () => {
  it('renders summary, reasons and lists in the current locale, also after a switch', async () => {
    await runBriefTick(new Date());
    let body = await (
      await briefRoute(request('GET', '/api/brief/today', { cookie }), noParams)
    ).json();
    expect(body.summary).toMatch(/^1 Artikel ist am Minimum\./);
    expect(body.at_minimum[0]).toMatchObject({
      name: 'Hafermilch',
      reason_text: '4 L da, Minimum 10 L',
      state_text: 'Auf der Bestellung',
    });
    expect(body.ready[0]).toMatchObject({ supplier_name: 'Molkerei Berg', line_count: 1 });
    await updateBusiness({ locale: 'en' });
    body = await (
      await briefRoute(request('GET', '/api/brief/today', { cookie }), noParams)
    ).json();
    expect(body.summary).toMatch(/^1 item is at minimum\./);
    expect(body.at_minimum[0].reason_text).toBe('4 L left, minimum 10 L');
    expect(body.nothing_to_order).toBe(false);
  });

  it('says there is nothing to order only when nothing is low and nothing is ready', async () => {
    await db().delete(orderLine);
    await db().delete(order);
    await db().update(product).set({ onHand: '50' });
    const body = await (
      await briefRoute(request('GET', '/api/brief/today', { cookie }), noParams)
    ).json();
    expect(body).toMatchObject({ nothing_to_order: true, at_minimum: [], ready: [] });
  });
});

describe('nightly estimate', () => {
  it('is off by default', async () => {
    expect(await runNightlyEstimate(new Date('2026-11-06T23:45:00Z'))).toEqual({
      ran: false,
      changed: 0,
    });
  });

  it('after 00:30 local, lowers every product by daily use, even one counted yesterday, once', async () => {
    await updateBusiness({ nightlyEstimate: true });
    await db()
      .update(product)
      .set({ onHand: '30', lastCountedAt: new Date('2026-11-06T12:00:00Z') });
    expect((await runNightlyEstimate(new Date('2026-11-06T23:20:00Z'))).ran).toBe(false); // 00:20 Berlin
    expect(await runNightlyEstimate(new Date('2026-11-06T23:35:00Z'))).toEqual({
      ran: true,
      changed: 1,
    });
    expect(await runNightlyEstimate(new Date('2026-11-06T23:50:00Z'))).toEqual({
      ran: false,
      changed: 0,
    });
    const [p] = await db().select().from(product);
    expect(p!.onHand).toBe('26.000');
    const moves = await db().select().from(stockMovement);
    expect(moves.some((m) => m.kind === 'estimate' && m.quantityAfter === '26.000')).toBe(true);
  });
});
