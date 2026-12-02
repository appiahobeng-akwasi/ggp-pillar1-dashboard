// GET /api/suggest?q=: suggestions for the search box on the home page (decision 193). The pages
// the person may open whose name holds the text, then the records the Search page would find,
// read through row-level security as the person, SUGGEST_MAX in all. A suggestion only: if the
// records cannot be read, the pages are still offered and the box still submits to /search.
import type { APIRoute } from 'astro';
import { homeAccess, SUGGEST_MAX, suggestions } from '../../lib/home';
import { cleanQuery, findRecords, MIN_QUERY } from '../../lib/search';
import { asUser } from '../../lib/server-db';

export const GET: APIRoute = async ({ url, locals }) => {
  const user = locals.user;
  if (!user) return Response.json({ ok: false, reason: 'signed_out' }, { status: 401 });
  const q = cleanQuery(url.searchParams.get('q'));
  const lang = locals.lang === 'fr' ? 'fr' : 'en';
  const hits = q.length < MIN_QUERY ? [] : await asUser(user.claims, (db) => findRecords(db, q, lang, SUGGEST_MAX)).catch(() => []);
  // Personal (what this person may read), so never kept by a browser or a shared cache.
  return Response.json({ ok: true, q, suggestions: suggestions(lang, homeAccess(user.role), q, hits) }, { headers: { 'cache-control': 'no-store' } });
};
