import { and, eq, ne } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { POST as importRoute } from '@/app/api/admin/businesses/[id]/products/route';
import { POST as createBusinessRoute } from '@/app/api/admin/businesses/route';
import { GET as templateRoute } from '@/app/api/admin/products/template/route';
import { POST as signIn } from '@/app/api/admin/sign-in/route';
import { hashPassword } from '@/server/admin/password';
import { templateFile } from '@/server/admin/product-import';
import { db } from '@/server/db/client';
import {
  adminAudit,
  adminSession,
  adminUser,
  business,
  product,
  stockMovement,
  supplier,
} from '@/server/db/schema';
import { NextRequest } from 'next/server';
import {
  noParams,
  request,
  setCookie,
  setupTestDatabase,
  testBusinessId,
  withParams,
} from './setup';

setupTestDatabase();

const CSRF = { 'x-requested-with': 'pantry-admin' };
let cookie = '';
let id = '';

beforeEach(async () => {
  await db().delete(adminAudit);
  await db().delete(adminSession);
  await db().delete(adminUser);
  await db().delete(business).where(ne(business.id, testBusinessId()));
  await db().delete(product);
  await db().delete(supplier);
  await db()
    .insert(adminUser)
    .values({ username: 'ada', passwordHash: await hashPassword('pw-pw-pw-pw') });
  const res = await signIn(
    request('POST', '/api/admin/sign-in', {
      body: { username: 'ada', password: 'pw-pw-pw-pw' },
      headers: CSRF,
    }),
    noParams,
  );
  cookie = `pantry_admin=${setCookie(res, 'pantry_admin')!.value}`;
  const made = await (
    await createBusinessRoute(
      request('POST', '/api/admin/businesses', {
        cookie,
        headers: CSRF,
        body: {
          business_name: 'Café Neu',
          time_zone: 'Europe/Berlin',
          brief_time: '06:15',
          alert_channel: 'email',
          alert_email: 'a@example.com',
          contact_person: 'J',
          delivery_address: 'X 1',
          generate_pin: true,
        },
      }),
      noParams,
    )
  ).json();
  id = made.id;
});

function upload(
  name: string,
  content: string | Buffer,
  fields: Record<string, string>,
  target = id,
  c = cookie,
) {
  const form = new FormData();
  form.set(
    'file',
    new File(
      [new Uint8Array(typeof content === 'string' ? Buffer.from(content, 'utf8') : content)],
      name,
    ),
  );
  for (const [k, v] of Object.entries(fields)) form.set(k, v);
  const req = new NextRequest(
    new URL(`/api/admin/businesses/${target}/products`, 'http://localhost:3000'),
    {
      method: 'POST',
      headers: { cookie: c, ...CSRF },
      body: form,
    },
  );
  return importRoute(req, withParams({ id: target }));
}

const CREATE = 'Product ID;Product name;Opening stock;Minimum stock;Daily usage;Maximum order\n';
const mine = () => db().select().from(product).where(eq(product.businessId, id));

describe('create upload', () => {
  it('preview shows counts and writes nothing', async () => {
    const res = await upload(
      'p.csv',
      CREATE + 'M-1;Milch;12,5;2;1;10\nM-2;Käse;3;;;\n;oops;1;;;\n',
      { kind: 'create', mode: 'preview' },
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      ok: true,
      create: 2,
      update: 0,
      rejected: 1,
      errors: [{ row: 4, code: 'required' }],
    });
    expect(await mine()).toHaveLength(0);
  });

  it('imports with umlauts, decimal comma, defaults, a counted opening stock and a placeholder supplier', async () => {
    const res = await upload('p.csv', CREATE + 'M-1;Käsespätzle Ä;12,5;2;1,5;10\nM-2;Salz;3;;;\n', {
      kind: 'create',
      mode: 'import',
    });
    expect(await res.json()).toMatchObject({ created: 2, rejected: 0, imported: true });
    const rows = await mine();
    const m1 = rows.find((p) => p.code === 'M-1')!;
    expect(m1).toMatchObject({
      name: 'Käsespätzle Ä',
      onHand: '12.500',
      dailyUse: '1.500',
      minStock: '2.000',
      maxOrder: '10.000',
    });
    expect(m1.lastCountedAt).not.toBeNull();
    const m2 = rows.find((p) => p.code === 'M-2')!;
    expect(m2).toMatchObject({ minStock: '0.000', dailyUse: '1.000', maxOrder: '1.000' });
    const moves = await db().select().from(stockMovement).where(eq(stockMovement.productId, m1.id));
    expect(moves).toMatchObject([
      { kind: 'count', quantityBefore: '0.000', quantityAfter: '12.500' },
    ]);
    const sups = await db().select().from(supplier).where(eq(supplier.businessId, id));
    expect(sups).toHaveLength(1);
    expect(sups[0]!.name).toBe('Nicht zugeordnet');
    expect(rows.every((p) => p.supplierId === sups[0]!.id)).toBe(true);
  });

  it('with an error and no opt-in nothing is imported; "valid only" imports the rest', async () => {
    const file = CREATE + 'M-1;Milch;1;;;\nM-2;;1;;;\n';
    const none = await (await upload('p.csv', file, { kind: 'create', mode: 'import' })).json();
    expect(none).toMatchObject({ imported: false, created: 0, rejected: 1 });
    expect(await mine()).toHaveLength(0);
    const some = await (
      await upload('p.csv', file, { kind: 'create', mode: 'import', valid_only: 'true' })
    ).json();
    expect(some).toMatchObject({ imported: true, created: 1, rejected: 1 });
    expect(await mine()).toHaveLength(1);
  });

  it('refuses Product IDs that already exist, so a repeat upload creates nothing', async () => {
    const file = CREATE + 'M-1;Milch;1;;;\n';
    await upload('p.csv', file, { kind: 'create', mode: 'import' });
    const again = await (await upload('p.csv', file, { kind: 'create', mode: 'import' })).json();
    expect(again).toMatchObject({ imported: false, errors: [{ code: 'already_exists' }] });
    expect(await mine()).toHaveLength(1);
  });

  it('accepts the downloadable xlsx template filled in, and a comma-separated csv', async () => {
    const xlsx = templateFile('create', 'xlsx').body;
    const res = await (await upload('t.xlsx', xlsx, { kind: 'create', mode: 'import' })).json();
    expect(res).toMatchObject({ created: 1, imported: true });
    const c = await (
      await upload('c.csv', 'Product ID,Product name,Opening stock\nC-1,Tee,4.5\n', {
        kind: 'create',
        mode: 'import',
      })
    ).json();
    expect(c).toMatchObject({ created: 1 });
  });

  it('answers clear errors for empty, unknown-column and oversized files', async () => {
    const empty = await upload('e.csv', '', { kind: 'create', mode: 'preview' });
    expect(empty.status).toBe(422);
    expect((await empty.json()).error.code).toBe('upload_empty_file');
    const unknown = await upload(
      'u.csv',
      CREATE.replace('Maximum order', 'Colour') + 'A;B;1;;;\n',
      { kind: 'create', mode: 'preview' },
    );
    expect((await unknown.json()).error).toMatchObject({ code: 'upload_unknown_column' });
    const big = await upload('b.csv', Buffer.alloc(2 * 1024 * 1024 + 1, 97), {
      kind: 'create',
      mode: 'preview',
    });
    expect(big.status).toBe(413);
  });

  it('is audited, and only an admin can upload', async () => {
    await upload('p.csv', CREATE + 'M-1;Milch;1;;;\n', { kind: 'create', mode: 'import' });
    const entry = (await db().select().from(adminAudit)).find(
      (a) => a.action === 'products.import',
    );
    expect(entry).toMatchObject({ adminName: 'ada', businessId: id });
    expect(entry!.detail).toMatchObject({ created: 1 });
    const anon = await upload('p.csv', CREATE, { kind: 'create', mode: 'preview' }, id, '');
    expect(anon.status).toBe(401);
  });

  it('only touches the selected business', async () => {
    await upload('p.csv', CREATE + 'M-1;Milch;1;;;\n', { kind: 'create', mode: 'import' });
    const other = await db().select().from(product).where(eq(product.businessId, testBusinessId()));
    expect(other).toHaveLength(0);
  });
});

describe('update upload', () => {
  beforeEach(async () => {
    await upload('p.csv', CREATE + 'M-1;Milch;12;5;2;20\nM-2;Salz;3;1;1;9\n', {
      kind: 'create',
      mode: 'import',
    });
  });
  const get = async (code: string) =>
    (
      await db()
        .select()
        .from(product)
        .where(and(eq(product.businessId, id), eq(product.code, code)))
    )[0]!;

  it('updates only the columns in the file and never writes an empty cell', async () => {
    const res = await (
      await upload(
        'u.csv',
        'Product ID;Minimum stock;Daily usage;Maximum order\nM-1;8;;30\nM-2;;4,5;\n',
        { kind: 'update', mode: 'import' },
      )
    ).json();
    expect(res).toMatchObject({ updated: 2, imported: true });
    expect(await get('M-1')).toMatchObject({
      minStock: '8.000',
      dailyUse: '2.000',
      maxOrder: '30.000',
      name: 'Milch',
    });
    expect(await get('M-2')).toMatchObject({
      minStock: '1.000',
      dailyUse: '4.500',
      maxOrder: '9.000',
    });
  });

  it('a column missing from the file is left untouched', async () => {
    await upload('u.csv', 'Product ID;Minimum stock\nM-1;7\n', { kind: 'update', mode: 'import' });
    expect(await get('M-1')).toMatchObject({
      minStock: '7.000',
      dailyUse: '2.000',
      maxOrder: '20.000',
    });
  });

  it('reports unknown Product IDs and does not create them', async () => {
    const res = await (
      await upload('u.csv', 'Product ID;Minimum stock\nNOPE;1\nM-1;4\n', {
        kind: 'update',
        mode: 'import',
      })
    ).json();
    expect(res).toMatchObject({ imported: false, errors: [{ row: 2, code: 'unknown_product' }] });
    expect(await mine()).toHaveLength(2);
    expect(await get('M-1')).toMatchObject({ minStock: '5.000' });
  });

  it('refuses a maximum below the stored minimum', async () => {
    const res = await (
      await upload('u.csv', 'Product ID;Maximum order\nM-1;3\n', {
        kind: 'update',
        mode: 'preview',
      })
    ).json();
    expect(res.errors[0]).toMatchObject({ code: 'max_below_min' });
  });

  it('re-runs the re-order rules: raising the minimum puts the product on a draft', async () => {
    const { order, orderLine } = await import('@/server/db/schema');
    await upload('u.csv', 'Product ID;Minimum stock\nM-1;50\n', { kind: 'update', mode: 'import' });
    // max (20) < new min (50) is refused, so raise both.
    await upload('u.csv', 'Product ID;Minimum stock;Maximum order\nM-1;50;80\n', {
      kind: 'update',
      mode: 'import',
    });
    const p = await get('M-1');
    const lines = await db().select().from(orderLine).where(eq(orderLine.productId, p.id));
    expect(lines).toHaveLength(1);
    expect(lines[0]!.quantity).toBe('80.000');
    expect(
      (await db().select().from(order).where(eq(order.businessId, id))).length,
    ).toBeGreaterThan(0);
  });
});

describe('templates download', () => {
  it.each([
    ['create', 'xlsx'],
    ['create', 'csv'],
    ['update', 'xlsx'],
    ['update', 'csv'],
  ])('GET %s.%s', async (kind, format) => {
    const res = await templateRoute(
      request('GET', `/api/admin/products/template?kind=${kind}&format=${format}`, { cookie }),
      noParams,
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('content-disposition')).toContain(`pantry-products-${kind}.${format}`);
    expect((await res.arrayBuffer()).byteLength).toBeGreaterThan(20);
    expect(
      (
        await templateRoute(
          request('GET', `/api/admin/products/template?kind=${kind}&format=${format}`),
          noParams,
        )
      ).status,
    ).toBe(401);
  });
});
