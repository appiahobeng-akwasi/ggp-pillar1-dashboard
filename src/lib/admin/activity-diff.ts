// Before-and-after diff helper for /admin/activity (decision 217).
// Skips internal or noisy columns, formats scalar and structured values cleanly, and cuts long
// text at 120 characters so the page can offer a zero-script <details> disclosure.

export const DIFF_TRUNCATE_AT = 120;

export const SKIP_DIFF_COLUMNS: ReadonlySet<string> = new Set([
  'updated_at',
  'created_at',
  'updated_by',
  'auth_user_id',
  'file_sha256',
  'checksum_sha256',
  'last_sign_in_at',
]);

export type FieldChange = {
  field: string;
  before: string | null;
  after: string | null;
};

export type TruncatedText = {
  short: string;
  full: string;
  truncated: boolean;
};

function isBlank(value: unknown): boolean {
  return value === null || value === undefined || value === '';
}

function stableStringify(value: unknown): string {
  if (value === null || value === undefined) return 'null';
  if (typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  const entries = Object.keys(value as Record<string, unknown>)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${stableStringify((value as Record<string, unknown>)[k])}`);
  return `{${entries.join(',')}}`;
}

function valuesEqual(a: unknown, b: unknown): boolean {
  if (isBlank(a) && isBlank(b)) return true;
  if (isBlank(a) || isBlank(b)) return false;
  if (typeof a === 'object' || typeof b === 'object') {
    return stableStringify(a) === stableStringify(b);
  }
  return a === b;
}

export function formatDiffValue(value: unknown): string | null {
  if (isBlank(value)) return null;
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (Array.isArray(value)) {
    if (value.length === 0) return null;
    if (value.every((item) => item === null || typeof item !== 'object')) {
      return value.map((item) => (item === null ? '' : String(item))).join(', ');
    }
    return JSON.stringify(value);
  }
  return JSON.stringify(value);
}

/**
 * Computes field-level changes from an audit_log row's before and after JSON objects.
 * Skips internal timestamp and technical columns.
 */
export function diffAuditRow(
  before: Record<string, unknown> | null,
  after: Record<string, unknown> | null,
  action: string,
): FieldChange[] {
  const b = before ?? {};
  const a = after ?? {};
  const changes: FieldChange[] = [];

  if (action === 'insert') {
    for (const key of Object.keys(a).sort()) {
      if (SKIP_DIFF_COLUMNS.has(key)) continue;
      const formatted = formatDiffValue(a[key]);
      if (formatted === null) continue;
      changes.push({ field: key, before: null, after: formatted });
    }
    return changes;
  }

  if (action === 'delete') {
    for (const key of Object.keys(b).sort()) {
      if (SKIP_DIFF_COLUMNS.has(key)) continue;
      const formatted = formatDiffValue(b[key]);
      if (formatted === null) continue;
      changes.push({ field: key, before: formatted, after: null });
    }
    return changes;
  }

  const keys = Array.from(new Set([...Object.keys(b), ...Object.keys(a)])).sort();
  for (const key of keys) {
    if (SKIP_DIFF_COLUMNS.has(key)) continue;
    if (valuesEqual(b[key], a[key])) continue;
    changes.push({
      field: key,
      before: formatDiffValue(b[key]),
      after: formatDiffValue(a[key]),
    });
  }
  return changes;
}

/** Cuts values longer than `max` characters, returning both the short preview and full text. */
export function truncateDiffValue(text: string, max: number = DIFF_TRUNCATE_AT): TruncatedText {
  if (text.length <= max) {
    return { short: text, full: text, truncated: false };
  }
  return {
    short: `${text.slice(0, max).trimEnd()}...`,
    full: text,
    truncated: true,
  };
}
