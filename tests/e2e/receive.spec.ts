import { expect, resetInstallation, test, TEST_PIN } from './fixtures/locale';

const L = {
  de: {
    open: 'Lieferung annehmen',
    receive: 'Annehmen',
    remaining: 'Rest annehmen',
    fewer: 'Eins weniger – Erhalten Milch',
    diff: 'Abweichung: −6',
    complete: 'Alles erhalten.',
  },
  en: {
    open: 'Receive delivery',
    receive: 'Receive',
    remaining: 'Receive remaining',
    fewer: 'One fewer – Received Milch',
    diff: 'Difference: −6',
    complete: 'Everything received.',
  },
} as const;

test('receive a line short, then the rest: stock rises and the order is Received', async ({
  app: page,
  appLocale,
}) => {
  const t = L[appLocale];
  await resetInstallation({ wipeData: true });
  await page.request.post('/api/unlock', { data: { pin: TEST_PIN } });
  await page.request.patch('/api/settings', { data: { locale: appLocale } });
  const s = await (
    await page.request.post('/api/suppliers', {
      data: { name: 'Molkerei Berg', channel: 'email', email: 'm@berg.example' },
    })
  ).json();
  for (const [name, max] of [
    ['Milch', '36'],
    ['Sahne', '6'],
  ] as const) {
    await page.request.post('/api/products', {
      data: {
        name,
        unit: 'L',
        supplier_id: s.id,
        on_hand: '4',
        daily_use: '4',
        min_stock: '10',
        max_order: max,
        step: '1',
      },
    });
  }
  const [draft] = await (await page.request.get('/api/orders?status=draft')).json();
  const sent = await page.request.post(`/api/orders/${draft.id}/send`, {
    headers: { 'Idempotency-Key': `e2e-${appLocale}-${Date.now()}` },
  });
  expect(sent.ok()).toBe(true);

  await page.goto(`/orders/${draft.id}`);
  await page.getByRole('link', { name: t.open }).click();
  await page.waitForLoadState('networkidle');
  const milk = page.getByTestId('receive-Milch');
  for (let i = 0; i < 6; i++) await milk.getByRole('button', { name: t.fewer }).click();
  await milk.getByRole('button', { name: t.receive, exact: true }).click();
  await expect(milk.getByText(t.diff)).toBeVisible();

  await page.getByRole('button', { name: t.remaining }).click();
  await expect(page.getByText(t.complete)).toBeVisible();

  const products = await (await page.request.get('/api/products')).json();
  const byName = Object.fromEntries(
    products.map((p: { name: string; on_hand: string }) => [p.name, p.on_hand]),
  );
  expect(byName).toEqual({ Milch: '34', Sahne: '10' });
});
