import OpenAI from 'openai';
import { z } from 'zod';
import type { FixedRow, MatchedLine, SheetProduct } from '@/domain/count-sheet';

/** Reads the photo and the OCR rows, so it needs a vision model with schema-checked JSON output. */
export const MATCH_MODEL = process.env.OPENAI_MODEL || 'gpt-4.1-mini';

const MatchedLines = z.object({
  lines: z.array(
    z.object({
      row: z.number().int(),
      product_id: z.string().nullable(),
      quantity: z.string().nullable(),
      unit_written: z.string().nullable(),
      unit_fits: z.boolean(),
      struck_out: z.boolean(),
    }),
  ),
});

const SYSTEM = `You read a photographed handwritten stock count sheet for a small business and match each product line to the business's own product list.

You get the photo, the text rows an OCR engine read from it (numbered), and the list of products (id, name, unit). The OCR can be wrong, so check it against the photo.

Rules:
- Return one entry per product line on the sheet. Skip titles, dates and anything that is not a count line. "row" is the number of the OCR row the line came from.
- Match only to products in the list, by their id. Names may be in English or German, misspelled, or abbreviated ("Zwiebeln" is Onions, "Flur" is Flour). If no product in the list clearly fits, use product_id null. Never guess and never invent an id.
- "quantity" is what the sheet says, as a plain number with a point as the decimal separator ("3,5" becomes "3.5"). If the line gives no quantity, use null. Do not infer a quantity.
- "unit_written" is the unit as written ("kg", "Flaschen"), or null. "unit_fits" is false only when the written unit cannot be the product's unit (kilograms for a product counted in bottles). Translations and plurals fit ("Packungen" for packs).
- If a quantity is crossed out and a corrected one is written next to it, use the corrected one. If the whole line is crossed out, set struck_out true.
- If the same product appears on two lines, return both lines as written. Do not merge or drop either.`;

export interface MatchInput {
  /** The photo as JPEG bytes. */
  image: Buffer;
  rows: FixedRow[];
  products: SheetProduct[];
}

export class MatchRefusedError extends Error {}

export async function matchRows(
  { image, rows, products }: MatchInput,
  client: OpenAI = new OpenAI(),
): Promise<MatchedLine[]> {
  const productList = products
    .map((p) => `${p.id} | ${p.name}${p.code ? ` (${p.code})` : ''} | unit: ${p.unit}`)
    .join('\n');
  const rowList = rows.map((r, i) => `${i}: ${r.text}`).join('\n');
  const { $schema: _unused, ...schema } = z.toJSONSchema(MatchedLines);
  const response = await client.chat.completions.create({
    model: MATCH_MODEL,
    max_completion_tokens: 8000,
    // Only the reasoning model families accept this setting.
    ...(/^(gpt-5|o\d)/.test(MATCH_MODEL) ? { reasoning_effort: 'low' as const } : {}),
    response_format: {
      type: 'json_schema',
      json_schema: { name: 'matched_lines', strict: true, schema },
    },
    messages: [
      { role: 'system', content: SYSTEM },
      {
        role: 'user',
        content: [
          {
            type: 'image_url',
            image_url: { url: `data:image/jpeg;base64,${image.toString('base64')}` },
          },
          { type: 'text', text: `Products:\n${productList}\n\nOCR rows:\n${rowList}` },
        ],
      },
    ],
  });
  const choice = response.choices[0];
  if (choice?.message.refusal) throw new MatchRefusedError(choice.message.refusal);
  if (choice?.finish_reason === 'length') throw new Error('The model output was cut off.');
  const text = choice?.message.content;
  if (!text) throw new Error('The model returned no text.');
  return MatchedLines.parse(JSON.parse(text)).lines;
}
