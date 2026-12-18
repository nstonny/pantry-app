import { expect, resetInstallation, test, TEST_PIN } from './fixtures/locale';

const L = {
  de: {
    count: 'Zählen',
    save: 'Zählung speichern',
    done: 'Fertig',
    variance: 'Abweichung: −6',
    atMin: 'Am Minimum',
    decimal: '1,5 L',
  },
  en: {
    count: 'Count',
    save: 'Save count',
    done: 'Done',
    variance: 'Variance: −6',
    atMin: 'At minimum',
    decimal: '1.5 L',
  },
} as const;

test('a count below minimum puts the product first under At minimum', async ({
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
  const make = async (name: string, on_hand: string) =>
    (
      await page.request.post('/api/products', {
        data: {
          name,
          unit: 'L',
          supplier_id: supplier.id,
          on_hand,
          daily_use: '4',
          min_stock: '10',
          max_order: '20',
        },
      })
    ).json();
  await make('Apfelsaft', '12');
  const milk = await make('Hafermilch', '15');

  await page.goto(`/stock/${milk.id}`);
  await page.getByRole('link', { name: t.count }).click();
  await page.waitForLoadState('networkidle');
  await page.keyboard.type('9');
  await page.getByRole('button', { name: t.save }).click();
  await expect(page.getByText(t.variance)).toBeVisible();

  await page.goto('/stock?filter=at_minimum');
  const rows = page.getByRole('main').or(page.locator('body')).getByRole('listitem');
  await expect(rows.first()).toContainText('Hafermilch');
  await expect(page.getByRole('link', { name: /Apfelsaft/ })).toHaveCount(0);

  // Comma and point are both read as 1.5 and shown in the app language.
  for (const typed of ['1,5', '1.5']) {
    await page.goto(`/stock/${milk.id}/count`);
    await page.waitForLoadState('networkidle');
    await page.keyboard.type(typed);
    await page.getByRole('button', { name: t.save }).click();
    await expect(page.getByRole('button', { name: t.done })).toBeVisible();
    await page.goto(`/stock/${milk.id}`);
    await expect(page.getByText(t.decimal, { exact: true })).toBeVisible();
  }
});
