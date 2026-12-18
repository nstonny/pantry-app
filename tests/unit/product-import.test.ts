import { describe, expect, it } from 'vitest';
import {
  MAX_ROWS,
  parseCsv,
  parseNumber,
  parseUpload,
  templateFile,
  templateRows,
  validateRows,
} from '@/server/admin/product-import';
import { readXlsx, writeXlsx, unzip } from '@/server/admin/xlsx';

const csv = (s: string) => Buffer.from(s, 'utf8');

describe('csv parsing', () => {
  it('reads semicolons, commas, quotes, BOM and CRLF', () => {
    expect(parseCsv('﻿a;b;c\r\n1;"x;y";3\r\n')).toEqual([
      ['a', 'b', 'c'],
      ['1', 'x;y', '3'],
    ]);
    expect(parseCsv('a,b\n"he said ""hi""",2')).toEqual([
      ['a', 'b'],
      ['he said "hi"', '2'],
    ]);
  });
  it('keeps umlauts', () => {
    expect(parseCsv('Name\nÄpfel & Öl ß')).toEqual([['Name'], ['Äpfel & Öl ß']]);
  });
});

describe('numbers', () => {
  it('accepts decimal comma and point, rejects the rest', () => {
    expect(parseNumber('1,5')).toBe('1.5');
    expect(parseNumber('1.5')).toBe('1.5');
    expect(parseNumber('12')).toBe('12');
    for (const bad of ['-1', 'abc', '1.2.3', '1,000.50', '', '1e3', '1.2345']) {
      expect(parseNumber(bad), bad).toBeNull();
    }
  });
});

describe('xlsx round trip', () => {
  it('writes a workbook that reads back, with umlauts and special characters', () => {
    const rows = [
      ['Product ID', 'Product name'],
      ['A-1', 'Käse <Gouda> & "Brie"'],
    ];
    const buf = writeXlsx(rows);
    expect(unzip(buf).map((e) => e.name)).toContain('xl/worksheets/sheet1.xml');
    expect(readXlsx(buf)).toEqual(rows);
  });
  it('rejects a file that is not a workbook', () => {
    expect(() => readXlsx(Buffer.from('not a zip'))).toThrow();
  });
});

describe('templates', () => {
  it.each(['create', 'update'] as const)('the %s template is readable as xlsx and csv', (kind) => {
    const rows = templateRows(kind);
    expect(readXlsx(templateFile(kind, 'xlsx').body)).toEqual(rows);
    const text = templateFile(kind, 'csv').body.toString('utf8');
    expect(parseCsv(text).slice(0, 2)).toEqual(rows);
    // Each template parses cleanly as an upload.
    const p = parseUpload('t.csv', templateFile(kind, 'csv').body, kind);
    expect(p.ok).toBe(true);
  });
  it('the create template has the five documented columns plus ID', () => {
    expect(templateRows('create')[0]).toEqual([
      'Product ID',
      'Product name',
      'Opening stock',
      'Minimum stock',
      'Daily usage',
      'Maximum order',
    ]);
    expect(templateRows('update')[0]).toEqual([
      'Product ID',
      'Minimum stock',
      'Daily usage',
      'Maximum order',
    ]);
  });
});

describe('upload file checks', () => {
  it('rejects empty files, unknown and missing columns, and the wrong extension', () => {
    expect(parseUpload('a.csv', csv(''), 'create')).toMatchObject({
      ok: false,
      code: 'empty_file',
    });
    expect(
      parseUpload('a.csv', csv('Product ID;Product name;Opening stock\n'), 'create'),
    ).toMatchObject({ ok: false, code: 'empty_file' });
    expect(
      parseUpload(
        'a.csv',
        csv('Product ID;Product name;Opening stock;Colour\nA;B;1;red'),
        'create',
      ),
    ).toMatchObject({ ok: false, code: 'unknown_column', column: 'Colour' });
    expect(parseUpload('a.csv', csv('Product ID;Product name\nA;B'), 'create')).toMatchObject({
      ok: false,
      code: 'missing_column',
      column: 'Opening stock',
    });
    expect(parseUpload('a.txt', csv('x'), 'create')).toMatchObject({
      ok: false,
      code: 'unreadable',
    });
    expect(parseUpload('a.csv', csv('Product ID\nA'), 'update')).toMatchObject({
      ok: false,
      code: 'no_update_columns',
    });
  });
  it('the update file may not use create-only columns', () => {
    expect(parseUpload('a.csv', csv('Product ID;Product name\nA;B'), 'update')).toMatchObject({
      ok: false,
      code: 'unknown_column',
    });
  });
  it('enforces size and row limits', () => {
    expect(parseUpload('a.csv', Buffer.alloc(2 * 1024 * 1024 + 1), 'create')).toMatchObject({
      ok: false,
      code: 'file_too_large',
    });
    const many =
      'Product ID;Product name;Opening stock\n' +
      Array.from({ length: MAX_ROWS + 1 }, (_, i) => `P${i};N;1`).join('\n');
    expect(parseUpload('a.csv', csv(many), 'create')).toMatchObject({
      ok: false,
      code: 'too_many_rows',
    });
  });
});

const ok = (text: string, kind: 'create' | 'update') => {
  const p = parseUpload('a.csv', csv(text), kind);
  if (!p.ok) throw new Error(p.code);
  return p;
};
const existing = new Map([['A-1', { id: '1', code: 'A-1', min: '5', max: '20' }]]);

describe('create validation', () => {
  it('reports each problem with its row number', () => {
    const p = ok(
      'Product ID;Product name;Opening stock;Minimum stock;Daily usage;Maximum order\n' +
        'N-1;Milch;12,5;2;1;10\n' + // ok, decimal comma
        ';Brot;3;;;\n' + // no id
        'N-1;Dup;1;;;\n' + // duplicate in file
        'A-1;Exists;1;;;\n' + // exists in business
        'N-2;;1;;;\n' + // no name
        'N-3;Neg;-1;;;\n' + // negative
        'N-4;Order;1;10;;5\n' + // max below min
        'N-5;NoStock;;;;\n', // opening stock required
      'create',
    );
    const v = validateRows(p, 'create', existing);
    expect(v.planned.map((r) => r.code)).toEqual(['N-1']);
    expect(v.planned[0]).toMatchObject({ opening: '12.5', min: '2', max: '10' });
    const by = (row: number) => v.errors.filter((e) => e.row === row).map((e) => e.code);
    expect(by(3)).toEqual(['required']);
    expect(by(4)).toEqual(['duplicate_in_file']);
    expect(by(5)).toEqual(['already_exists']);
    expect(by(6)).toEqual(['required']);
    expect(by(7)).toEqual(['invalid_number']);
    expect(by(8)).toEqual(['max_below_min']);
    expect(by(9)).toEqual(['required']);
    expect(v.rejected).toBe(7);
    expect(v.create).toBe(1);
  });
});

describe('update validation', () => {
  it('only touches columns present; empty cells change nothing; unknown ids are errors', () => {
    const p = ok('Product ID;Minimum stock;Maximum order\nA-1;8;\nZ-9;1;2\nA-1;1;1\n', 'update');
    const v = validateRows(p, 'update', existing);
    expect(v.planned).toEqual([{ row: 2, code: 'A-1', min: '8' }]);
    expect(v.planned[0]).not.toHaveProperty('max');
    expect(v.planned[0]).not.toHaveProperty('usage');
    expect(v.errors.find((e) => e.row === 3)?.code).toBe('unknown_product');
    expect(v.errors.find((e) => e.row === 4)?.code).toBe('duplicate_in_file');
  });
  it('checks max against the stored minimum when only one is given', () => {
    const v = validateRows(ok('Product ID;Maximum order\nA-1;3\n', 'update'), 'update', existing);
    expect(v.errors[0]).toMatchObject({ row: 2, code: 'max_below_min' });
  });
});
