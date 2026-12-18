import { drizzle, type PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { env } from '../env';
import * as schema from './schema';

export type Db = PostgresJsDatabase<typeof schema>;
/** A transaction handle has the same query surface as the database. */
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
export type DbOrTx = Db | Tx;

const globalForDb = globalThis as unknown as { pantrySql?: postgres.Sql; pantryDb?: Db };

export function sqlClient(): postgres.Sql {
  globalForDb.pantrySql ??= postgres(env().DATABASE_URL, { max: 10, onnotice: () => {} });
  return globalForDb.pantrySql;
}

export function db(): Db {
  globalForDb.pantryDb ??= drizzle(sqlClient(), { schema });
  return globalForDb.pantryDb;
}

/** Test hook: close and forget the pooled connection. */
export async function closeDb(): Promise<void> {
  await globalForDb.pantrySql?.end();
  globalForDb.pantrySql = undefined;
  globalForDb.pantryDb = undefined;
}
