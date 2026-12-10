import type { APIRoute } from 'astro';
import { evidenceFile } from '../../lib/evidence/access';
import { fileResponse } from '../../lib/evidence/open';
import { safeExternalUrl } from '../../lib/evidence/url';
import { logAccess } from '../../lib/security/access-log';

// An evidence file, only for people whose row-level security lets them see this evidence
// (CLAUDE.md: restricted data by short-lived signed URLs; Revised Scope section 14). A plain
// request downloads it through a link that works for 60 seconds, or goes to the entry's verified
// web link. With inline=1, a photo or a PDF is sent through the app for the preview on
// /evidence/{id}/view (decision 214). The page that shows the preview is that one.
export const GET: APIRoute = async ({ params, url, locals, request, clientAddress }) => {
  if (!locals.user) return new Response(null, { status: 401 });
  const found = await evidenceFile(locals.user.claims, params['id'] ?? '');
  if (!found) return new Response(null, { status: 404 });
  if (found.file) {
    const response = await fileResponse(found.file.path, found.file.label, url.searchParams.get('inline') === '1');
    const inline = response.status === 200;
    await logAccess(request, clientAddress, {
      eventType: inline ? 'file_preview' : 'file_open',
      userId: locals.user.userId,
      objectType: 'evidence',
      objectId: found.evidenceId,
      detail: { label: found.file.label, inline },
    });
    return response;
  }
  const link = locals.user.role !== 'viewer_counterpart' ? safeExternalUrl(found.externalUrl) : null;
  if (link) {
    await logAccess(request, clientAddress, {
      eventType: 'file_open',
      userId: locals.user.userId,
      objectType: 'evidence',
      objectId: found.evidenceId,
      detail: { label: found.title, external: true },
    });
    return new Response(null, { status: 302, headers: { location: link, 'cache-control': 'no-store' } });
  }
  return new Response(null, { status: 404 });
};
