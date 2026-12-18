import { describe, expect, it } from 'vitest';
import { wordsFromAnnotation } from '@/server/ocr/google-vision';
import { groupIntoRows, type OcrWord } from '@/server/ocr/rows';

const w = (text: string, x: number, y: number, width = 80, height = 60): OcrWord => ({
  text,
  x0: x,
  y0: y,
  x1: x + width,
  y1: y + height,
});

describe('groupIntoRows', () => {
  it('puts a split row back together, number before name', () => {
    // Vision returned "12 kg" and "Tomatoes" as separate lines.
    const rows = groupIntoRows([w('Tomatoes', 300, 105), w('12', 20, 100), w('kg', 140, 110)]);
    expect(rows).toEqual(['12 kg Tomatoes']);
  });

  it('keeps separate rows apart and orders them top to bottom', () => {
    const rows = groupIntoRows([
      w('Flour', 300, 215),
      w('3.5', 20, 210),
      w('Tomatoes', 300, 105),
      w('12', 20, 100),
    ]);
    expect(rows).toEqual(['12 Tomatoes', '3.5 Flour']);
  });

  it('follows a slanted row that drifts upwards to the right', () => {
    const rows = groupIntoRows([
      w('5.', 10, 300),
      w('Reis', 120, 292),
      w('-', 260, 283),
      w('4,5kg', 340, 275),
      w('6.', 10, 410),
      w('Eier', 120, 402),
    ]);
    expect(rows).toEqual(['5. Reis - 4,5kg', '6. Eier']);
  });

  it('puts a correction written beside a struck-out figure on the same row', () => {
    const rows = groupIntoRows([w('Reis', 100, 100), w('4,5kg', 220, 104), w('5kg', 420, 98)]);
    expect(rows).toEqual(['Reis 4,5kg 5kg']);
  });

  it('returns nothing for no words', () => {
    expect(groupIntoRows([])).toEqual([]);
  });
});

describe('wordsFromAnnotation', () => {
  it('joins symbols into words and reads the bounding box', () => {
    const words = wordsFromAnnotation({
      pages: [
        {
          blocks: [
            {
              paragraphs: [
                {
                  words: [
                    {
                      boundingBox: {
                        vertices: [{ x: 10, y: 20 }, { x: 90, y: 20 }, { x: 90, y: 70 }, { y: 70 }],
                      },
                      symbols: [{ text: 'M' }, { text: 'i' }, { text: 'l' }, { text: 'k' }],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    });
    expect(words).toEqual([{ text: 'Milk', x0: 0, y0: 20, x1: 90, y1: 70 }]);
  });

  it('returns no words when there is no annotation', () => {
    expect(wordsFromAnnotation(undefined)).toEqual([]);
  });
});
