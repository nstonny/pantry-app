import { describe, expect, it } from 'vitest';
import {
  checkSend,
  renderOrderMessage,
  renderOrderSubject,
  type MessageInput,
} from '@/domain/message';
import { formatDate, formatQuantity } from '@/i18n/format';
import { getTranslator } from '@/server/messages/translator';

const input = (over: Partial<MessageInput> = {}): MessageInput => ({
  supplierName: 'Molkerei Berg',
  businessName: 'Café Linde',
  usualDelivery: 'Nächster Tag, 7 Uhr',
  deliveryAddress: 'Lindenstraße 1, 10969 Berlin',
  contactPerson: 'Mara',
  lines: [
    { quantity: '20', unit: 'L', product: 'Hafermilch', removed: false },
    { quantity: '1.5', unit: 'kg', product: 'Butter', removed: false },
  ],
  ...over,
});

const deps = (locale: 'de' | 'en') => ({
  t: getTranslator(locale),
  formatQuantity: (q: string) => formatQuantity(locale, q),
});

describe('order message (FR-009)', () => {
  it('renders the German message with a decimal comma, one bullet per line, address and sign-off', () => {
    expect(renderOrderMessage(input(), deps('de'))).toBe(
      [
        'Hallo Molkerei Berg, Bestellung von Café Linde zur Lieferung Nächster Tag, 7 Uhr:',
        '• Hafermilch – 20 L',
        '• Butter – 1,5 kg',
        'Lieferadresse: Lindenstraße 1, 10969 Berlin',
        'Danke, Mara',
      ].join('\n'),
    );
  });

  it('renders the English message with a decimal point; typed values stay as typed', () => {
    expect(renderOrderMessage(input({ usualDelivery: 'Next day, 7am' }), deps('en'))).toBe(
      [
        'Hi Molkerei Berg, order from Café Linde for delivery Next day, 7am:',
        '• Hafermilch – 20 L',
        '• Butter – 1.5 kg',
        'Deliver to: Lindenstraße 1, 10969 Berlin',
        'Thanks, Mara',
      ].join('\n'),
    );
  });

  it('puts the product code after the name, then the quantity', () => {
    const text = renderOrderMessage(
      input({
        lines: [
          { quantity: '1', unit: 'Stk', product: 'Sprehe Schnitzel', code: '3176', removed: false },
          { quantity: '2', unit: 'Stk', product: 'Milch', code: '  ', removed: false },
        ],
      }),
      deps('de'),
    );
    expect(text).toContain('• Sprehe Schnitzel 3176 – 1 Stk');
    expect(text).toContain('• Milch – 2 Stk');
  });

  it('leaves out removed and zero lines', () => {
    const text = renderOrderMessage(
      input({
        lines: [
          { quantity: '20', unit: 'L', product: 'Hafermilch', removed: false },
          { quantity: '0', unit: 'kg', product: 'Zucker', removed: false },
          { quantity: '6', unit: 'Stück', product: 'Brot', removed: true },
        ],
      }),
      deps('de'),
    );
    expect(text).not.toContain('Zucker');
    expect(text).not.toContain('Brot');
  });

  it('drops the delivery phrase when no usual delivery is set', () => {
    expect(renderOrderMessage(input({ usualDelivery: '' }), deps('en')).split('\n')[0]).toBe(
      'Hi Molkerei Berg, order from Café Linde:',
    );
    expect(renderOrderMessage(input({ usualDelivery: '  ' }), deps('de')).split('\n')[0]).toBe(
      'Hallo Molkerei Berg, Bestellung von Café Linde:',
    );
  });

  it('does not treat typed text as ICU syntax', () => {
    const text = renderOrderMessage(
      input({
        supplierName: 'Hof {A}',
        lines: [{ quantity: '1', unit: '{x}', product: "O'Brien's", removed: false }],
      }),
      deps('en'),
    );
    expect(text).toContain('Hi Hof {A},');
    expect(text).toContain("• O'Brien's – 1 {x}");
  });
});

describe('email subject (FR-011)', () => {
  const at = new Date('2026-11-06T09:00:00Z');
  it('German: "Bestellung von … – 06.11.2026"', () => {
    expect(
      renderOrderSubject('Café Linde', at, {
        t: getTranslator('de'),
        formatDate: (d) => formatDate('de', d, 'Europe/Berlin'),
      }),
    ).toBe('Bestellung von Café Linde – 06.11.2026');
  });
  it('English: "Order from … – 06/11/2026"', () => {
    expect(
      renderOrderSubject('Café Linde', at, {
        t: getTranslator('en'),
        formatDate: (d) => formatDate('en', d, 'Europe/Berlin'),
      }),
    ).toBe('Order from Café Linde – 06/11/2026');
  });
});

describe('send guard (rule 8)', () => {
  const lines = [{ quantity: '20', removed: false }];
  it('allows a draft with a line above 0 once setup is complete', () => {
    expect(checkSend({ status: 'draft', lines, setupComplete: true })).toEqual({ ok: true });
  });
  it('refuses anything but a draft', () => {
    expect(checkSend({ status: 'sent', lines, setupComplete: true })).toEqual({
      ok: false,
      code: 'order_not_draft',
    });
  });
  it('refuses a draft with nothing to send', () => {
    expect(
      checkSend({
        status: 'draft',
        lines: [
          { quantity: '0', removed: false },
          { quantity: '5', removed: true },
        ],
        setupComplete: true,
      }),
    ).toEqual({ ok: false, code: 'nothing_to_send' });
    expect(checkSend({ status: 'draft', lines: [], setupComplete: true })).toEqual({
      ok: false,
      code: 'nothing_to_send',
    });
  });
  it('refuses while setup is not complete', () => {
    expect(checkSend({ status: 'draft', lines, setupComplete: false })).toEqual({
      ok: false,
      code: 'setup_incomplete',
    });
  });
});
