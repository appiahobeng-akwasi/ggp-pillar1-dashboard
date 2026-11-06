// GET /api/folds?to=open|closed&back=<path>: Expand all or Collapse all for one page (decision
// 120). Remembers the choice in that page's own "folds" cookie, then goes straight back. Only a
// path on this site is accepted, and only the section state is stored.
import type { APIRoute } from 'astro';
import { ALL_CLOSED, FOLD_COOKIE } from '../../lib/folds';
import { safeReturnPath } from '../../lib/http';

export const GET: APIRoute = ({ url, cookies, redirect }) => {
  const back = safeReturnPath(url.searchParams.get('back'));
  const path = new URL(back, url).pathname;
  const options = { path, sameSite: 'lax' as const, httpOnly: false, secure: url.protocol === 'https:', maxAge: 60 * 60 * 24 * 365 };
  if (url.searchParams.get('to') === 'closed') cookies.set(FOLD_COOKIE, ALL_CLOSED, options);
  else cookies.delete(FOLD_COOKIE, { path });
  return redirect(back, 303);
};
