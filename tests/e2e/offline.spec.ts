import postgres from 'postgres';
import { expect, resetInstallation, test, TEST_PIN } from './fixtures/locale';
import { e2eDatabaseUrl } from './fixtures/db';

test.skip(
  ({ appLocale }) => appLocale !== 'de',
  'offline sync is language-independent; the switch is tested from German',
);

test('offline count, receipt and language switch are queued and synced on reconnect', async ({
  page,
  context,
}) => {
  await resetInstallation({ wipeData: true });
  await page.request.post('/api/unlock', { data: { pin: TEST_PIN } });
  await page.request.patch('/api/settings', { data: { locale: 'de' } });
  const s = await (
    await page.request.post('/api/suppliers', {
      data: { name: 'Molkerei Berg', channel: 'email', email: 'm@berg.example' },
    })
  ).json();
  const milk = await (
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
    })
  ).json();
  const butter = await (
    await page.request.post('/api/products', {
      data: {
        name: 'Butter',
        unit: 'kg',
        supplier_id: s.id,
        on_hand: '1',
        daily_use: '1',
        min_stock: '2',
        max_order: '5',
      },
    })
  ).json();
  const [draft] = await (await page.request.get('/api/orders?status=draft')).json();
  await page.request.post(`/api/orders/${draft.id}/send`, {
    headers: { 'Idempotency-Key': `offline-${Date.now()}` },
  });

  // 1. Count offline.
  await page.goto(`/stock/${milk.id}/count`);
  await page.waitForLoadState('networkidle');
  await context.setOffline(true);
  await page.keyboard.type('12');
  await page.getByRole('button', { name: 'Zählung speichern' }).click();
  await expect(page.getByText('Offline gespeichert.')).toBeVisible();
  await expect(page.getByText('Abweichung: −3')).toBeVisible();
  await context.setOffline(false);
  await expect
    .poll(async () => (await (await page.request.get(`/api/products/${milk.id}`)).json()).on_hand)
    .toBe('12');

  // 2. Receive offline.
  await page.goto(`/orders/${draft.id}/receive`);
  await page.waitForLoadState('networkidle');
  await context.setOffline(true);
  await page.getByRole('button', { name: 'Alles annehmen' }).click();
  await expect(page.getByText('Offline gespeichert.')).toBeVisible();
  await context.setOffline(false);
  await expect
    .poll(async () => (await (await page.request.get(`/api/products/${butter.id}`)).json()).on_hand)
    .toBe('6');

  // 3. Switch language offline: this device switches at once, the server follows on reconnect.
  await page.goto('/settings');
  await page.waitForLoadState('networkidle');
  await context.setOffline(true);
  await page.getByRole('radio', { name: 'English' }).click();
  await expect(page.getByRole('navigation').getByRole('link', { name: 'Orders' })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await context.setOffline(false);
  await expect
    .poll(async () => (await (await page.request.get('/api/settings')).json()).locale)
    .toBe('en');
  await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible();

  // Exactly one movement for each offline change.
  const sql = postgres(e2eDatabaseUrl(), { max: 1 });
  try {
    const rows = await sql<{ name: string; kind: string; n: number }[]>`
      select p.name, m.kind, count(*)::int as n from stock_movement m join product p on p.id = m.product_id
      where m.kind in ('count', 'receipt') group by p.name, m.kind order by p.name, m.kind`;
    expect(rows.map((r) => [r.name, r.kind, r.n])).toEqual([
      ['Butter', 'receipt', 1],
      ['Hafermilch', 'count', 1],
    ]);
  } finally {
    await sql.end();
  }
});
