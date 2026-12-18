/**
 * E2E tests run against their own database (default `pantry_e2e`), never the development one,
 * because the fixtures reset and wipe business data. Override with E2E_DATABASE_URL.
 */
export const E2E_DB_NAME = 'pantry_e2e';

export function e2eDatabaseUrl(): string {
  if (process.env.E2E_DATABASE_URL) return process.env.E2E_DATABASE_URL;
  const url = new URL(process.env.DATABASE_URL ?? 'postgres://pantry@localhost:54329/pantry');
  url.pathname = `/${E2E_DB_NAME}`;
  return url.toString();
}

/** Fixed 32-byte data key for the e2e server and fixtures (the PIN lookup is keyed with it). */
export const E2E_DATA_KEY = Buffer.alloc(32, 9).toString('base64');
