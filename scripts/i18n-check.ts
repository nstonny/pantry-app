import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { checkCatalogues, type Catalogue } from './lib/i18n-check';

const root = resolve(import.meta.dirname, '..');
const read = <T>(file: string): T =>
  JSON.parse(readFileSync(resolve(root, 'messages', file), 'utf8')) as T;

const { errors } = checkCatalogues(
  read<Catalogue>('de.json'),
  read<Catalogue>('en.json'),
  read<string[]>('same-in-both.json'),
);

if (errors.length > 0) {
  console.error(`i18n:check failed with ${errors.length} problem(s):`);
  for (const error of errors) console.error(`  - ${error}`);
  process.exit(1);
}
console.log('i18n:check passed');
