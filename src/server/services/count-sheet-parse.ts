import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import {
  fixLookalikeZero,
  validateLines,
  type CheckReason,
  type ReviewStatus,
  type SheetProduct,
} from '@/domain/count-sheet';
import { env } from '../env';
import { ApiError } from '../http';
import { googleVision } from '../ocr/google-vision';
import type { OcrProvider } from '../ocr/types';
import { matchRows } from './count-sheet-match';
import { listProducts } from './products';

export interface ParsedLine {
  row: number;
  /** The row as read from the sheet (after the O-to-0 fix). */
  text: string;
  status: ReviewStatus;
  reasons: CheckReason[];
  product_id: string | null;
  /** Plain decimal with a point, or null when the sheet gave none. */
  quantity: string | null;
  unit_written: string | null;
  /** Reused if the same line is saved again, so a retry never counts twice. */
  client_mutation_id: string;
}

export interface ParsedSheet {
  lines: ParsedLine[];
  /** Every product of this business, so the owner can fix a wrong match. */
  products: { id: string; name: string; unit: string; on_hand: string }[];
}

export interface ParseDeps {
  ocr?: OcrProvider;
  match?: typeof matchRows;
}

/**
 * Photo to a proposal: OCR, then the model matches rows to this business's products, then code
 * checks the answer. Nothing is saved here; the owner's Confirm writes the counts.
 * The photo is processed in memory and not stored.
 */
export async function parseCountSheet(photo: Buffer, deps: ParseDeps = {}): Promise<ParsedSheet> {
  const { GOOGLE_VISION_API_KEY: visionKey, OPENAI_API_KEY: openaiKey } = env();
  if (!deps.ocr && !visionKey) throw new ApiError(503, 'count_sheet_not_configured');
  if (!deps.match && !openaiKey) throw new ApiError(503, 'count_sheet_not_configured');
  const ocr = deps.ocr ?? googleVision(visionKey as string);
  const match = deps.match ?? matchRows;

  const products = await listProducts('all');
  const sheetProducts: SheetProduct[] = products.map((p) => ({
    id: p.id,
    name: p.name,
    code: p.code,
    unit: p.unit,
  }));

  try {
    const base = sharp(photo).rotate();
    const forOcr = await base
      .clone()
      .resize({ width: 2400, height: 2400, fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 88 })
      .toBuffer();
    const forModel = await base
      .clone()
      .resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 85 })
      .toBuffer();
    const rows = (await ocr.read(forOcr)).lines.map(fixLookalikeZero);
    const matched = await match({ image: forModel, rows, products: sheetProducts });
    const lines = validateLines(matched, rows, sheetProducts).map((l): ParsedLine => ({
      row: l.row,
      text: l.text,
      status: l.status,
      reasons: l.reasons,
      product_id: l.productId,
      quantity: l.quantity,
      unit_written: l.unitWritten,
      client_mutation_id: randomUUID(),
    }));
    return {
      lines,
      products: products.map((p) => ({ id: p.id, name: p.name, unit: p.unit, on_hand: p.on_hand })),
    };
  } catch (err) {
    if (err instanceof ApiError) throw err;
    console.error('Count sheet parse failed', err);
    throw new ApiError(502, 'count_sheet_failed');
  }
}
