import { beforeEach, describe, expect, it } from 'vitest';
import { GET as getSettings, PATCH as patchSettings } from '@/app/api/settings/route';
import { POST as complete } from '@/app/api/setup/complete/route';
import { getBusiness, updateBusiness } from '@/server/business';
import { db } from '@/server/db/client';
import { product, supplier } from '@/server/db/schema';
import { noParams, request, setupTestDatabase, unlockedCookie } from './setup';

setupTestDatabase();

const step1 = {
  business_name: 'Café Linde',
  locale: 'de',
  time_zone: 'Europe/Berlin',
  brief_time: '06:15',
  alert_channel: 'email',
  alert_email: 'owner@linde.de',
  contact_person: 'Mara Linde',
  delivery_address: 'Lindenstraße 1, 10969 Berlin',
};

let cookie = '';
beforeEach(async () => {
  await db().delete(product);
  await db().delete(supplier);
  await updateBusiness({
    name: '',
    alertEmail: null,
    whatsappEnc: null,
    contactPerson: '',
    deliveryAddress: '',
    alertChannel: 'email',
    setupCompletedAt: null,
    locale: 'de',
  });
  cookie = await unlockedCookie();
});

const post = (body: unknown) =>
  complete(request('POST', '/api/setup/complete', { cookie, body }), noParams);
const patch = (body: unknown) =>
  patchSettings(request('PATCH', '/api/settings', { cookie, body }), noParams);

describe('POST /setup/complete', () => {
  it('marks each missing required field', async () => {
    const res = await post({});
    expect(res.status).toBe(422);
    expect((await res.json()).error.fields).toEqual({
      business_name: 'required',
      alert_email: 'required',
      contact_person: 'required',
      delivery_address: 'required',
    });
    expect((await getBusiness()).setupCompletedAt).toBeNull();
  });

  it('defaults time zone and brief time, so a filled step 1 completes setup', async () => {
    const res = await post(step1);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({
      setup_completed: true,
      time_zone: 'Europe/Berlin',
      brief_time: '06:15',
      business_name: 'Café Linde',
      suppliers: [],
    });
  });

  it('requires a valid alert email when alerts go by email', async () => {
    const res = await post({ ...step1, alert_email: 'nope' });
    expect((await res.json()).error.fields).toEqual({ alert_email: 'invalid' });
  });

  it('requires an E.164 WhatsApp number when alerts go by WhatsApp', async () => {
    let res = await post({ ...step1, alert_channel: 'whatsapp', alert_email: null });
    expect((await res.json()).error.fields).toEqual({ whatsapp: 'required' });
    res = await post({ ...step1, alert_channel: 'whatsapp', whatsapp: '0151 1234' });
    expect((await res.json()).error.fields).toEqual({ whatsapp: 'invalid' });
    res = await post({
      ...step1,
      alert_channel: 'whatsapp',
      alert_email: null,
      whatsapp: '+4915112345678',
    });
    expect(res.status).toBe(200);
    expect((await res.json()).alert_fallback).toBe('push_only');
  });

  it('requires the WhatsApp number when any supplier takes WhatsApp orders', async () => {
    const res = await post({
      ...step1,
      suppliers: [{ name: 'Gemüse Kurt', channel: 'whatsapp', whatsapp: '+4915199999999' }],
    });
    expect((await res.json()).error.fields).toEqual({ whatsapp: 'required' });
    expect(await db().select().from(supplier)).toHaveLength(0);
  });

  it('saves step 2 suppliers with Email/WhatsApp each', async () => {
    const res = await post({
      ...step1,
      whatsapp: '+493012345678',
      suppliers: [
        { name: 'Bäckerei Hof', channel: 'email', email: 'b@hof.de' },
        { name: 'Gemüse Kurt', channel: 'whatsapp', whatsapp: '+4915199999999' },
      ],
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(
      body.suppliers.map((s: { name: string; channel: string }) => [s.name, s.channel]),
    ).toEqual([
      ['Bäckerei Hof', 'email'],
      ['Gemüse Kurt', 'whatsapp'],
    ]);
  });

  it('reports supplier errors by row and saves nothing', async () => {
    const res = await post({ ...step1, suppliers: [{ name: 'Hof', channel: 'email' }] });
    expect(res.status).toBe(422);
    expect((await res.json()).error.fields).toEqual({ 'suppliers.0.email': 'required' });
    expect((await getBusiness()).setupCompletedAt).toBeNull();
    expect((await getBusiness()).name).toBe('');
  });

  it('completes with no suppliers, and re-running keeps the saved values', async () => {
    await post(step1);
    const first = (await getBusiness()).setupCompletedAt;
    const res = await post({ contact_person: 'Jonas' });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({
      business_name: 'Café Linde',
      contact_person: 'Jonas',
      setup_completed: true,
    });
    expect((await getBusiness()).setupCompletedAt).toEqual(first);
  });

  it('switches an existing supplier to WhatsApp on re-run', async () => {
    const first = await (
      await post({ ...step1, suppliers: [{ name: 'Hof', channel: 'email', email: 'b@hof.de' }] })
    ).json();
    const id = first.suppliers[0].id;
    const res = await post({
      whatsapp: '+493012345678',
      suppliers: [{ id, channel: 'whatsapp', whatsapp: '+4915100000000' }],
    });
    expect(res.status).toBe(200);
    expect((await res.json()).suppliers[0]).toMatchObject({
      id,
      channel: 'whatsapp',
      email: 'b@hof.de',
    });
  });
});

describe('PATCH /settings setup fields', () => {
  it('saves the language alone before setup is complete', async () => {
    const res = await patch({ locale: 'en' });
    expect(res.status).toBe(200);
    expect((await res.json()).locale).toBe('en');
  });

  it('validates only the fields sent, plus contacts required by a changed alert channel', async () => {
    let res = await patch({ business_name: '  ' });
    expect((await res.json()).error.fields).toEqual({ business_name: 'required' });
    res = await patch({ alert_channel: 'whatsapp' });
    expect((await res.json()).error.fields).toEqual({ whatsapp: 'required' });
    res = await patch({ time_zone: 'Mars/Base', brief_time: '25:00' });
    expect((await res.json()).error.fields).toEqual({
      time_zone: 'invalid',
      brief_time: 'invalid',
    });
  });

  it('edits every setup field after setup', async () => {
    await post(step1);
    const res = await patch({
      business_name: 'Linde & Co',
      time_zone: 'Europe/Vienna',
      brief_time: '05:45',
      delivery_address: 'Hof 2',
      nightly_estimate: true,
    });
    expect(res.status).toBe(200);
    const view = await (
      await getSettings(request('GET', '/api/settings', { cookie }), noParams)
    ).json();
    expect(view).toMatchObject({
      business_name: 'Linde & Co',
      time_zone: 'Europe/Vienna',
      brief_time: '05:45',
      delivery_address: 'Hof 2',
      nightly_estimate: true,
    });
  });

  it('refuses unknown fields', async () => {
    const res = await patch({ pin_hash: 'x' });
    expect(res.status).toBe(422);
  });
});
