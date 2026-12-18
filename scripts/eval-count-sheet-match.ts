import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import sharp from 'sharp';
import {
  fixLookalikeZero,
  validateLines,
  type ReviewLine,
  type SheetProduct,
} from '../src/domain/count-sheet';
import { matchRows } from '../src/server/services/count-sheet-match';
import { googleVision } from '../src/server/ocr/google-vision';
import { fold, type ExpectedLine, type ExpectedSheet } from './lib/ocr-eval';

/**
 * OCR, then the model matches rows to the products in docs/count-sheets/products.json, then the
 * code checks run. Scores the result per expected line (docs/count-sheets/expected.json):
 *   - a product line must come out "matched" (or "needs checking" for a zero read as O) with the
 *     right product and quantity;
 *   - a line with no quantity must come out "needs checking";
 *   - a line for an item that is not stocked must come out "unmatched";
 *   - no product may be "matched" twice (that would save two counts).
 *
 *   npm run eval:count-sheet-match [-- --sheet messy] [-- --verbose]
 */
const sheetsDir = resolve(import.meta.dirname, '../docs/count-sheets');
const args = process.argv.slice(2);
const filter = args.includes('--sheet') ? (args[args.indexOf('--sheet') + 1] ?? '') : '';
const verbose = args.includes('--verbose');

for (const key of ['GOOGLE_VISION_API_KEY', 'OPENAI_API_KEY'])
  if (!process.env[key]) {
    console.error(`${key} is not set (add it to .env, see .env.example).`);
    process.exit(1);
  }

const products = JSON.parse(
  readFileSync(resolve(sheetsDir, 'products.json'), 'utf8'),
) as SheetProduct[];
const expected = JSON.parse(readFileSync(resolve(sheetsDir, 'expected.json'), 'utf8')) as Record<
  string,
  ExpectedSheet
>;

/** Every spelling used on the sheets, to the product it stands for. */
const ALIASES: Record<string, string> = {
  tomatoes: 'tomatoes',
  tomatos: 'tomatoes',
  tomaten: 'tomatoes',
  flour: 'flour',
  mehl: 'flour',
  'olive oil': 'olive-oil',
  olivenol: 'olive-oil',
  onions: 'onions',
  zwiebeln: 'onions',
  rice: 'rice',
  reis: 'rice',
  eggs: 'eggs',
  eier: 'eggs',
  butter: 'butter',
  milk: 'milk',
  milch: 'milk',
};

function productOf(line: ExpectedLine): string | null {
  for (const n of line.names) {
    const id = ALIASES[fold(n)];
    if (id) return id;
  }
  return null;
}

function score(line: ExpectedLine, out: ReviewLine[]): { ok: boolean; got: string } {
  const id = productOf(line);
  if (id === null) {
    const hit = out.find((l) => line.names.some((n) => fold(l.text).includes(fold(n))));
    return { ok: hit?.status === 'unmatched', got: hit ? hit.status : 'not returned' };
  }
  const mine = out.filter((l) => l.productId === id && l.status !== 'duplicate');
  const best = mine.find((l) => l.status === 'matched' || l.status === 'needs-checking');
  if (!best) return { ok: false, got: mine[0]?.status ?? 'not returned' };
  const got = `${best.status} ${best.quantity ?? '-'}${best.reasons.length ? ` [${best.reasons.join(', ')}]` : ''}`;
  if (line.quantity === null) return { ok: best.status === 'needs-checking', got };
  const statusOk = best.status === 'matched' || best.reasons.every((r) => r === 'zero-from-letter');
  return { ok: statusOk && best.quantity === line.quantity, got };
}

const ocr = googleVision(process.env.GOOGLE_VISION_API_KEY as string);
let ok = 0;
let total = 0;
let doubleSaves = 0;

for (const [file, sheet] of Object.entries(expected)) {
  if (filter && !file.includes(filter)) continue;
  console.log(`\n${file}`);
  try {
    const original = readFileSync(resolve(sheetsDir, file));
    const rows = (await ocr.read(original)).lines.map(fixLookalikeZero);
    const image = await sharp(original)
      .rotate()
      .resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 85 })
      .toBuffer();
    const lines = await matchRows({ image, rows, products });
    const out = validateLines(lines, rows, products);
    if (verbose)
      for (const l of out)
        console.log(
          `   | ${l.status.padEnd(14)} ${String(l.productId).padEnd(10)} ${String(l.quantity).padEnd(5)} "${l.text}" ${l.reasons.join(',')}`,
        );
    let sheetOk = 0;
    for (const line of sheet.lines) {
      const r = score(line, out);
      console.log(
        `   ${r.ok ? 'ok  ' : 'FAIL'} ${line.names[0]} ${line.quantity ?? '(none)'}  ->  ${r.got}`,
      );
      if (r.ok) sheetOk++;
    }
    const saved = out.filter((l) => l.status === 'matched' && l.productId);
    const dup = saved.length - new Set(saved.map((l) => l.productId)).size;
    if (dup > 0) console.log(`   FAIL ${dup} product(s) would be saved twice`);
    doubleSaves += dup;
    console.log(`   ${sheetOk}/${sheet.lines.length} lines correct`);
    ok += sheetOk;
    total += sheet.lines.length;
  } catch (e) {
    console.log(`   failed: ${e instanceof Error ? e.message : String(e)}`);
  }
}
console.log(`\nTotal: ${ok}/${total} lines correct, ${doubleSaves} double saves`);
process.exit(ok === total && doubleSaves === 0 ? 0 : 1);
