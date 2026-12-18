/** Comparison of OCR text with the expected lines of a count sheet (see docs/count-sheets). */

export interface ExpectedLine {
  /** Acceptable spellings of the product name on the sheet. */
  names: string[];
  /** The count the sheet shows, as a plain decimal string ("3.5"); null when the line has no quantity. */
  quantity: string | null;
  unit?: string | null;
  /** Text that is crossed out on the sheet. Reported, not scored: OCR may or may not skip it. */
  struckOut?: string[];
}

export interface ExpectedSheet {
  language: 'en' | 'de';
  lines: ExpectedLine[];
}

export type LineStatus = 'ok' | 'wrong-quantity' | 'missing-name';

export interface LineResult {
  expected: ExpectedLine;
  status: LineStatus;
  /** The OCR line the name was found on, if any. */
  ocrLine: string | null;
  /** Numbers read on that line. */
  numbers: string[];
  /** True when a struck-out figure still shows up on the line. */
  struckTextPresent: boolean;
}

export interface SheetResult {
  lines: LineResult[];
  ok: number;
  total: number;
}

/** Lower-case, strip accents, ß to ss, so "Olivenoel"/"Olivenöl" differ only by letters. */
export function fold(s: string): string {
  return s.normalize('NFD').replace(/\p{M}/gu, '').replace(/ß/g, 'ss').toLowerCase();
}

/** Numbers on an OCR line as plain decimals ("3,5" becomes "3.5"); a leading "5." list number is ignored. */
export function numbersIn(line: string): string[] {
  const body = line.replace(/^\s*\d+\s*[.)]\s+/, '');
  return (body.match(/\d+(?:[.,]\d+)?/g) ?? []).map((n) => n.replace(',', '.'));
}

export function compareSheet(ocrLines: string[], expected: ExpectedSheet): SheetResult {
  const results = expected.lines.map((exp): LineResult => {
    const names = exp.names.map(fold);
    const candidates = ocrLines.filter((l) => names.some((n) => fold(l).includes(n)));
    if (candidates.length === 0)
      return {
        expected: exp,
        status: 'missing-name',
        ocrLine: null,
        numbers: [],
        struckTextPresent: false,
      };
    // The sheet may repeat a product (a correction on the next line): any line with the right number wins.
    const hit = candidates.find((l) =>
      exp.quantity === null ? numbersIn(l).length === 0 : numbersIn(l).includes(exp.quantity),
    );
    const line = hit ?? candidates[0] ?? '';
    return {
      expected: exp,
      status: hit ? 'ok' : 'wrong-quantity',
      ocrLine: line,
      numbers: numbersIn(line),
      struckTextPresent: (exp.struckOut ?? []).some((s) => line.includes(s)),
    };
  });
  return {
    lines: results,
    ok: results.filter((r) => r.status === 'ok').length,
    total: results.length,
  };
}
