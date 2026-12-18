import { expect, resetInstallation, test, TEST_PIN, unlock } from './fixtures/locale';

// This spec drives the language itself, so it runs once (in the de project).
test.skip(
  ({ appLocale }) => appLocale !== 'de',
  'language switching is tested from the German default',
);

test('a browser set to English still starts German; the switch applies everywhere; 1,5 and 1.5 both parse', async ({
  page,
  browser,
}) => {
  await resetInstallation({ wipeData: true });
  // Browser locale is en-US (playwright.config.ts) and Accept-Language says English.
  await page.setExtraHTTPHeaders({ 'Accept-Language': 'en-US,en;q=0.9' });
  await page.goto('/brief');
  await page.waitForLoadState('networkidle');
  await expect(page.getByRole('heading', { name: 'PIN eingeben' })).toBeVisible();
  await page.keyboard.type(TEST_PIN);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Bericht', level: 1 })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'de');

  // Switch to English in Settings: applies at once, without a reload.
  await page.getByRole('navigation').getByRole('link', { name: 'Einstellungen' }).click();
  await page.waitForLoadState('networkidle');
  const marker = await page.evaluate(
    () => ((window as unknown as { __noReload: number }).__noReload = Date.now()),
  );
  await page.getByRole('radio', { name: 'English' }).click();
  await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible();
  await expect(page.getByRole('navigation').getByRole('link', { name: 'Orders' })).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { __noReload?: number }).__noReload)).toBe(
    marker,
  );

  // A second browser (another device) also opens in English.
  const other = await browser.newContext({ locale: 'de-DE' });
  const otherPage = await other.newPage();
  await unlock(otherPage);
  await otherPage.goto('/brief');
  await expect(otherPage.getByRole('heading', { name: 'Brief', level: 1 })).toBeVisible();
  await other.close();

  // Decimal entry: comma and point are both read as 1.5, shown per language.
  const s = await (
    await page.request.post('/api/suppliers', {
      data: { name: 'Hof', channel: 'email', email: 'h@hof.example' },
    })
  ).json();
  const p = await (
    await page.request.post('/api/products', {
      data: {
        name: 'Butter',
        unit: 'kg',
        supplier_id: s.id,
        on_hand: '5',
        daily_use: '1',
        min_stock: '1',
        max_order: '4',
      },
    })
  ).json();
  for (const [locale, typed, shown] of [
    ['en', '1,5', '1.5 kg'],
    ['en', '1.5', '1.5 kg'],
    ['de', '1.5', '1,5 kg'],
    ['de', '1,5', '1,5 kg'],
  ] as const) {
    await page.request.patch('/api/settings', { data: { locale } });
    await page.goto(`/stock/${p.id}/count`);
    await page.waitForLoadState('networkidle');
    await page.keyboard.type(typed);
    await page
      .getByRole('button', { name: locale === 'de' ? 'Zählung speichern' : 'Save count' })
      .click();
    await expect(
      page.getByRole('button', { name: locale === 'de' ? 'Fertig' : 'Done' }),
    ).toBeVisible();
    await page.goto(`/stock/${p.id}`);
    await page.waitForLoadState('networkidle');
    await expect(page.getByText(shown, { exact: true })).toBeVisible();
  }
});
