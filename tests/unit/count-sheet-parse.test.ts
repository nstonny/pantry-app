import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isPreselected, isSavable, type MatchedLine } from '@/domain/count-sheet';
import { resetEnvCache } from '@/server/env';
import { ApiError } from '@/server/http';
import { parseCountSheet } from '@/server/services/count-sheet-parse';

vi.mock('@/server/services/products', () => ({
  listProducts: async () => [
    { id: 'rice', code: null, name: 'Rice', unit: 'kg', on_hand: '4' },
    { id: 'butter', code: null, name: 'Butter', unit: 'packs', on_hand: '3' },
  ],
}));

const photo = () =>
  sharp({ create: { width: 40, height: 40, channels: 3, background: '#fff' } })
    .png()
    .toBuffer();

const ocr = (lines: string[]) => ({ name: 'fake', read: async () => ({ lines, confidence: 0.9 }) });
const line = (over: Partial<MatchedLine>): MatchedLine => ({
  row: 0,
  product_id: 'rice',
  quantity: '5',
  unit_written: 'kg',
  unit_fits: true,
  struck_out: false,
  ...over,
});

beforeEach(() => {
  process.env.DATABASE_URL = 'postgres://x@localhost/x';
  process.env.GOOGLE_VISION_API_KEY = 'k';
  process.env.OPENAI_API_KEY = 'k';
  resetEnvCache();
});
afterEach(() => {
  delete process.env.GOOGLE_VISION_API_KEY;
  delete process.env.OPENAI_API_KEY;
  resetEnvCache();
});

describe('parseCountSheet', () => {
  it('turns OCR rows and the model answer into checked lines, without saving anything', async () => {
    const match = vi.fn(async () => [
      line({ row: 1 }),
      line({ row: 2, product_id: 'butter', quantity: '0', unit_written: 'packs' }),
      line({ row: 3, product_id: null, quantity: '2', unit_written: null }),
    ]);
    const result = await parseCountSheet(await photo(), {
      ocr: ocr(['Pantry Count Sheet', '1. Rice - 5 kg', 'O packs Butter', 'Flippy - 2']),
      match,
    });
    expect(result.lines.map((l) => [l.text, l.status, l.reasons])).toEqual([
      ['1. Rice - 5 kg', 'matched', []],
      ['0 packs Butter', 'needs-checking', ['zero-from-letter']],
      ['Flippy - 2', 'unmatched', []],
    ]);
    expect(result.products.map((p) => p.id)).toEqual(['rice', 'butter']);
    expect(new Set(result.lines.map((l) => l.client_mutation_id)).size).toBe(3);
  });

  it('is 503 when the OCR or model key is missing', async () => {
    delete process.env.OPENAI_API_KEY;
    resetEnvCache();
    await expect(parseCountSheet(await photo())).rejects.toMatchObject({
      status: 503,
      code: 'count_sheet_not_configured',
    });
  });

  it('is 502 count_sheet_failed when the model call throws', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const err = await parseCountSheet(await photo(), {
      ocr: ocr(['x']),
      match: async () => {
        throw new Error('boom');
      },
    }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 502, code: 'count_sheet_failed' });
  });
});

describe('review rules', () => {
  it('lets the owner save matched and needs-checking lines, preselecting only matched', () => {
    expect(isSavable('matched')).toBe(true);
    expect(isSavable('needs-checking')).toBe(true);
    for (const s of ['unmatched', 'struck-out', 'duplicate'] as const)
      expect(isSavable(s)).toBe(false);
    expect(isPreselected('matched')).toBe(true);
    expect(isPreselected('needs-checking')).toBe(false);
  });
});
