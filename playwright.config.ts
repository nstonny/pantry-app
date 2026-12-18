import { defineConfig, devices } from '@playwright/test';
import { E2E_DATA_KEY, e2eDatabaseUrl } from './tests/e2e/fixtures/db';
import type { LocaleFixtureOptions } from './tests/e2e/fixtures/locale';

const port = Number(process.env.E2E_PORT ?? 3100);
const baseURL = process.env.E2E_BASE_URL ?? `http://localhost:${port}`;

export default defineConfig<LocaleFixtureOptions>({
  testDir: 'tests/e2e',
  globalSetup: './tests/e2e/global-setup.ts',
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL,
    // The app ignores the browser language (FR-023); keep it English in both projects to prove it.
    locale: 'en-US',
    trace: 'off',
    // Use an installed browser where Playwright ships none (e.g. PW_CHANNEL=chrome on macOS 13).
    ...(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {}),
  },
  // App language matrix: each journey runs once in German and once in English.
  projects: [
    {
      name: 'de',
      use: {
        ...devices['iPhone 13'],
        defaultBrowserType: 'chromium',
        appLocale: 'de',
        locale: 'en-US',
      },
    },
    {
      name: 'en',
      use: {
        ...devices['iPhone 13'],
        defaultBrowserType: 'chromium',
        appLocale: 'en',
        locale: 'en-US',
      },
    },
  ],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: `npx tsx -e "import('./tests/e2e/global-setup.ts').then((m) => m.default())" && npm run build && npx next start -p ${port}`,
        url: `${baseURL}/unlock`,
        timeout: 240_000,
        reuseExistingServer: !process.env.CI,
        env: {
          SMTP_HOST: 'localhost',
          SMTP_PORT: '11025',
          ...process.env,
          DATABASE_URL: e2eDatabaseUrl(),
          PANTRY_DATA_KEY: E2E_DATA_KEY,
          PORT: String(port),
          PANTRY_INSECURE_COOKIES: '1',
        } as Record<string, string>,
      },
});
