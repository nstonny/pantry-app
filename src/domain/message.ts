import { dec, gt, ZERO } from './decimal';
import type { OrderStatus } from './reorder';

/**
 * Supplier order message (FR-009) and send guard (rule 8). Pure: the caller passes a translator
 * for the supplier's order language and a quantity formatter for that language.
 */

export interface MessageLine {
  quantity: string;
  unit: string;
  product: string;
  /** The product's own code (Artikelnummer); shown after the name when set. */
  code?: string | null;
  removed: boolean;
}

export interface MessageInput {
  supplierName: string;
  businessName: string;
  usualDelivery: string;
  deliveryAddress: string;
  contactPerson: string;
  lines: MessageLine[];
}

/** Minimal translator shape (next-intl's createTranslator satisfies it). */
export type Translate = (key: string, values?: Record<string, string | number>) => string;

export interface MessageDeps {
  t: Translate | ((key: never, values?: never) => string);
  formatQuantity: (q: string) => string;
}

export const isIncluded = (l: { quantity: string; removed: boolean }) =>
  !l.removed && gt(dec(l.quantity), ZERO);

export function renderOrderMessage(input: MessageInput, deps: MessageDeps): string {
  const t = deps.t as Translate;
  const delivery = input.usualDelivery.trim();
  const lines = [
    t('orderMessage.greeting', {
      supplier: input.supplierName,
      business: input.businessName,
      hasDelivery: delivery ? 'yes' : 'no',
      delivery,
    }),
    ...input.lines.filter(isIncluded).map((l) =>
      t('orderMessage.line', {
        quantity: deps.formatQuantity(l.quantity),
        unit: l.unit,
        product: l.product,
        hasCode: l.code?.trim() ? 'yes' : 'no',
        code: l.code?.trim() ?? '',
      }),
    ),
    t('orderMessage.address', { address: input.deliveryAddress }),
    t('orderMessage.signoff', { contact: input.contactPerson }),
  ];
  return lines.join('\n');
}

export function renderOrderSubject(
  businessName: string,
  sentAt: Date,
  deps: { t: MessageDeps['t']; formatDate: (d: Date) => string },
): string {
  return (deps.t as Translate)('orderMessage.subject', {
    business: businessName,
    date: deps.formatDate(sentAt),
  });
}

export type SendGuard =
  { ok: true } | { ok: false; code: 'order_not_draft' | 'nothing_to_send' | 'setup_incomplete' };

/** Rule 8: only a draft with at least one included line above 0, and only once setup is complete. */
export function checkSend(input: {
  status: OrderStatus;
  lines: { quantity: string; removed: boolean }[];
  setupComplete: boolean;
}): SendGuard {
  if (input.status !== 'draft') return { ok: false, code: 'order_not_draft' };
  if (!input.setupComplete) return { ok: false, code: 'setup_incomplete' };
  if (!input.lines.some(isIncluded)) return { ok: false, code: 'nothing_to_send' };
  return { ok: true };
}
