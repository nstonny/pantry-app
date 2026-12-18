import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fixLookalikeZero } from '../src/domain/count-sheet';
import { googleVision } from '../src/server/ocr/google-vision';
import type { OcrProvider } from '../src/server/ocr/types';
import { compareSheet, type ExpectedSheet } from './lib/ocr-eval';

/**
 * Runs the sample count sheets in docs/count-sheets through an OCR provider and compares the
 * text with docs/count-sheets/expected.json. OCR only: matching to products comes later.
 *
 *   npm run eval:count-sheets                      all sheets, Google Vision
 *   npm run eval:count-sheets -- --sheet de/       only sheets whose path contains "de/"
 *   npm run eval:count-sheets -- --raw             also print every OCR line
 */
const sheetsDir = resolve(import.meta.dirname, '../docs/count-sheets');
const args = process.argv.slice(2);
const filter = args.includes('--sheet') ? (args[args.indexOf('--sheet') + 1] ?? '') : '';
const raw = args.includes('--raw');

function provider(): OcrProvider {
  const key = process.env.GOOGLE_VISION_API_KEY;
  if (!key) {
    console.error('GOOGLE_VISION_API_KEY is not set (add it to .env, see .env.example).');
    process.exit(1);
  }
  return googleVision(key);
}

const expected = JSON.parse(readFileSync(resolve(sheetsDir, 'expected.json'), 'utf8')) as Record<
  string,
  ExpectedSheet
>;
const ocr = provider();
let ok = 0;
let total = 0;

for (const [file, sheet] of Object.entries(expected)) {
  if (filter && !file.includes(filter)) continue;
  console.log(`\n${file}  (${ocr.name})`);
  let result;
  const zeroFixed = new Set<string>();
  try {
    const read = await ocr.read(readFileSync(resolve(sheetsDir, file)));
    // Same clean-up the app will apply before matching: a letter O read for a zero.
    const rows = read.lines.map(fixLookalikeZero);
    for (const r of rows) if (r.zeroFromLetter) zeroFixed.add(r.text);
    if (raw) for (const l of read.lines) console.log(`   | ${l}`);
    if (read.confidence !== null) console.log(`   page confidence ${read.confidence.toFixed(2)}`);
    result = compareSheet(
      rows.map((r) => r.text),
      sheet,
    );
  } catch (e) {
    console.log(`   failed: ${e instanceof Error ? e.message : String(e)}`);
    continue;
  }
  for (const r of result.lines) {
    const want = `${r.expected.names.join('/')} ${r.expected.quantity}`;
    const got =
      r.ocrLine === null
        ? 'name not found'
        : `"${r.ocrLine}"  numbers: ${r.numbers.join(', ') || 'none'}`;
    const note =
      (r.struckTextPresent ? '  (struck-out text was still read)' : '') +
      (r.ocrLine !== null && zeroFixed.has(r.ocrLine) ? '  (O read as 0: needs checking)' : '');
    console.log(`   ${r.status.padEnd(14)} ${want.padEnd(18)} ${got}${note}`);
  }
  console.log(`   ${result.ok}/${result.total} lines correct`);
  ok += result.ok;
  total += result.total;
}
console.log(`\nTotal: ${ok}/${total} lines correct`);
