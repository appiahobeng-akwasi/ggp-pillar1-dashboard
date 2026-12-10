import type { APIRoute } from 'astro';
import { uploadedFile } from '../../../lib/evidence/access';
import { fileResponse } from '../../../lib/evidence/open';
import { isUuid } from '../../../lib/http';
import { auditUnavailableResponse, logAccess } from '../../../lib/security/access-log';

// Opens a file the person uploaded but that is not approved yet. Row-level security shows each
// person only their own uploads (and admins all). With inline=1 a photo or a PDF opens in the
// browser instead of being saved (decision 214). Fails closed (503) if access logging fails
// (decision 221).
export const GET: APIRoute = async ({ params, url, locals, request, clientAddress }) => {
  if (!locals.user) return new Response(null, { status: 401 });
  const id = params['uploadId'] ?? '';
  if (!isUuid(id)) return new Response(null, { status: 404 });
  const found = await uploadedFile(locals.user.claims, id);
  if (!found) return new Response(null, { status: 404 });
  const response = await fileResponse(found.path, found.label, url.searchParams.get('inline') === '1');
  const inline = response.status === 200;
  const logged = await logAccess(request, clientAddress, {
    eventType: inline ? 'file_preview' : 'file_open',
    userId: locals.user.userId,
    objectType: 'evidence_upload',
    objectId: id,
    detail: { label: found.label, inline },
  });
  if (!logged) {
    await response.body?.cancel();
    return auditUnavailableResponse(locals.lang);
  }
  return response;
};
