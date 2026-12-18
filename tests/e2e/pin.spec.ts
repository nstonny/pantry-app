import { expect, resetInstallation, setAppLocale, test, TEST_PIN, unlock } from './fixtures/locale';

const text = {
  de: {
    title: 'PIN eingeben',
    wrong: 'Falsche PIN',
    tooMany: /Zu viele Versuche\. Bitte in 15 Minuten/,
    settings: 'Einstellungen',
    lock: 'Sperren',
    orders: 'Bestellungen',
  },
  en: {
    title: 'Enter PIN',
    wrong: 'Wrong PIN',
    tooMany: /Too many attempts\. Try again in 15 minutes/,
    settings: 'Settings',
    lock: 'Lock',
    orders: 'Orders',
  },
} as const;

async function typePin(page: import('@playwright/test').Page, pin: string) {
  for (const digit of pin) await page.getByRole('button', { name: digit, exact: true }).click();
}

test.describe('PIN access', () => {
  test.beforeEach(async ({ page, appLocale }) => {
    await resetInstallation();
    // Set the app language from an unlocked context, then lock again. Only the unlock is removed:
    // the PIN picks the business, so a locked device shows the language it last saw (a device that
    // never unlocked shows German).
    await unlock(page);
    await setAppLocale(page, appLocale);
    await page.context().clearCookies({ name: 'pantry_device' });
  });

  test('locked device sees the PIN screen in the app language, not the browser language', async ({
    page,
    appLocale,
  }) => {
    await page.goto('/orders');
    await page.waitForLoadState('networkidle');
    await expect(page).toHaveURL(/\/unlock\?next=%2Forders/);
    await expect(page.getByRole('heading', { name: text[appLocale].title })).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('lang', appLocale);
  });

  test('wrong PIN shows an error, right PIN lands on the requested screen', async ({
    page,
    appLocale,
  }) => {
    await page.goto('/orders');
    await page.waitForLoadState('networkidle');
    await typePin(page, '000000');
    await page.getByRole('button', { name: appLocale === 'de' ? 'Entsperren' : 'Unlock' }).click();
    await expect(page.getByText(text[appLocale].wrong)).toBeVisible();

    await typePin(page, TEST_PIN);
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/orders$/);
    await expect(page.getByRole('heading', { name: text[appLocale].orders })).toBeVisible();
  });

  test('five wrong PINs lock the screen with the wait time', async ({ page, appLocale }) => {
    await page.goto('/unlock');
    await page.waitForLoadState('networkidle');
    for (let i = 0; i < 5; i++) {
      await page.keyboard.type('000000');
      await page.keyboard.press('Enter');
      await expect(
        page.getByText(i < 4 ? text[appLocale].wrong : text[appLocale].tooMany),
      ).toBeVisible();
    }
    await expect(page.getByRole('button', { name: '1', exact: true })).toBeDisabled();
  });

  test('Lock in Settings returns to the PIN screen', async ({ page, appLocale }) => {
    await unlock(page);
    await page.goto('/settings');
    await page.waitForLoadState('networkidle');
    await expect(
      page.getByRole('heading', { name: text[appLocale].settings, level: 1 }),
    ).toBeVisible();
    await page.getByRole('button', { name: text[appLocale].lock }).click();
    await expect(page).toHaveURL(/\/unlock/);
    await page.goto('/brief');
    await page.waitForLoadState('networkidle');
    await expect(page).toHaveURL(/\/unlock\?next=%2Fbrief/);
  });
});

test('language switch in Settings applies at once and back', async ({ app: page, appLocale }) => {
  await page.goto('/settings');
  await page.waitForLoadState('networkidle');
  const other = appLocale === 'de' ? 'en' : 'de';
  await page.getByRole('radio', { name: other === 'en' ? 'English' : 'Deutsch' }).click();
  await expect(page.getByRole('heading', { name: text[other].settings, level: 1 })).toBeVisible();
  await expect(page.getByRole('link', { name: text[other].orders })).toBeVisible();
  await page.getByRole('radio', { name: appLocale === 'en' ? 'English' : 'Deutsch' }).click();
  await expect(
    page.getByRole('heading', { name: text[appLocale].settings, level: 1 }),
  ).toBeVisible();
});
