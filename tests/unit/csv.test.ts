// Unit tests for the administrator CSV writer (decision 217): UTF-8 BOM, CRLF endings,
// French accents, RFC 4180 quoting and spreadsheet formula-injection protection.
import { describe, expect, it } from 'vitest';
import { CSV_BOM, csvResponse, formatCsv } from '../../src/lib/admin/csv';

describe('formatCsv()', () => {
  it('starts with UTF-8 BOM, uses CRLF endings and preserves French accents', () => {
    const out = formatCsv(
      ['Date et heure', 'Événement', 'Détails'],
      [['10 déc. 2026', 'Modification : jalon', 'Réforme agricole, étape "validation"']],
    );
    expect(out.startsWith(CSV_BOM)).toBe(true);
    expect(out.endsWith('\r\n')).toBe(true);
    const lines = out.slice(CSV_BOM.length).split('\r\n');
    expect(lines[0]).toBe('"Date et heure","Événement","Détails"');
    expect(lines[1]).toBe('"10 déc. 2026","Modification : jalon","Réforme agricole, étape ""validation"""');
    expect(lines[2]).toBe('');
  });

  it('prefixes cells starting with =, +, -, @, tab or CR with an apostrophe to block formula injection', () => {
    const out = formatCsv(
      ['Value'],
      [
        ['=CMD|"/C calc"!A0'],
        ['+1+1'],
        ['-2+3'],
        ['@SUM(1+1)'],
        ['\t=1+1'],
        ['\r=1+1'],
        ['safe =value inside'],
        [null],
        [undefined],
      ],
    );
    const lines = out.slice(CSV_BOM.length).trimEnd().split('\r\n').slice(1);
    expect(lines).toEqual([
      `"'=CMD|""/C calc""!A0"`,
      `"'+1+1"`,
      `"'-2+3"`,
      `"'@SUM(1+1)"`,
      `"'\t=1+1"`,
      `"'\r=1+1"`,
      '"safe =value inside"',
      '""',
      '""',
    ]);
  });

  it('sets UTF-8 CSV headers and no-store caching on the HTTP response', async () => {
    const res = csvResponse(formatCsv(['A'], [['1']]), 'activity-changes-2026-12-10.csv');
    expect(res.headers.get('content-type')).toBe('text/csv; charset=utf-8');
    expect(res.headers.get('content-disposition')).toBe('attachment; filename="activity-changes-2026-12-10.csv"');
    expect(res.headers.get('cache-control')).toBe('private, no-store');
    const bytes = new Uint8Array(await res.arrayBuffer());
    expect(Array.from(bytes.slice(0, 3))).toEqual([0xef, 0xbb, 0xbf]);
  });
});
