import nodemailer from 'nodemailer';
import { afterEach, describe, expect, it } from 'vitest';
import { emailChannel, setEmailTransport } from '@/server/channels/email';
import { whatsappLink, whatsappLinkChannel } from '@/server/channels/whatsapp-link';

process.env.DATABASE_URL ??= 'postgres://unused';

describe('WhatsApp deep link', () => {
  it('builds a wa.me URL with the digits and the encoded message', () => {
    expect(whatsappLink('+49 151 1234', 'Hallo Hof,\n• 1,5 kg Butter')).toBe(
      'https://wa.me/491511234?text=Hallo%20Hof%2C%0A%E2%80%A2%201%2C5%20kg%20Butter',
    );
  });

  it('reports delivery as unknown and returns the link to open', async () => {
    const r = await whatsappLinkChannel.send({
      orderId: 'o',
      recipient: '+4915112345678',
      subject: '',
      body: 'Hi',
      locale: 'en',
    });
    expect(r).toEqual({ status: 'unknown', openUrl: 'https://wa.me/4915112345678?text=Hi' });
  });
});

describe('email channel', () => {
  afterEach(() => setEmailTransport(undefined));

  it('sends the exact text with subject and reply-to', async () => {
    const t = nodemailer.createTransport({ jsonTransport: true });
    const sent: string[] = [];
    const original = t.sendMail.bind(t);
    t.sendMail = (async (mail: Parameters<typeof original>[0]) => {
      const info = await original(mail);
      sent.push((info as unknown as { message: string }).message);
      return info;
    }) as typeof t.sendMail;
    setEmailTransport(t);
    const r = await emailChannel.send({
      orderId: 'o',
      recipient: 'b@hof.de',
      subject: 'Bestellung von Café Linde – 06.11.2026',
      body: 'Hallo',
      replyTo: 'owner@linde.de',
      locale: 'de',
    });
    expect(r.status).toBe('queued');
    const mail = JSON.parse(sent[0]!);
    expect(mail).toMatchObject({
      subject: 'Bestellung von Café Linde – 06.11.2026',
      text: 'Hallo',
      replyTo: [{ address: 'owner@linde.de' }],
      to: [{ address: 'b@hof.de' }],
    });
  });

  it('turns transport errors into a failed result', async () => {
    const t = nodemailer.createTransport({ jsonTransport: true });
    t.sendMail = (async () => {
      throw new Error('SMTP down');
    }) as typeof t.sendMail;
    setEmailTransport(t);
    expect(
      await emailChannel.send({
        orderId: 'o',
        recipient: 'b@hof.de',
        subject: 's',
        body: 'b',
        locale: 'de',
      }),
    ).toEqual({ status: 'failed', error: 'SMTP down' });
  });
});
