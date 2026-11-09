/**
 * Where to send the user back to after a form post. Only paths on this site are
 * allowed, so a crafted form cannot redirect to another site ("//evil.example",
 * "/\evil.example" and full URLs all fall back to the home page).
 */
export function safeReturnPath(value: unknown): string {
  if (typeof value !== 'string' || value.length === 0 || value.length > 2000) return '/';
  if (!value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return '/';
  // Printable ASCII only. Addresses arrive percent-encoded, so nothing real is lost, and a
  // character outside it cannot go into the Location header (the redirect would fail with a 500).
  for (const ch of value) {
    const code = ch.charCodeAt(0);
    if (code < 0x21 || code > 0x7e) return '/';
  }
  return value;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A real UUID. (Thirty-six hyphens or hex digits are not one, and the database refuses them with an error.) */
export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID.test(value);
}

/** The largest page number accepted: far past any real list, small enough to stay a valid offset. */
export const MAX_PAGE = 10_000;

/** A page number from the address: 1 when missing or not a number, never past MAX_PAGE. */
export function pageNumber(value: string | null): number {
  const page = Number.parseInt(value ?? '1', 10);
  return Number.isFinite(page) && page >= 1 ? Math.min(page, MAX_PAGE) : 1;
}
