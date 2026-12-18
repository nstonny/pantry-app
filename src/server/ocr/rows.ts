/** A word with its bounding box in image pixels. */
export interface OcrWord {
  text: string;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

const centreY = (w: OcrWord) => (w.y0 + w.y1) / 2;

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? (sorted[mid] ?? 0) : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
}

/**
 * Rebuilds the rows of a sheet from word positions. OCR services often split a handwritten row
 * ("12 kg   Tomatoes") into several lines; this puts words back together by where they sit.
 *
 * Words are taken left to right and each joins the row whose last word is closest in height, as
 * long as it is within 0.6 of the median word height. Comparing with the row's last word, not
 * its average, lets a row follow a slanted page. Rows come out top to bottom.
 */
export function groupIntoRows(words: OcrWord[]): string[] {
  if (words.length === 0) return [];
  const tolerance = 0.6 * median(words.map((w) => w.y1 - w.y0));
  const rows: OcrWord[][] = [];
  for (const word of [...words].sort((a, b) => a.x0 - b.x0)) {
    let best: OcrWord[] | null = null;
    let bestGap = Infinity;
    for (const row of rows) {
      const last = row[row.length - 1];
      if (!last) continue;
      const gap = Math.abs(centreY(last) - centreY(word));
      if (gap <= tolerance && gap < bestGap) {
        best = row;
        bestGap = gap;
      }
    }
    if (best) best.push(word);
    else rows.push([word]);
  }
  return rows
    .sort((a, b) => centreY(a[0] as OcrWord) - centreY(b[0] as OcrWord))
    .map((row) => row.map((w) => w.text).join(' '));
}
