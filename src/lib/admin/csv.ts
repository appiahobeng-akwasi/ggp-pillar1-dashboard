// Shared CSV writer for administrator exports (/admin/activity.csv, /admin/files.csv).
// Uses UTF-8 with BOM so Excel displays French accents properly, CRLF line endings per RFC 4180,
// and reuses csvCell() to neutralise spreadsheet formula injection (=, +, -, @, tab, CR).
import { csvCell } from '../bulk/csv';

export const CSV_BOM = '\uFEFF';

export function formatCsv(headers: readonly string[], rows: readonly (readonly unknown[])[]): string {
  const lines = [
    headers.map(csvCell).join(','),
    ...rows.map((row) => row.map(csvCell).join(',')),
  ];
  return `${CSV_BOM}${lines.join('\r\n')}\r\n`;
}

export function csvResponse(body: string, filename: string): Response {
  return new Response(body, {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="${filename}"`,
      'cache-control': 'private, no-store',
    },
  });
}
