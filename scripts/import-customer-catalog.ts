/**
 * One-off direct import of a customer catalog CSV (ERP export, `;`-separated) into the database:
 * `npm run db:import-catalog -- <file.csv>`. Creates the business (named after the file's Name1),
 * one product per unique Artikelnummer (code = Artikelnummer, name = Artikeltext1, opening stock 0)
 * under the "Nicht zugeordnet" supplier, and a fresh PIN. Refuses to run if a business with that
 * name already exists.
 */
import { readFileSync } from 'node:fs';
import { eq } from 'drizzle-orm';
import { parseCsv, CREATE_DEFAULTS } from '../src/server/admin/product-import';
import { pinLookup } from '../src/server/access/policy';
import { generateUniquePin } from '../src/server/access/service';
import { encryptField } from '../src/server/crypto/fields';
import { env } from '../src/server/env';
import { PLACEHOLDER_SUPPLIER_NAME } from '../src/server/placeholder-supplier';
import { db } from '../src/server/db/client';
import { business, product, supplier } from '../src/server/db/schema';

const file = process.argv[2];
if (!file) {
  console.error('Usage: npm run db:import-catalog -- <file.csv>');
  process.exit(1);
}

const [header, ...rows] = parseCsv(readFileSync(file, 'utf8')).filter((r) =>
  r.some((c) => c.trim()),
);
const col = (name: string) => {
  const i = header!.findIndex((h) => h.trim() === name);
  if (i < 0) throw new Error(`Column "${name}" not found`);
  return i;
};
const iName = col('Name1');
const iCode = col('Artikelnummer');
const iText = col('Artikeltext1');

const name = rows[0]![iName]!.trim();
const unique = new Map<string, string>();
let duplicates = 0;
for (const r of rows) {
  const code = r[iCode]!.trim();
  const text = r[iText]!.trim();
  if (!code || !text) continue;
  if (unique.has(code)) duplicates++;
  else unique.set(code, text);
}

const [existing] = await db().select().from(business).where(eq(business.name, name));
if (existing) throw new Error(`A business named "${name}" already exists (${existing.id})`);

// Contact details are not in the CSV; the admin fills them in afterwards (business detail page).
const pin = await generateUniquePin();
const [created] = await db()
  .insert(business)
  .values({
    name,
    locale: 'de',
    setupCompletedAt: new Date(),
    pinLookup: pinLookup(pin, env().PANTRY_DATA_KEY ?? ''),
    pinEnc: encryptField(pin),
    pinChangedAt: new Date(),
  })
  .returning({ id: business.id });

await db().transaction(async (tx) => {
  const [sup] = await tx
    .insert(supplier)
    .values({
      businessId: created!.id,
      name: PLACEHOLDER_SUPPLIER_NAME.de,
      channel: 'email',
      language: 'de',
    })
    .returning({ id: supplier.id });
  await tx.insert(product).values(
    [...unique].map(([code, text]) => ({
      businessId: created!.id,
      code,
      name: text,
      unit: 'Stk',
      supplierId: sup!.id,
      onHand: '0',
      dailyUse: CREATE_DEFAULTS.usage,
      minStock: CREATE_DEFAULTS.min,
      maxOrder: CREATE_DEFAULTS.max,
    })),
  );
});

console.log(`Business "${name}" (${created!.id})`);
console.log(`Products: ${unique.size} created, ${duplicates} duplicate rows skipped`);
console.log(`PIN: ${pin}`);
process.exit(0);
