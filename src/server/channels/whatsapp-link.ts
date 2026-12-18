import type { Channel, OutboundMessage, SendResult } from './types';

/** wa.me deep link with the message filled in; the owner sends it from WhatsApp (FR-012). */
export function whatsappLink(e164: string, body: string): string {
  return `https://wa.me/${e164.replace(/\D/g, '')}?text=${encodeURIComponent(body)}`;
}

export const whatsappLinkChannel: Channel = {
  kind: 'whatsapp_link',
  async send(m: OutboundMessage): Promise<SendResult> {
    // Nothing leaves the server: delivery is unknown, the owner confirmed by tapping Send.
    return { status: 'unknown', openUrl: whatsappLink(m.recipient, m.body) };
  },
};
