import { test as base, expect, type Page } from '@playwright/test';
import postgres from 'postgres';
import { pinLookup } from '../../../src/server/access/policy';
import { E2E_DATA_KEY, e2eDatabaseUrl } from './db';

export type AppLocale = 'de' | 'en';

export interface LocaleFixtureOptions {
  /** App language for this Playwright project. The browser `locale` stays en-US on purpose. */
  appLocale: AppLocale;
}

interface Fixtures {
  /** Resets the installation to a completed setup, unlocks the page and sets the app language. */
  app: Page;
}

/** The 6-digit PIN of the e2e business. */
export const TEST_PIN = '246810';
const databaseUrl = e2eDatabaseUrl();

async function withDb<T>(fn: (sql: postgres.Sql) => Promise<T>): Promise<T> {
  const sql = postgres(databaseUrl, { max: 1, onnotice: () => {} });
  try {
    return await fn(sql);
  } finally {
    await sql.end();
  }
}

/**
 * Clears devices, attempts and business data and (re)sets the one e2e business: a completed setup
 * with TEST_PIN as its PIN. Other businesses are removed so the PIN stays unique.
 */
export async function resetInstallation(opts: { wipeData?: boolean } = {}): Promise<void> {
  await withDb(async (sql) => {
    await sql`delete from device_unlock`;
    await sql`delete from unlock_attempt`;
    await sql`delete from business where id <> (select id from business order by created_at limit 1)`;
    await sql`update business set pin_lookup = ${pinLookup(TEST_PIN, E2E_DATA_KEY)}, pin_hash = '', deactivated_at = null`;
    if (opts.wipeData) {
      await sql`delete from brief`;
      await sql`delete from job_run`;
      await sql`delete from send_attempt`;
      await sql`delete from stock_movement`;
      await sql`delete from order_line`;
      await sql`delete from "order"`;
      await sql`delete from product`;
      await sql`delete from supplier`;
    }
    await sql`
      update business set
        name = 'Café Linde', time_zone = 'Europe/Berlin', brief_time = '06:15',
        alert_channel = 'email', alert_email = 'owner@example.com',
        contact_person = 'Mara', delivery_address = 'Lindenstraße 1, 10969 Berlin',
        locale = 'de', setup_completed_at = now()`;
  });
}

export async function unlock(page: Page, pin = TEST_PIN): Promise<void> {
  const res = await page.request.post('/api/unlock', { data: { pin } });
  expect(res.status(), 'unlock with the test PIN').toBe(204);
}

export async function setAppLocale(page: Page, locale: AppLocale): Promise<void> {
  const res = await page.request.patch('/api/settings', { data: { locale } });
  expect(res.ok(), 'set app language').toBe(true);
}

export const test = base.extend<Fixtures & LocaleFixtureOptions>({
  appLocale: ['de', { option: true }],
  app: async ({ page, appLocale }, use) => {
    await resetInstallation();
    await unlock(page);
    await setAppLocale(page, appLocale);
    await use(page);
  },
});

export { expect };
