/**
 * Messaging providers sit behind one interface (constitution: channel interface) so the WhatsApp
 * deep link and the WhatsApp Cloud API are interchangeable. Messages arrive already rendered in
 * the supplier's order language.
 */

export type ChannelKind = 'email' | 'whatsapp_link' | 'whatsapp_cloud';

export interface OutboundMessage {
  orderId: string;
  /** Email address or E.164 number. */
  recipient: string;
  /** Email subject (ignored by WhatsApp channels). */
  subject: string;
  body: string;
  /** Reply-to for emails: the business alert email when set (FR-011). */
  replyTo?: string | null;
  /** Language the message was rendered in (template choice for the Cloud API). */
  locale: 'de' | 'en';
  /** Cloud API template parameters (no line breaks allowed there). */
  templateParams?: string[];
}

export interface SendResult {
  status: 'queued' | 'delivered' | 'failed' | 'unknown';
  providerMessageId?: string;
  /** whatsapp_link: URL the client opens to hand the message to WhatsApp. */
  openUrl?: string;
  error?: string;
}

export interface Channel {
  kind: ChannelKind;
  send(message: OutboundMessage): Promise<SendResult>;
}
