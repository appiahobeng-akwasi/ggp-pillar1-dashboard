// How large a request body may be, checked from Content-Length before anything is read
// (decision 91). On Vercel the platform caps bodies too; on a plain Node host this is the only
// cap, so a stranger cannot make the server parse a huge form. Forms are small; the two forms
// that can carry a file without JavaScript (bulk upload and the update card) allow the 10 MB
// file limit plus the form around it. Resumable uploads set their own limit per piece (tus).

const KB = 1024;
const MB = 1024 * KB;
export const FORM_LIMIT = 64 * KB;
export const FILE_FORM_LIMIT = 11 * MB;

const WITH_BODY = new Set(['POST', 'PUT', 'PATCH']);

/** The largest body this request may have, or null when this check does not apply. */
export function bodyLimitFor(method: string, pathname: string): number | null {
  if (!WITH_BODY.has(method.toUpperCase())) return null;
  if (pathname === '/api/uploads' || pathname.startsWith('/api/uploads/')) return null;
  // The scheduler's calls (decisions 50 and 119) carry no body and the app never reads one; they
  // need only the secret. On Vercel an empty POST arrives without Content-Length, which the check
  // below refused, so no scheduled run ever got through (found 6 Nov 2026).
  if (pathname.startsWith('/api/jobs/')) return null;
  // Bulk upload (and its fixes form, which can carry many edited cells), the update card, and Pathway stage evidence.
  if (pathname.startsWith('/uploads/') || pathname === '/api/bulk/receive' || pathname.startsWith('/items/') || pathname === '/pathway') return FILE_FORM_LIMIT;
  return FORM_LIMIT;
}

/** Addresses that take JSON or raw bytes; every other address that takes a body takes a form. */
// /api/similar: possible duplicates for the risk and decision forms (decision 180).
// /api/gantt: reviewing and sending a change made on the Gantt chart (decision 206).
const NOT_FORMS = ['/api/uploads', '/api/evidence/', '/api/bulk/', '/api/jobs/', '/api/test/', '/api/similar', '/api/gantt'];
/** Posts that carry nothing and never read a body. */
const NO_BODY = new Set(['/auth/sign-out']);

/**
 * True when a page's form address is sent something that is not a form. Reading it as a form
 * would throw and count as a server error (logged, and alerting the administrators when
 * repeated), so it is refused up front with a plain "not accepted" (decision 127).
 */
export function notAForm(method: string, pathname: string, contentType: string | null): boolean {
  if (!WITH_BODY.has(method.toUpperCase())) return false;
  if (NO_BODY.has(pathname.replace(/\/+$/, '')) || NOT_FORMS.some((prefix) => pathname === prefix || pathname.startsWith(prefix.endsWith('/') ? prefix : `${prefix}/`))) return false;
  return !/^\s*(application\/x-www-form-urlencoded|multipart\/form-data)\b/i.test(contentType ?? '');
}

export type BodyVerdict = 'ok' | 'too_large' | 'length_required' | 'measure';

/**
 * Whether to accept a body of this declared length. A body sent in pieces of unknown total
 * (Transfer-Encoding) is refused where a limit applies. With neither header the body is usually
 * empty: on Vercel an empty form post (Sign out, the only form with no fields) arrives that way,
 * and refusing it meant nobody could sign out (found 8 Nov 2026). But over HTTP/2, or behind a
 * proxy that drops both headers, a body can still come, so the verdict is 'measure': read it,
 * up to the limit, with bodyWithinLimit before anything else does (decision 126).
 */
export function checkBody(method: string, pathname: string, contentLength: string | null, transferEncoding: string | null = null): BodyVerdict {
  const limit = bodyLimitFor(method, pathname);
  if (limit === null) return 'ok';
  if (contentLength === null || contentLength.trim() === '') {
    return transferEncoding === null || transferEncoding.trim() === '' ? 'measure' : 'length_required';
  }
  const length = Number(contentLength);
  if (!Number.isFinite(length) || length < 0) return 'length_required';
  return length > limit ? 'too_large' : 'ok';
}

/**
 * For a body of undeclared length: counts a copy of it, stopping as soon as it passes the limit,
 * so at most limit + 1 bytes are ever held. The request itself stays unread for the page.
 */
export async function bodyWithinLimit(request: Request, limit: number): Promise<boolean> {
  if (request.body === null) return true;
  const reader = request.clone().body!.getReader();
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return true;
      total += value.byteLength;
      if (total > limit) return false;
    }
  } finally {
    reader.cancel().catch(() => undefined);
  }
}
