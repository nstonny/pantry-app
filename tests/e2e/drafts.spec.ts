import { expect, resetInstallation, test, TEST_PIN } from './fixtures/locale';

const L = {
  de: {
    orders: 'Bestellungen',
    ready: 'Bereit zum Senden',
    lines: '1 Position',
    remove: 'Hafermilch entfernen',
    removed: 'Entfernt',
    add: 'Vom Lieferanten hinzufügen',
    moreOne: 'Eins mehr – Menge Hafermilch',
    qty: 'Menge Hafermilch',
  },
  en: {
    orders: 'Orders',
    ready: 'Ready to send',
    lines: '1 line',
    remove: 'Remove Hafermilch',
    removed: 'Removed',
    add: 'Add from supplier',
    moreOne: 'One more – Quantity Hafermilch',
    qty: 'Quantity Hafermilch',
  },
} as const;

test('auto draft: low product at max order, edit, remove sticks, add from supplier', async ({
  app: page,
  appLocale,
}) => {
  const t = L[appLocale];
  await resetInstallation({ wipeData: true });
  await page.request.post('/api/unlock', { data: { pin: TEST_PIN } });
  await page.request.patch('/api/settings', { data: { locale: appLocale } });
  const supplier = await (
    await page.request.post('/api/suppliers', {
      data: { name: 'Molkerei Berg', channel: 'email', email: 'm@berg.example' },
    })
  ).json();
  const make = async (name: string, on_hand: string, max_order: string) =>
    (
      await page.request.post('/api/products', {
        data: {
          name,
          unit: 'L',
          supplier_id: supplier.id,
          on_hand,
          daily_use: '4',
          min_stock: '10',
          max_order,
        },
      })
    ).json();
  const milk = await make('Hafermilch', '15', '20');
  await make('Butter', '30', '6');

  // AC1: count 9 → the supplier is ready with a line of 20.
  await page.request.post(`/api/products/${milk.id}/counts`, { data: { quantity: '9' } });
  await page.goto('/orders');
  await expect(page.getByRole('heading', { name: t.ready })).toBeVisible();
  await page.getByRole('link', { name: /Molkerei Berg/ }).click();
  await expect(page.getByRole('heading', { name: 'Molkerei Berg', level: 1 })).toBeVisible();
  await page.waitForLoadState('networkidle');
  await expect(page.getByLabel(`${t.qty}: 20`, { exact: true })).toBeVisible();

  // −/+ by step.
  await page.getByRole('button', { name: t.moreOne }).click();
  await expect(page.getByLabel(`${t.qty}: 21`, { exact: true })).toBeVisible();

  // Add another product from the same supplier at its max order.
  await page.getByRole('button', { name: t.add }).click();
  await page.getByRole('button', { name: /Butter/ }).click();
  await expect(page.getByText('Butter')).toBeVisible();

  // AC2: remove with ×; a new low count does not bring it back.
  await page.getByRole('button', { name: t.remove }).click();
  await expect(page.getByRole('heading', { name: t.removed })).toBeVisible();
  await page.request.post(`/api/products/${milk.id}/counts`, { data: { quantity: '8' } });
  await page.reload();
  await expect(page.getByRole('heading', { name: t.removed })).toBeVisible();
  await expect(page.getByRole('button', { name: t.remove })).toHaveCount(0);
});
