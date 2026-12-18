import { resolve } from 'node:path';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';
import { adminUrl, TEMPLATE_DB, urlForDatabase } from './db-url';

/** Builds a migrated template database once; each test file clones it (tests/integration/setup.ts). */
export default async function setup() {
  const admin = postgres(adminUrl, { max: 1, onnotice: () => {} });
  try {
    const stale = await admin`select datname from pg_database where datname like 'pantry_test_%'`;
    for (const { datname } of stale)
      await admin.unsafe(`drop database if exists "${datname}" with (force)`);
    await admin.unsafe(`create database "${TEMPLATE_DB}"`);
  } finally {
    await admin.end();
  }
  const sql = postgres(urlForDatabase(TEMPLATE_DB), { max: 1, onnotice: () => {} });
  try {
    await migrate(drizzle(sql), {
      migrationsFolder: resolve(import.meta.dirname, '../../drizzle'),
    });
  } finally {
    await sql.end();
  }
}
