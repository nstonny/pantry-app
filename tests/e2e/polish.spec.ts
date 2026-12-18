import { expect, resetInstallation, setAppLocale, test, TEST_PIN, unlock } from './fixtures/locale';

const PAGES = ['/brief', '/stock', '/orders', '/suppliers', '/settings'];

test.beforeEach(async ({ app, appLocale }) => {
  await resetInstallation({ wipeData: true });
  await unlock(app);
  await setAppLocale(app, appLocale);
  // Seed one supplier and one product with long German-style names so overflow shows up.
  const s = await (
    await app.request.post('/api/suppliers', {
      data: {
        name: 'Großhandelsgesellschaft Donaueschingen',
        channel: 'email',
        email: 'a@b.example',
      },
    })
  ).json();
  await app.request.post('/api/products', {
    data: {
      name: 'Haferdrink Barista Spezialverpackung',
      unit: 'L',
      supplier_id: s.id,
      on_hand: '3',
      daily_use: '4',
      min_stock: '10',
      max_order: '20',
    },
  });
});

test('T087/T088: lang follows locale, targets are 44px, nothing overflows at 320px', async ({
  app,
  appLocale,
}) => {
  await app.setViewportSize({ width: 320, height: 700 });
  for (const path of PAGES) {
    await app.goto(path);
    await app.waitForLoadState('networkidle');
    await expect(app.locator('html')).toHaveAttribute('lang', appLocale);

    const overflow = await app.evaluate(() => {
      const doc = document.documentElement;
      const wide = [...document.querySelectorAll('button, a, li, [role=tab]')]
        .filter((el) => el.getBoundingClientRect().right > doc.clientWidth + 1)
        .map((el) => (el.textContent ?? '').trim().slice(0, 40));
      return { page: doc.scrollWidth - doc.clientWidth, wide };
    });
    expect(overflow.page, `${path} scrolls horizontally`).toBeLessThanOrEqual(0);
    expect(overflow.wide, `${path} elements past the right edge`).toEqual([]);

    const small = await app.evaluate(() =>
      [
        ...document.querySelectorAll(
          'button, a[href], [role=radio], select, input:not([type=hidden])',
        ),
      ]
        .filter((el) => {
          const r = el.getBoundingClientRect();
          const style = getComputedStyle(el);
          // A checkbox is judged by the label that wraps it.
          const label = el instanceof HTMLInputElement ? el.closest('label') : null;
          if (label) return label.getBoundingClientRect().height < 43.5;
          return (
            r.width > 0 && style.visibility !== 'hidden' && (r.height < 43.5 || r.width < 43.5)
          );
        })
        .map((el) => `${el.tagName} "${(el.textContent ?? '').trim().slice(0, 30)}"`),
    );
    // Inline links inside running text are exempt from the 44px rule (WCAG 2.5.8).
    expect(small, `${path} targets under 44px`).toEqual([]);
  }
});

test('T090: lists render in under 1 s on throttled 4G', async ({ app }) => {
  const cdp = await app.context().newCDPSession(app);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 170,
    downloadThroughput: (1.6 * 1024 * 1024) / 8,
    uploadThroughput: (750 * 1024) / 8,
  });
  for (const path of ['/stock', '/suppliers', '/orders']) {
    const start = Date.now();
    await app.goto(path, { waitUntil: 'domcontentloaded' });
    await app.getByRole('heading', { level: 1 }).waitFor();
    expect(Date.now() - start, `${path} list time`).toBeLessThan(1000);
  }
});

test('T090: typing the PIN reaches the app in under 5 s (SC-009)', async ({
  browser,
  appLocale,
}) => {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await page.goto('/brief');
  await page.waitForLoadState('networkidle');
  const start = Date.now();
  await page.keyboard.type(TEST_PIN);
  await page.keyboard.press('Enter');
  await page.getByRole('navigation').waitFor();
  expect(Date.now() - start, `unlock time (${appLocale})`).toBeLessThan(5000);
  await ctx.close();
});
