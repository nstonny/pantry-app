import { expect, resetInstallation, test, TEST_PIN } from './fixtures/locale';

const L = {
  de: {
    low: 'Am oder unter Minimum',
    ready: 'Bereit zum Senden',
    way: 'Unterwegs',
    reason: '4 L da, Minimum 10 L',
    state: 'Auf der Bestellung',
    summary: /^1 Artikel ist am Minimum\. 1 Bestellung ist bereit: Molkerei Berg\./,
    send: 'Per E-Mail senden',
    nothingWay: 'Nichts ist unterwegs.',
  },
  en: {
    low: 'At or below minimum',
    ready: 'Ready to send',
    way: 'On the way',
    reason: '4 L left, minimum 10 L',
    state: 'On the order',
    summary: /^1 item is at minimum\. 1 order is ready: Molkerei Berg\./,
    send: 'Send by email',
    nothingWay: 'Nothing is on the way.',
  },
} as const;

test('Brief: summary and the three lists in the app language; send from the brief', async ({
  app: page,
  appLocale,
}) => {
  const t = L[appLocale];
  await resetInstallation({ wipeData: true });
  await page.request.post('/api/unlock', { data: { pin: TEST_PIN } });
  await page.request.patch('/api/settings', { data: { locale: appLocale } });
  const s = await (
    await page.request.post('/api/suppliers', {
      data: { name: 'Molkerei Berg', channel: 'email', email: 'm@berg.example', cutoff: '15 Uhr' },
    })
  ).json();
  await page.request.post('/api/products', {
    data: {
      name: 'Hafermilch',
      unit: 'L',
      supplier_id: s.id,
      on_hand: '4',
      daily_use: '4',
      min_stock: '10',
      max_order: '20',
    },
  });

  await page.goto('/brief');
  await expect(page.getByTestId('brief-summary')).toHaveText(t.summary);
  await expect(page.getByRole('heading', { name: t.low })).toBeVisible();
  await expect(page.getByText(t.reason)).toBeVisible();
  await expect(page.getByText(t.state)).toBeVisible();
  await expect(page.getByRole('heading', { name: t.ready })).toBeVisible();
  await expect(page.getByText(t.nothingWay)).toBeVisible();

  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: t.send }).click();
  await expect(page.getByRole('link', { name: /Molkerei Berg/ }).last()).toBeVisible();
  await page.reload();
  await expect(page.getByText(t.nothingWay)).toHaveCount(0);
});

test('Brief: says there is nothing to order, in the app language, and hides the empty lists', async ({
  app: page,
  appLocale,
}) => {
  const text = appLocale === 'de' ? 'Heute ist nichts zu bestellen.' : 'Nothing to order today.';
  const lists = appLocale === 'de' ? 'Am oder unter Minimum' : 'At or below minimum';
  await resetInstallation({ wipeData: true });
  await page.request.post('/api/unlock', { data: { pin: TEST_PIN } });
  await page.request.patch('/api/settings', { data: { locale: appLocale } });
  const s = await (
    await page.request.post('/api/suppliers', {
      data: { name: 'Molkerei Berg', channel: 'email', email: 'm@berg.example' },
    })
  ).json();
  await page.request.post('/api/products', {
    data: {
      name: 'Hafermilch',
      unit: 'L',
      supplier_id: s.id,
      on_hand: '50',
      daily_use: '1',
      min_stock: '10',
      max_order: '20',
    },
  });
  await page.goto('/brief');
  await expect(page.getByTestId('brief-summary')).toHaveText(text);
  await expect(page.getByRole('heading', { name: lists })).toHaveCount(0);
});

test('the app opens on the Brief, and returns to it after more than five minutes away', async ({
  app: page,
}) => {
  await page.goto('/');
  await expect(page).toHaveURL(/\/brief$/);

  const leaveAndComeBack = async (minutes: number) => {
    await page.evaluate((m) => {
      const setState = (v: string) => {
        Object.defineProperty(document, 'visibilityState', { value: v, configurable: true });
        document.dispatchEvent(new Event('visibilitychange'));
      };
      setState('hidden');
      const real = Date.now;
      Date.now = () => real() + m * 60_000;
      setState('visible');
      Date.now = real;
    }, minutes);
  };

  await page.goto('/stock');
  await page.waitForLoadState('networkidle');
  await leaveAndComeBack(2);
  await expect(page).toHaveURL(/\/stock$/);
  await leaveAndComeBack(6);
  await expect(page).toHaveURL(/\/brief$/);
});
