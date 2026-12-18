import { and, eq, isNull } from 'drizzle-orm';
import { dec, gte, isDecimal, norm } from '@/domain/decimal';
import { db } from '../db/client';
import { business, product, supplier } from '../db/schema';
import { ApiError } from '../http';
import { PLACEHOLDER_SUPPLIER_NAME } from '../placeholder-supplier';
import { applyStockChange } from '../services/stock';
import { reevaluateProduct } from '../services/orders';
import { currentBusinessId, withBusiness } from '../tenant';
import { readXlsx, writeXlsx } from './xlsx';

/**
 * Bulk product upload (create and update templates), as .xlsx or UTF-8 .csv. Validation runs
 * before anything is written and reports every problem per row; a preview says how many rows
 * would be created, updated or rejected; the import is all-or-nothing unless the admin chooses to
 * import the valid rows only.
 */

export const MAX_BYTES = 2 * 1024 * 1024;
export const MAX_ROWS = 5000;

export type Kind = 'create' | 'update';

const COLUMNS = {
  id: 'Product ID',
  name: 'Product name',
  opening: 'Opening stock',
  min: 'Minimum stock',
  usage: 'Daily usage',
  max: 'Maximum order',
} as const;
type Col = keyof typeof COLUMNS;

const TEMPLATE_COLUMNS: Record<Kind, Col[]> = {
  create: ['id', 'name', 'opening', 'min', 'usage', 'max'],
  update: ['id', 'min', 'usage', 'max'],
};
const REQUIRED: Record<Kind, Col[]> = {
  create: ['id', 'name', 'opening'],
  update: ['id'],
};
const NUMERIC: Col[] = ['opening', 'min', 'usage', 'max'];

/** Neutral values for optional figures a CREATE row leaves empty (decided with the admin). */
export const CREATE_DEFAULTS = { min: '0', usage: '1', max: '1' } as const;

const HEADER_LOOKUP = new Map<string, Col>(
  (Object.entries(COLUMNS) as [Col, string][]).map(([k, v]) => [v.toLowerCase(), k]),
);

// --- templates -------------------------------------------------------------------------------

const EXAMPLE: Record<Kind, string[]> = {
  create: ['MILK-1L', 'Milk 1 L', '12', '6', '4', '24'],
  update: ['MILK-1L', '8', '5', '30'],
};

export function templateRows(kind: Kind): string[][] {
  return [TEMPLATE_COLUMNS[kind].map((c) => COLUMNS[c]), EXAMPLE[kind]];
}

const csvCell = (v: string) => (/[;",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

export function templateFile(
  kind: Kind,
  format: 'xlsx' | 'csv',
): { body: Buffer; type: string; filename: string } {
  const rows = templateRows(kind);
  if (format === 'xlsx') {
    return {
      body: writeXlsx(rows),
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      filename: `pantry-products-${kind}.xlsx`,
    };
  }
  // UTF-8 with BOM and semicolons, so Excel (German) opens umlauts and columns correctly.
  const text = '﻿' + rows.map((r) => r.map(csvCell).join(';')).join('\r\n') + '\r\n';
  return {
    body: Buffer.from(text, 'utf8'),
    type: 'text/csv; charset=utf-8',
    filename: `pantry-products-${kind}.csv`,
  };
}

// --- parsing ---------------------------------------------------------------------------------

export function parseCsv(text: string): string[][] {
  const src = text.replace(/^﻿/, '');
  const firstLine = src.split(/\r?\n/, 1)[0] ?? '';
  const delimiter =
    (firstLine.match(/;/g)?.length ?? 0) >= (firstLine.match(/,/g)?.length ?? 0) ? ';' : ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]!;
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === delimiter) {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(cell);
      cell = '';
      rows.push(row);
      row = [];
    } else cell += ch;
  }
  if (cell !== '' || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

export type RowError = { row: number; code: string; column?: string };

/** Either a file-level problem or the table of data rows with their spreadsheet row numbers. */
export type Parsed =
  | {
      ok: false;
      code:
        | 'file_too_large'
        | 'unreadable'
        | 'empty_file'
        | 'too_many_rows'
        | 'unknown_column'
        | 'missing_column'
        | 'no_update_columns';
      column?: string;
    }
  | { ok: true; columns: Col[]; rows: { row: number; cells: Partial<Record<Col, string>> }[] };

export function parseUpload(filename: string, bytes: Buffer, kind: Kind): Parsed {
  if (bytes.length > MAX_BYTES) return { ok: false, code: 'file_too_large' };
  let table: string[][];
  try {
    const lower = filename.toLowerCase();
    if (lower.endsWith('.xlsx')) table = readXlsx(bytes);
    else if (lower.endsWith('.csv')) table = parseCsv(bytes.toString('utf8'));
    else return { ok: false, code: 'unreadable' };
  } catch {
    return { ok: false, code: 'unreadable' };
  }
  const isBlank = (r: string[]) => r.every((c) => c.trim() === '');
  const header = table.find((r) => !isBlank(r));
  if (!header) return { ok: false, code: 'empty_file' };
  const headerIndex = table.indexOf(header);
  const columns: Col[] = [];
  const index = new Map<Col, number>();
  for (const [i, raw] of header.entries()) {
    const name = raw.trim();
    if (!name) continue;
    const col = HEADER_LOOKUP.get(name.toLowerCase());
    if (!col || !TEMPLATE_COLUMNS[kind].includes(col))
      return { ok: false, code: 'unknown_column', column: name };
    if (!index.has(col)) {
      index.set(col, i);
      columns.push(col);
    }
  }
  for (const c of REQUIRED[kind]) {
    if (!index.has(c)) return { ok: false, code: 'missing_column', column: COLUMNS[c] };
  }
  if (kind === 'update' && columns.length < 2) return { ok: false, code: 'no_update_columns' };
  const data = table
    .map((cells, i) => ({ cells, row: i + 1 }))
    .filter((r, i) => i > headerIndex && !isBlank(r.cells));
  if (data.length === 0) return { ok: false, code: 'empty_file' };
  if (data.length > MAX_ROWS) return { ok: false, code: 'too_many_rows' };
  return {
    ok: true,
    columns,
    rows: data.map(({ cells, row }) => ({
      row,
      cells: Object.fromEntries(
        columns.map((c) => [c, (cells[index.get(c)!] ?? '').trim()]),
      ) as Partial<Record<Col, string>>,
    })),
  };
}

/** "1,5" and "1.5" both mean 1.5; thousands separators are not accepted. Returns null if invalid. */
export function parseNumber(raw: string): string | null {
  const v = raw.trim().replace(',', '.');
  if (!isDecimal(v) || v.startsWith('-')) return null;
  return v;
}

// --- validation ------------------------------------------------------------------------------

interface ExistingProduct {
  id: string;
  code: string | null;
  min: string;
  max: string;
}

export interface PlannedRow {
  row: number;
  code: string;
  name?: string;
  opening?: string;
  min?: string;
  usage?: string;
  max?: string;
}

export interface Preview {
  kind: Kind;
  create: number;
  update: number;
  rejected: number;
  errors: RowError[];
  /** The valid rows, in file order (not returned to the client). */
  planned: PlannedRow[];
}

/** Validates every row against the file and the business's existing products. */
export function validateRows(
  parsed: Extract<Parsed, { ok: true }>,
  kind: Kind,
  existing: Map<string, ExistingProduct>,
): Preview {
  const errors: RowError[] = [];
  const planned: PlannedRow[] = [];
  const seen = new Map<string, number>();
  for (const { row, cells } of parsed.rows) {
    const rowErrors: RowError[] = [];
    const code = (cells.id ?? '').trim();
    if (!code) rowErrors.push({ row, code: 'required', column: COLUMNS.id });
    else if (seen.has(code)) rowErrors.push({ row, code: 'duplicate_in_file', column: COLUMNS.id });
    else seen.set(code, row);
    const known = code ? existing.get(code) : undefined;
    if (code && kind === 'create' && known)
      rowErrors.push({ row, code: 'already_exists', column: COLUMNS.id });
    if (code && kind === 'update' && !known)
      rowErrors.push({ row, code: 'unknown_product', column: COLUMNS.id });
    if (kind === 'create' && !(cells.name ?? '').trim())
      rowErrors.push({ row, code: 'required', column: COLUMNS.name });

    const nums: Partial<Record<Col, string>> = {};
    for (const c of NUMERIC) {
      if (!parsed.columns.includes(c)) continue;
      const raw = cells[c] ?? '';
      if (raw === '') {
        if (kind === 'create' && c === 'opening')
          rowErrors.push({ row, code: 'required', column: COLUMNS[c] });
        continue; // an empty cell never overwrites anything
      }
      const n = parseNumber(raw);
      if (n === null) rowErrors.push({ row, code: 'invalid_number', column: COLUMNS[c] });
      else nums[c] = norm(n);
    }
    // Maximum order must not be below minimum stock, using the stored value when only one is given.
    const min =
      nums.min ??
      (kind === 'update' ? known?.min : kind === 'create' ? CREATE_DEFAULTS.min : undefined);
    const max =
      nums.max ??
      (kind === 'update' ? known?.max : kind === 'create' ? CREATE_DEFAULTS.max : undefined);
    if (
      (nums.min !== undefined || nums.max !== undefined) &&
      min !== undefined &&
      max !== undefined &&
      !gte(dec(max), dec(min)) &&
      !rowErrors.some((e) => e.column === COLUMNS.min || e.column === COLUMNS.max)
    ) {
      rowErrors.push({ row, code: 'max_below_min', column: COLUMNS.max });
    }
    if (rowErrors.length) errors.push(...rowErrors);
    else
      planned.push({
        row,
        code,
        ...(kind === 'create' ? { name: (cells.name ?? '').trim() } : {}),
        ...nums,
      });
  }
  const rejectedRows = new Set(errors.map((e) => e.row)).size;
  return {
    kind,
    create: kind === 'create' ? planned.length : 0,
    update: kind === 'update' ? planned.length : 0,
    rejected: rejectedRows,
    errors,
    planned,
  };
}

async function existingProducts(): Promise<Map<string, ExistingProduct>> {
  const rows = await db()
    .select()
    .from(product)
    .where(and(eq(product.businessId, await currentBusinessId()), isNull(product.deletedAt)));
  return new Map(
    rows
      .filter((p) => p.code)
      .map((p) => [
        p.code!,
        { id: p.id, code: p.code, min: norm(p.minStock), max: norm(p.maxOrder) },
      ]),
  );
}

export async function previewImport(
  businessId: string,
  kind: Kind,
  filename: string,
  bytes: Buffer,
): Promise<
  { ok: false; code: string; column?: string } | ({ ok: true } & Omit<Preview, 'planned'>)
> {
  const parsed = parseUpload(filename, bytes, kind);
  if (!parsed.ok) return parsed;
  return withBusiness(businessId, async () => {
    const { planned: _planned, ...rest } = validateRows(parsed, kind, await existingProducts());
    return { ok: true as const, ...rest };
  });
}

/** The "Unassigned" supplier uploaded products sit under until the customer picks a real one. */
async function placeholderSupplier(
  tx: Parameters<Parameters<ReturnType<typeof db>['transaction']>[0]>[0],
  businessId: string,
  locale: 'de' | 'en',
) {
  const name = PLACEHOLDER_SUPPLIER_NAME[locale];
  const [found] = await tx
    .select()
    .from(supplier)
    .where(
      and(
        eq(supplier.businessId, businessId),
        eq(supplier.name, name),
        isNull(supplier.archivedAt),
      ),
    );
  if (found) return found;
  const [created] = await tx
    .insert(supplier)
    .values({ businessId, name, channel: 'email', language: locale })
    .returning();
  return created!;
}

export interface ImportResult {
  created: number;
  updated: number;
  rejected: number;
  errors: RowError[];
  imported: boolean;
}

/**
 * Imports the file. With any error and `validOnly` false nothing is written (all or nothing); with
 * `validOnly` true the valid rows are imported and the rest reported. Stock changes go through the
 * ledger and the re-order rules re-run for every product touched.
 */
export async function runImport(
  businessId: string,
  kind: Kind,
  filename: string,
  bytes: Buffer,
  validOnly: boolean,
): Promise<{ ok: false; code: string; column?: string } | ({ ok: true } & ImportResult)> {
  const parsed = parseUpload(filename, bytes, kind);
  if (!parsed.ok) return parsed;
  return withBusiness(businessId, async () => {
    const preview = validateRows(parsed, kind, await existingProducts());
    if (preview.errors.length && !validOnly) {
      return {
        ok: true as const,
        created: 0,
        updated: 0,
        rejected: preview.rejected,
        errors: preview.errors,
        imported: false,
      };
    }
    const [b] = await db().select().from(business).where(eq(business.id, businessId));
    let created = 0;
    let updated = 0;
    await db().transaction(async (tx) => {
      const sup = kind === 'create' ? await placeholderSupplier(tx, businessId, b!.locale) : null;
      const unit = b!.locale === 'de' ? 'Stk' : 'pcs';
      for (const r of preview.planned) {
        if (kind === 'create') {
          const [row] = await tx
            .insert(product)
            .values({
              businessId,
              code: r.code,
              name: r.name!,
              unit,
              supplierId: sup!.id,
              onHand: '0',
              dailyUse: r.usage ?? CREATE_DEFAULTS.usage,
              minStock: r.min ?? CREATE_DEFAULTS.min,
              maxOrder: r.max ?? CREATE_DEFAULTS.max,
            })
            .returning({ id: product.id });
          // Opening stock is recorded as the initial count, so Stock shows it as counted.
          await applyStockChange(
            { productId: row!.id, kind: 'count', quantityAfter: r.opening!, counted: true },
            tx,
          );
          await reevaluateProduct(tx, row!.id);
          created++;
        } else {
          const [p] = await tx
            .select()
            .from(product)
            .where(
              and(
                eq(product.businessId, businessId),
                eq(product.code, r.code),
                isNull(product.deletedAt),
              ),
            )
            .for('update');
          await tx
            .update(product)
            .set({
              ...(r.min !== undefined ? { minStock: r.min } : {}),
              ...(r.usage !== undefined ? { dailyUse: r.usage } : {}),
              ...(r.max !== undefined ? { maxOrder: r.max } : {}),
            })
            .where(eq(product.id, p!.id));
          await reevaluateProduct(tx, p!.id);
          updated++;
        }
      }
    });
    return {
      ok: true as const,
      created,
      updated,
      rejected: preview.rejected,
      errors: preview.errors,
      imported: true,
    };
  });
}

export function importErrorToApi(code: string, column?: string): ApiError {
  const status = code === 'file_too_large' ? 413 : 422;
  return new ApiError(status, `upload_${code}`, column ? { column } : {});
}
