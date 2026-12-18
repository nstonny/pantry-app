import { expect, resetInstallation, test, TEST_PIN } from './fixtures/locale';

const L = {
  de: {
    brief: 'Bericht',
    stock: 'Bestand',
    settings: 'Einstellungen',
    listen: 'Vorlesen',
    stop: 'Vorlesen beenden',
    lang: 'de-DE',
    spoken: 'Am oder unter dem Minimum: Hafermilch.',
    summary: /^1 Artikel ist am Minimum\./,
    switchLabel: 'Bericht beim Öffnen vorlesen',
  },
  en: {
    brief: 'Brief',
    stock: 'Stock',
    settings: 'Settings',
    listen: 'Read aloud',
    stop: 'Stop reading',
    lang: 'en-GB',
    spoken: 'At or below minimum: Hafermilch.',
    summary: /^1 item is at minimum\./,
    switchLabel: 'Read the brief aloud when I open it',
  },
} as const;

declare global {
  interface Window {
    __spoken: { text: string; lang: string }[];
    __cancels: number;
    /** A reading was started and has not been cancelled since. */
    __playing: boolean;
  }
}

test('Brief reads itself aloud in the app language when the tab is tapped, and can be switched off', async ({
  app: page,
  appLocale,
}) => {
  const t = L[appLocale];
  // Record what the browser is asked to say; a real voice would make the test depend on the machine.
  await page.addInitScript(() => {
    window.__spoken = [];
    window.__cancels = 0;
    class FakeUtterance {
      lang = '';
      voice = null;
      onstart: (() => void) | null = null;
      onend: (() => void) | null = null;
      onerror: (() => void) | null = null;
      constructor(public text: string) {}
    }
    const synth = {
      getVoices: () => [],
      cancel: () => void window.__cancels++,
      speak: (u: FakeUtterance) => {
        if (u.text.trim()) window.__spoken.push({ text: u.text, lang: u.lang });
      },
    };
    Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true });
    Object.defineProperty(window, 'SpeechSynthesisUtterance', {
      value: FakeUtterance,
      configurable: true,
    });
  });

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

  const nav = page.getByRole('navigation');
  await page.goto('/stock');
  await page.waitForLoadState('networkidle');
  expect(await page.evaluate(() => window.__spoken)).toEqual([]);

  // Tapping the Brief tab from another screen reads the summary, then the product names only.
  await nav.getByRole('link', { name: t.brief }).click();
  await expect(page.getByTestId('brief-summary')).toHaveText(t.summary);
  await expect.poll(() => page.evaluate(() => window.__spoken.length)).toBe(1);
  const said = (await page.evaluate(() => window.__spoken))[0]!;
  expect(said.lang).toBe(t.lang);
  expect(said.text).toMatch(t.summary);
  expect(said.text.endsWith(t.spoken)).toBe(true);
  expect(said.text).not.toMatch(/\d+\s?L\b/); // no quantities for the products

  // Tapping the tab again reads it again; leaving the tab stops it.
  await nav.getByRole('link', { name: t.brief }).click();
  await expect.poll(() => page.evaluate(() => window.__spoken.length)).toBe(2);
  const cancels = await page.evaluate(() => window.__cancels);
  await nav.getByRole('link', { name: t.stock }).click();
  await expect.poll(() => page.evaluate(() => window.__cancels)).toBeGreaterThan(cancels);

  // The Settings switch turns the tap-to-read off; the Listen button still works.
  await nav.getByRole('link', { name: t.settings }).click();
  await page.getByLabel(t.switchLabel).uncheck();
  await nav.getByRole('link', { name: t.brief }).click();
  await expect(page.getByTestId('brief-summary')).toHaveText(t.summary);
  expect(await page.evaluate(() => window.__spoken.length)).toBe(2);
  await page.getByRole('button', { name: t.listen }).click();
  await expect.poll(() => page.evaluate(() => window.__spoken.length)).toBe(3);
});

type SpeechMode = 'allow' | 'refuseFirst' | 'unlockFirst';

// A fake speechSynthesis. `refuseFirst`: the first reading is refused the way a browser refuses
// speech on a page that has had no tap. `unlockFirst`: like Safari, nothing may be spoken until
// a (silent) utterance was spoken earlier on the same page, from inside a tap.
async function stubSpeech(page: import('@playwright/test').Page, mode: SpeechMode) {
  await page.addInitScript((m) => {
    window.__spoken = [];
    window.__cancels = 0;
    window.__playing = false;
    let allowed = m === 'allow';
    let refusedOnce = m !== 'refuseFirst';
    class FakeUtterance {
      lang = '';
      voice = null;
      volume = 1;
      onstart: (() => void) | null = null;
      onend: (() => void) | null = null;
      onerror: ((e: { error: string }) => void) | null = null;
      constructor(public text: string) {}
    }
    const synth = {
      getVoices: () => [],
      cancel: () => {
        window.__cancels++;
        window.__playing = false;
      },
      speak: (u: FakeUtterance) => {
        if (!u.text.trim()) {
          allowed = true;
          return;
        }
        if (!allowed || !refusedOnce) {
          refusedOnce = true;
          setTimeout(() => u.onerror?.({ error: 'not-allowed' }), 0);
          return;
        }
        window.__spoken.push({ text: u.text, lang: u.lang });
        window.__playing = true;
        setTimeout(() => u.onstart?.(), 0);
      },
    };
    Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true });
    Object.defineProperty(window, 'SpeechSynthesisUtterance', {
      value: FakeUtterance,
      configurable: true,
    });
  }, mode);
}

async function seedBrief(page: import('@playwright/test').Page, appLocale: 'de' | 'en') {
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
  await page.request.post('/api/lock');
}

const unlockCases: [SpeechMode, string][] = [
  ['allow', ''],
  ['unlockFirst', ' (Safari: speech must be unlocked inside the tap)'],
  ['refuseFirst', ' (browser refuses until the first tap)'],
];
for (const [mode, suffix] of unlockCases) {
  test(`Brief is read aloud after unlocking the device${suffix}`, async ({
    app: page,
    appLocale,
  }) => {
    const t = L[appLocale];
    await stubSpeech(page, mode);
    await seedBrief(page, appLocale);

    await page.goto('/brief');
    await page.waitForLoadState('networkidle');
    await page.keyboard.type(TEST_PIN);
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('brief-summary')).toHaveText(t.summary);
    // Moving on without a page reload must still switch the screen to the business language.
    await expect(
      page.getByRole('button', { name: new RegExp(`^(${t.listen}|${t.stop})$`) }),
    ).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('lang', appLocale);

    if (mode === 'refuseFirst') {
      // Nothing is said until the person touches the screen.
      await page.waitForTimeout(300);
      expect(await page.evaluate(() => window.__spoken.length)).toBe(0);
      await page.getByTestId('brief-summary').click({ force: true });
    }
    await expect.poll(() => page.evaluate(() => window.__spoken.length)).toBe(1);
    const said = (await page.evaluate(() => window.__spoken))[0]!;
    expect(said.lang).toBe(t.lang);
    expect(said.text.endsWith(t.spoken)).toBe(true);
    // ...and it keeps going: nothing on the screen cancels the reading a moment later.
    await page.waitForTimeout(800);
    expect(await page.evaluate(() => window.__playing)).toBe(true);
  });
}

test('Brief is not read after unlocking when tap-to-read is switched off', async ({
  app: page,
  appLocale,
}) => {
  const t = L[appLocale];
  await stubSpeech(page, 'allow');
  await seedBrief(page, appLocale);
  await page.goto('/brief');
  await page.evaluate(() => localStorage.setItem('pantry.readBrief', 'off'));
  await page.waitForLoadState('networkidle');
  await page.keyboard.type(TEST_PIN);
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('brief-summary')).toHaveText(t.summary);
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => window.__spoken.length)).toBe(0);
});

test('Settings hides the read-aloud switch in a browser without speech support', async ({
  app: page,
  appLocale,
}) => {
  const t = L[appLocale];
  await page.addInitScript(() => {
    Object.defineProperty(window, 'speechSynthesis', { value: undefined, configurable: true });
    delete (window as unknown as Record<string, unknown>).speechSynthesis;
  });
  await page.goto('/settings');
  await page.waitForLoadState('networkidle');
  await expect(page.getByRole('heading', { name: t.settings, level: 1 })).toBeVisible();
  await expect(page.getByLabel(t.switchLabel)).toHaveCount(0);
  await page.goto('/brief');
  await expect(page.getByRole('button', { name: t.listen })).toHaveCount(0);
});
