import { getBusiness, type Business } from '../business';
import { sendEmail } from '../channels/email';
import { sendOwnerAlertViaCloud } from '../channels/whatsapp-cloud';
import { decryptOptional } from '../crypto/fields';
import { env } from '../env';
import { getTranslator } from '../messages/translator';
import { sendPushToAll } from '../push';
import { alertFallback } from '../services/setup';

/**
 * Owner alerts (FR-034, research §8a): one message to the alert channel (email, or WhatsApp via
 * the Cloud API template once approved), falling back to email and then push only; a push to
 * every subscribed device in addition. Text is already rendered in the business locale.
 */

export type AlertVia = 'email' | 'whatsapp' | 'push_only';

export interface OwnerAlert {
  subject: string;
  body: string;
  pushTitle: string;
  pushBody: string;
  /** App path the alert opens, e.g. /brief. */
  path: string;
}

/** Sends a WhatsApp template message to the owner; provided by the Cloud API channel (T086). */
export type WhatsappAlertSender = (b: Business, alert: OwnerAlert) => Promise<void>;
const cloudSender: WhatsappAlertSender = async (b, alert) => {
  const to = decryptOptional(b.whatsappEnc);
  if (!to) throw new Error('No business WhatsApp number');
  await sendOwnerAlertViaCloud(b, to, alert.pushBody);
};
let whatsappSender: WhatsappAlertSender | null = cloudSender;
export function setWhatsappAlertSender(sender: WhatsappAlertSender | null | undefined): void {
  whatsappSender = sender === undefined ? cloudSender : sender;
}

export function appUrl(path: string): string {
  return new URL(path, env().PANTRY_PUBLIC_URL).toString();
}

export async function deliverOwnerAlert(
  alert: OwnerAlert,
  b?: Business,
): Promise<{ via: AlertVia; pushed: number }> {
  const business = b ?? (await getBusiness());
  // A deactivated business gets no alerts, emails or push.
  if (business.deactivatedAt) return { via: 'push_only', pushed: 0 };
  let via: AlertVia = 'push_only';
  const fallback = alertFallback(business);
  if (business.alertChannel === 'whatsapp' && fallback === null && whatsappSender) {
    try {
      await whatsappSender(business, alert);
      via = 'whatsapp';
    } catch {
      via = 'push_only';
    }
  }
  if (via === 'push_only' && business.alertEmail) {
    try {
      await sendEmail({ to: business.alertEmail, subject: alert.subject, text: alert.body });
      via = 'email';
    } catch {
      via = 'push_only';
    }
  }
  const pushed = await sendPushToAll({
    title: alert.pushTitle,
    body: alert.pushBody,
    url: alert.path,
  });
  return { via, pushed };
}

/** Send-failure alert (FR-034): "Bestellung an {supplier} nicht zugestellt" with a link. */
export async function sendFailureAlert(
  orderId: string,
  supplierName: string,
): Promise<{ via: AlertVia; pushed: number }> {
  const business = await getBusiness();
  const t = getTranslator(business.locale);
  const path = `/orders/${orderId}`;
  const title = t('alerts.sendFailed', { supplier: supplierName });
  return deliverOwnerAlert(
    {
      subject: title,
      body: `${title}\n\n${t('alerts.openOrder', { url: appUrl(path) })}`,
      pushTitle: title,
      pushBody: t('alerts.sendFailedBody'),
      path,
    },
    business,
  );
}
