/** Admin connection used to create per-file test databases from a migrated template. */
export const adminUrl =
  process.env.TEST_DATABASE_URL ??
  process.env.DATABASE_URL ??
  'postgres://pantry@localhost:54329/pantry';

export const TEMPLATE_DB = 'pantry_test_template';

export function urlForDatabase(name: string): string {
  const url = new URL(adminUrl);
  url.pathname = `/${name}`;
  return url.toString();
}
