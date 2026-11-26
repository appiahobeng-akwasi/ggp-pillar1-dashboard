import type { APIRoute } from 'astro';
import { safeExternalUrl } from '../../lib/evidence/url';
import { storage } from '../../lib/platform/s3-storage';
import { asUser } from '../../lib/server-db';

// Opens an evidence file through a link that works for 60 seconds, or redirects to its verified
// external web link, only for people whose row-level security lets them see this evidence
// (CLAUDE.md: restricted data by short-lived signed URLs; Revised Scope section 14).
export const GET: APIRoute = async ({ params, locals }) => {
  if (!locals.user) return new Response(null, { status: 401 });
  const found = await asUser(locals.user.claims, async (db) => {
    const { rows } = await db.query<{ file_path: string | null; external_url: string | null; title: string }>(
      'select file_path, external_url, title from evidence_items where evidence_id = $1',
      [params['id']],
    );
    return rows[0] ?? null;
  });
  if (!found) return new Response(null, { status: 404 });
  if (found.file_path) {
    const extension = found.file_path.split('.').pop() ?? '';
    return new Response(null, {
      status: 302,
      headers: { location: await storage.signedDownloadUrl(found.file_path, `${found.title}.${extension}`), 'cache-control': 'no-store' },
    });
  }
  const url = locals.user.role !== 'viewer_counterpart' ? safeExternalUrl(found.external_url) : null;
  if (url) {
    return new Response(null, { status: 302, headers: { location: url, 'cache-control': 'no-store' } });
  }
  return new Response(null, { status: 404 });
};
