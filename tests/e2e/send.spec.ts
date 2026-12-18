import { expect, resetInstallation, test, TEST_PIN } from './fixtures/locale';
import { clearMail, listMail, mailText } from './fixtures/mailpit';

const L = {
  de: {
    sendEmail: 'Per E-Mail senden',
    sendWhatsapp: 'Per WhatsApp senden',
    sent: 'Gesendet',
    ready: 'Bereit zum Senden',
    onTheWay: 'Unterwegs',
    locked: 'kann nicht mehr geändert werden',
    more: 'Eins mehr',
  },
  en: {
    sendEmail: 'Send by email',
    sendWhatsapp: 'Send by WhatsApp',
    sent: 'Sent',
    ready: 'Ready to send',
    onTheWay: 'On the way',
    locked: 'can no longer be changed',
    more: 'One more',
  },
} as const;

const greeting = {
  de: 'Hallo Molkerei Berg, Bestellung von Café Linde zur Lieferung Morgen früh:',
  en: 'Hi Molkerei Berg, order from Café Linde for delivery Morgen früh:',
};

async function prepare(
  page: import('@playwright/test').Page,
  appLocale: 'de' | 'en',
  supplier: Record<string, unknown>,
) {
  await resetInstallation({ wipeData: true });
  await page.request.post('/api/unlock', { data: { pin: TEST_PIN } });
  await page.request.patch('/api/settings', { data: { locale: appLocale } });
  const s = await (
    await page.request.post('/api/suppliers', {
      data: {
        name: 'Molkerei Berg',
        usual_delivery: 'Morgen früh',
        business_whatsapp: '+493012345678',
        ...supplier,
      },
    })
  ).json();
  await page.request.post('/api/products', {
    data: {
      name: 'Hafermilch',
      unit: 'L',
      supplier_id: s.id,
      on_hand: '15',
      daily_use: '4',
      min_stock: '10',
      max_order: '20',
    },
  });
  const p = (await (await page.request.get('/api/products')).json())[0];
  await page.request.post(`/api/products/${p.id}/counts`, { data: { quantity: '9' } });
}

test('daily ordering: review the draft, preview in the supplier language, send one email', async ({
  app: page,
  appLocale,
}) => {
  const t = L[appLocale];
  // The supplier's order language is the other one, so the preview differs from the app language.
  const supplierLanguage = appLocale === 'de' ? 'en' : 'de';
  await clearMail();
  await prepare(page, appLocale, {
    channel: 'email',
    email: 'bestellung@berg.example',
    language: supplierLanguage,
  });

  await page.goto('/orders');
  await expect(page.getByRole('heading', { name: t.ready })).toBeVisible();
  await page.getByRole('link', { name: /Molkerei Berg/ }).click();
  const preview = page.getByTestId('message-preview');
  await expect(preview).toContainText(greeting[supplierLanguage]);
  await expect(preview).toHaveAttribute('lang', supplierLanguage);

  // Double tap: one email only.
  await page.waitForLoadState('networkidle');
  const send = page.getByRole('button', { name: t.sendEmail });
  await send.dblclick();
  await expect(page.getByText(t.locked)).toBeVisible();
  await expect(page.getByRole('button', { name: t.more })).toHaveCount(0);

  await expect.poll(async () => (await listMail()).length).toBe(1);
  const [summary] = await listMail();
  expect(summary!.To[0]!.Address).toBe('bestellung@berg.example');
  const mail = await mailText(summary!.ID);
  expect(mail.Subject).toMatch(
    supplierLanguage === 'de'
      ? /^Bestellung von Café Linde – \d{2}\.\d{2}\.\d{4}$/
      : /^Order from Café Linde – \d{2}\/\d{2}\/\d{4}$/,
  );
  // Mailpit's text view pads line ends; the raw MIME body has none.
  expect(
    mail.Text.trim()
      .split(/\r?\n/)
      .map((l) => l.trimEnd())
      .join('\n'),
  ).toBe(
    supplierLanguage === 'de'
      ? 'Hallo Molkerei Berg, Bestellung von Café Linde zur Lieferung Morgen früh:\n• Hafermilch – 20 L\nLieferadresse: Lindenstraße 1, 10969 Berlin\nDanke, Mara'
      : 'Hi Molkerei Berg, order from Café Linde for delivery Morgen früh:\n• Hafermilch – 20 L\nDeliver to: Lindenstraße 1, 10969 Berlin\nThanks, Mara',
  );
  expect(mail.ReplyTo[0]!.Address).toBe('owner@example.com');

  await page.goto('/orders');
  await expect(page.getByRole('heading', { name: t.onTheWay })).toBeVisible();
});

test('WhatsApp supplier: Send opens wa.me with the message and the order is Sent', async ({
  app: page,
  appLocale,
}) => {
  const t = L[appLocale];
  await prepare(page, appLocale, {
    channel: 'whatsapp',
    whatsapp: '+4915112345678',
    language: appLocale,
  });
  let opened = '';
  await page.route('https://wa.me/**', async (route) => {
    opened = route.request().url();
    await route.fulfill({ status: 200, contentType: 'text/html', body: '<p>wa</p>' });
  });
  await page.goto('/orders');
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: t.sendWhatsapp }).click();
  await expect.poll(() => opened).toMatch(/^https:\/\/wa\.me\/4915112345678\?text=/);
  expect(decodeURIComponent(opened.split('text=')[1]!)).toContain('• Hafermilch – 20 L');
  const orders = await (await page.request.get('/api/orders?status=sent')).json();
  expect(orders).toHaveLength(1);
  expect(orders[0].sent_via).toBe('whatsapp_link');
});
