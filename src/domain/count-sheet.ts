/** Clean-up of OCR rows read from a handwritten count sheet. Pure, so the server and scripts share it. */

export interface FixedRow {
  text: string;
  /** True when a letter O was read as the digit 0. The owner must confirm such a row. */
  zeroFromLetter: boolean;
}

/** A quantity at the start of a row ("O packs Butter"), after an optional list number ("7. "). */
const AT_START = /^(\s*\d+\s*[.)]\s+)?[Oo](?=\s+\p{L})/u;
/** A quantity after a dash or colon ("Butter - O packs", "Butter: O"). */
const AFTER_SEPARATOR = /([-–:]\s*)[Oo](?=\s+\p{L}|\s*$)/u;

/**
 * Handwritten zeros are often read as the letter O, which would drop a real count of 0. A lone O
 * in the quantity position (start of the row, or right after a dash or colon) becomes 0.
 * Names that merely contain the letter ("Olive oil", "Onions") are untouched. The row is marked
 * so the review screen asks the owner to confirm it, because a lone O could be something else.
 */
export function fixLookalikeZero(row: string): FixedRow {
  if (AT_START.test(row)) return { text: row.replace(AT_START, '$10'), zeroFromLetter: true };
  if (AFTER_SEPARATOR.test(row))
    return { text: row.replace(AFTER_SEPARATOR, '$10'), zeroFromLetter: true };
  return { text: row, zeroFromLetter: false };
}

/** A product of this business that a sheet line may be matched to. */
export interface SheetProduct {
  id: string;
  name: string;
  code: string | null;
  unit: string;
}

/** One product line as the model reads it. `row` is the index of the OCR row it came from. */
export interface MatchedLine {
  row: number;
  /** The product's id, or null when no product of this business clearly fits. */
  product_id: string | null;
  /** Plain decimal with a point ("3.5"), or null when the sheet gives no quantity. */
  quantity: string | null;
  /** The unit as written on the sheet, if any. */
  unit_written: string | null;
  /** False when the written unit cannot be the product's unit (kg for a product counted in bottles). */
  unit_fits: boolean;
  /** The whole line is crossed out. */
  struck_out: boolean;
}

export type ReviewStatus = 'matched' | 'needs-checking' | 'unmatched' | 'struck-out' | 'duplicate';
export type CheckReason =
  'no-quantity' | 'bad-quantity' | 'unit-mismatch' | 'zero-from-letter' | 'conflicting-counts';

export interface ReviewLine {
  row: number;
  text: string;
  status: ReviewStatus;
  productId: string | null;
  quantity: string | null;
  unitWritten: string | null;
  reasons: CheckReason[];
}

const QUANTITY = /^\d+(\.\d{1,3})?$/;

/**
 * Checks what the model returned, in code, so a wrong reading never becomes a saved count by
 * itself. Only "matched" lines are preselected on the review screen; the owner confirms all.
 * - a product id that is not in this business's list is treated as no match
 * - a missing, negative or malformed quantity needs checking
 * - a unit that does not fit, or a letter O read as 0, needs checking
 * - the same product twice: identical counts collapse to one, different counts both need checking
 */
export function validateLines(
  lines: MatchedLine[],
  rows: FixedRow[],
  products: SheetProduct[],
): ReviewLine[] {
  const known = new Set(products.map((p) => p.id));
  const out: ReviewLine[] = lines.map((l) => {
    const row = rows[l.row];
    const base = {
      row: l.row,
      text: row?.text ?? '',
      productId: l.product_id,
      quantity: l.quantity,
      unitWritten: l.unit_written,
    };
    if (l.struck_out) return { ...base, status: 'struck-out', reasons: [] };
    if (l.product_id === null || !known.has(l.product_id))
      return { ...base, productId: null, status: 'unmatched', reasons: [] };
    const reasons: CheckReason[] = [];
    if (l.quantity === null) reasons.push('no-quantity');
    else if (!QUANTITY.test(l.quantity)) reasons.push('bad-quantity');
    if (!l.unit_fits) reasons.push('unit-mismatch');
    if (row?.zeroFromLetter) reasons.push('zero-from-letter');
    return { ...base, status: reasons.length ? 'needs-checking' : 'matched', reasons };
  });

  const byProduct = new Map<string, ReviewLine[]>();
  for (const l of out) {
    if (l.productId === null || l.status === 'struck-out') continue;
    byProduct.set(l.productId, [...(byProduct.get(l.productId) ?? []), l]);
  }
  for (const group of byProduct.values()) {
    if (group.length < 2) continue;
    const quantities = new Set(group.map((l) => l.quantity));
    if (quantities.size === 1 && !group.some((l) => l.status === 'needs-checking')) {
      for (const l of group.slice(1)) l.status = 'duplicate';
    } else if (quantities.size > 1) {
      for (const l of group) {
        l.status = 'needs-checking';
        l.reasons.push('conflicting-counts');
      }
    }
  }
  return out;
}

/** Lines the owner can save: a product is known. The others are only shown. */
export const isSavable = (status: ReviewStatus): boolean =>
  status === 'matched' || status === 'needs-checking';

/** Only clean readings start ticked; anything the code is unsure about waits for the owner. */
export const isPreselected = (status: ReviewStatus): boolean => status === 'matched';
