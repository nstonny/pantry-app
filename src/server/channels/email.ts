import nodemailer, { type Transporter } from 'nodemailer';
import { env } from '../env';
import type { Channel, OutboundMessage, SendResult } from './types';

let transport: Transporter | undefined;

function getTransport(): Transporter {
  if (!transport) {
    const e = env();
    transport = nodemailer.createTransport({
      host: e.SMTP_HOST,
      port: e.SMTP_PORT,
      secure: e.SMTP_PORT === 465,
      auth: e.SMTP_USER ? { user: e.SMTP_USER, pass: e.SMTP_PASSWORD } : undefined,
    });
  }
  return transport;
}

/** Test hook: replace the SMTP transport (e.g. nodemailer jsonTransport). */
export function setEmailTransport(t: Transporter | undefined): void {
  transport = t;
}

/** Sends one email through SMTP. Plain text, exactly the previewed message. */
export async function sendEmail(input: {
  to: string;
  subject: string;
  text: string;
  replyTo?: string | null;
}): Promise<{ messageId: string }> {
  const info = await getTransport().sendMail({
    from: env().SMTP_FROM,
    to: input.to,
    subject: input.subject,
    text: input.text,
    ...(input.replyTo ? { replyTo: input.replyTo } : {}),
  });
  return { messageId: info.messageId };
}

export const emailChannel: Channel = {
  kind: 'email',
  async send(m: OutboundMessage): Promise<SendResult> {
    try {
      const { messageId } = await sendEmail({
        to: m.recipient,
        subject: m.subject,
        text: m.body,
        replyTo: m.replyTo,
      });
      return { status: 'queued', providerMessageId: messageId };
    } catch (err) {
      return { status: 'failed', error: (err as Error).message };
    }
  },
};
