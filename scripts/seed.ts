/**
 * Optional sample data: 4 suppliers and 13 products for a small café (`npm run db:seed`).
 * Seeds one business: `npm run db:seed -- <business id>` (or no argument when there is exactly one).
 * Safe to re-run: does nothing when that business already has suppliers.
 */
import { closeDb, db } from '../src/server/db/client';
import { business, supplier } from '../src/server/db/schema';
import { eq } from 'drizzle-orm';
import { withBusiness } from '../src/server/tenant';
import { createProduct } from '../src/server/services/products';
import { createSupplier } from '../src/server/services/suppliers';

interface SeedProduct {
  name: string;
  unit: string;
  on_hand: string;
  daily_use: string;
  min_stock: string;
  max_order: string;
  step: string;
}

const SUPPLIERS: Array<{
  name: string;
  lead_days: number;
  cutoff: string;
  usual_delivery: string;
  channel: 'email' | 'whatsapp';
  language: 'de' | 'en';
  email?: string;
  whatsapp?: string;
  products: SeedProduct[];
}> = [
  {
    name: 'Molkerei Berg',
    lead_days: 1,
    cutoff: '14:00',
    usual_delivery: 'Mo, Mi, Fr',
    channel: 'email',
    language: 'de',
    email: 'bestellung@molkerei-berg.example',
    products: [
      p('Vollmilch', 'L', '18', '6', '12', '48', '6'),
      p('Hafermilch', 'L', '9', '3', '6', '24', '6'),
      p('Sahne', 'L', '4', '1', '2', '10', '1'),
    ],
  },
  {
    name: 'Bäckerei Sonnenschein',
    lead_days: 1,
    cutoff: '16:00',
    usual_delivery: 'täglich',
    channel: 'whatsapp',
    language: 'de',
    whatsapp: '+4930123456701',
    products: [
      p('Brötchen', 'Stück', '60', '40', '50', '200', '10'),
      p('Croissants', 'Stück', '24', '12', '20', '60', '6'),
      p('Landbrot', 'Stück', '6', '3', '4', '12', '1'),
    ],
  },
  {
    name: 'Kaffeerösterei Nord',
    lead_days: 3,
    cutoff: '12:00',
    usual_delivery: 'Di, Do',
    channel: 'email',
    language: 'en',
    email: 'orders@roesterei-nord.example',
    products: [
      p('Espresso-Bohnen', 'kg', '8', '1.5', '5', '20', '1'),
      p('Filterkaffee', 'kg', '3', '0.5', '2', '10', '1'),
      p('Kakaopulver', 'kg', '1.5', '0.2', '1', '4', '0.5'),
    ],
  },
  {
    name: 'Gemüse Hof Linde',
    lead_days: 1,
    cutoff: '15:00',
    usual_delivery: 'Mo, Do',
    channel: 'whatsapp',
    language: 'de',
    whatsapp: '+4930123456702',
    products: [
      p('Zitronen', 'kg', '2', '0.5', '1.5', '6', '0.5'),
      p('Minze', 'Bund', '3', '1', '2', '8', '1'),
      p('Avocados', 'Stück', '10', '4', '8', '30', '5'),
      p('Tomaten', 'kg', '4', '1', '2', '10', '0.5'),
    ],
  },
];

function p(
  name: string,
  unit: string,
  on_hand: string,
  daily_use: string,
  min_stock: string,
  max_order: string,
  step: string,
): SeedProduct {
  return { name, unit, on_hand, daily_use, min_stock, max_order, step };
}

async function seedBusiness(id: string): Promise<void> {
  const existing = await db()
    .select({ id: supplier.id })
    .from(supplier)
    .where(eq(supplier.businessId, id))
    .limit(1);
  if (existing.length > 0) {
    console.log('Suppliers already exist; seed skipped.');
    return;
  }
  let products = 0;
  for (const { products: items, email, whatsapp, ...fields } of SUPPLIERS) {
    const created = await createSupplier({
      ...fields,
      email: email ?? null,
      whatsapp: whatsapp ?? null,
      // Required when a supplier uses WhatsApp and the business has no number yet.
      business_whatsapp: fields.channel === 'whatsapp' ? '+4930123456700' : null,
    });
    for (const item of items) {
      await createProduct({ ...item, supplier_id: created.id });
      products += 1;
    }
  }
  console.log(`Seeded ${SUPPLIERS.length} suppliers and ${products} products.`);
}

async function main(): Promise<void> {
  const all = await db().select({ id: business.id }).from(business);
  const id = process.argv[2] ?? (all.length === 1 ? all[0]!.id : undefined);
  if (!id) throw new Error('Pass the business id: npm run db:seed -- <business id>');
  await withBusiness(id, () => seedBusiness(id));
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => closeDb());
