import { resolve } from 'node:path';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';
import { e2eDatabaseUrl } from './fixtures/db';

/** Creates the e2e database on first use and applies migrations to it. */
export default async function globalSetup() {
  const target = new URL(e2eDatabaseUrl());
  const name = target.pathname.slice(1);
  const admin = new URL(target);
  admin.pathname = '/postgres';
  const sqlAdmin = postgres(admin.toString(), { max: 1, onnotice: () => {} });
  try {
    const found = await sqlAdmin`select 1 from pg_database where datname = ${name}`;
    if (found.length === 0) await sqlAdmin.unsafe(`create database "${name}"`);
  } finally {
    await sqlAdmin.end();
  }
  const sql = postgres(target.toString(), { max: 1, onnotice: () => {} });
  try {
    await migrate(drizzle(sql), {
      migrationsFolder: resolve(import.meta.dirname, '../../drizzle'),
    });
    // The e2e server uses a fixed data key (fixtures/db.ts). Contact details encrypted under an
    // older key would not decrypt, so every run starts from empty business data.
    for (const table of [
      'brief',
      'job_run',
      'send_attempt',
      'stock_movement',
      'order_line',
      '"order"',
      'product',
      'supplier',
      'push_subscription',
      'device_unlock',
      'idempotency_key',
    ]) {
      await sql.unsafe(`delete from ${table}`);
    }
    await sql`update business set whatsapp_enc = null`;
  } finally {
    await sql.end();
  }
}
