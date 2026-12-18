import type { Business } from '../business';
import { env } from '../env';
import type { Channel, OutboundMessage, SendResult } from './types';

/**
 * WhatsApp Business Platform (Cloud API) channel (T086, FR-012). Business-initiated messages
 * need an approved template per language: `supplier_order_de` / `supplier_order_en` for orders,
 * `owner_alert_de` / `owner_alert_en` for owner alerts. Template parameters cannot contain line
 * breaks, so the order is passed as parameters (supplier, business, delivery, items, address,
 * contact) for a template whose body mirrors the deep-link message.
 */

type Fetch = typeof fetch;
let graphFetch: Fetch = (...args) => fetch(...args);
/** Test hook: replace fetch for Graph API calls. */
export function setGraphFetch(f: Fetch | undefined): void {
  graphFetch = f ?? ((...args) => fetch(...args));
}

export interface CloudConfig {
  phoneNumberId: string;
  token: string;
}

export function cloudConfig(b: Business): CloudConfig | null {
  const phoneNumberId = b.whatsappCloud?.phoneNumberId;
  const token = env().WHATSAPP_TOKEN;
  return phoneNumberId && token ? { phoneNumberId, token } : null;
}

/** Cloud API for this supplier language when connected and the template is approved, else deep link. */
export function whatsappKindFor(
  b: Business,
  language: 'de' | 'en',
): 'whatsapp_cloud' | 'whatsapp_link' {
  return cloudConfig(b) && b.whatsappCloud?.templates?.supplier_order?.[language] === 'approved'
    ? 'whatsapp_cloud'
    : 'whatsapp_link';
}

/** Template parameter text: no line breaks or tabs, no runs of more than 4 spaces. */
export function templateText(s: string): string {
  return s
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/ {4,}/g, '   ')
    .trim();
}

async function sendTemplate(
  cfg: CloudConfig,
  to: string,
  name: string,
  language: 'de' | 'en',
  params: string[],
): Promise<SendResult> {
  try {
    const res = await graphFetch(
      `https://graph.facebook.com/${env().WHATSAPP_API_VERSION}/${cfg.phoneNumberId}/messages`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${cfg.token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to: to.replace(/\D/g, ''),
          type: 'template',
          template: {
            name,
            language: { code: language },
            components: [
              {
                type: 'body',
                parameters: params.map((text) => ({
                  type: 'text',
                  text: templateText(text) || '-',
                })),
              },
            ],
          },
        }),
      },
    );
    const body = (await res.json().catch(() => ({}))) as {
      messages?: { id: string }[];
      error?: { message?: string };
    };
    if (!res.ok || !body.messages?.[0])
      return { status: 'failed', error: body.error?.message ?? `HTTP ${res.status}` };
    return { status: 'queued', providerMessageId: body.messages[0].id };
  } catch (err) {
    return { status: 'failed', error: (err as Error).message };
  }
}

export function whatsappCloudChannel(b: Business): Channel {
  return {
    kind: 'whatsapp_cloud',
    async send(m: OutboundMessage): Promise<SendResult> {
      const cfg = cloudConfig(b);
      if (!cfg || !m.templateParams)
        return { status: 'failed', error: 'WhatsApp Cloud API not configured' };
      return sendTemplate(
        cfg,
        m.recipient,
        `supplier_order_${m.locale}`,
        m.locale,
        m.templateParams,
      );
    },
  };
}

/** Owner alert through the `owner_alert_<locale>` template, with the summary as its parameter. */
export async function sendOwnerAlertViaCloud(
  b: Business,
  recipient: string,
  summary: string,
): Promise<void> {
  const cfg = cloudConfig(b);
  if (!cfg) throw new Error('WhatsApp Cloud API not configured');
  const result = await sendTemplate(cfg, recipient, `owner_alert_${b.locale}`, b.locale, [summary]);
  if (result.status === 'failed') throw new Error(result.error ?? 'WhatsApp alert failed');
}

/** Maps Cloud API status webhooks to delivery statuses. */
export function mapCloudStatus(status: string): 'queued' | 'delivered' | 'failed' | null {
  if (status === 'delivered' || status === 'read') return 'delivered';
  if (status === 'failed') return 'failed';
  if (status === 'sent') return 'queued';
  return null;
}
