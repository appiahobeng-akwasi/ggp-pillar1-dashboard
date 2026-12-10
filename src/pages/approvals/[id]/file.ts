import type { APIRoute } from 'astro';
import { reviewFile } from '../../../lib/evidence/access';
import { fileResponse } from '../../../lib/evidence/open';
import { isUuid } from '../../../lib/http';
import { auditUnavailableResponse, logAccess } from '../../../lib/security/access-log';

// One of a submission's files, for someone who may review it (decision 35): the database lists
// the files that person may open. A plain request downloads the file through a link that works for
// 60 seconds. With inline=1, a photo or a PDF is sent through the app instead (decisions 82 and
// 214). Fails closed (503) if access logging fails (decision 221).
export const GET: APIRoute = async ({ params, url, locals, request, clientAddress }) => {
  const user = locals.user;
  const id = params['id'] ?? '';
  const path = url.searchParams.get('path') ?? '';
  if (!user || !isUuid(id) || !path) return new Response(null, { status: 404 });
  const file = await reviewFile(user.claims, id, path);
  if (!file) return new Response(null, { status: 404 });
  const response = await fileResponse(file.path, file.label, url.searchParams.get('inline') === '1');
  const inline = response.status === 200;
  const logged = await logAccess(request, clientAddress, {
    eventType: inline ? 'file_preview' : 'file_open',
    userId: user.userId,
    objectType: 'submission_file',
    objectId: id,
    detail: { label: file.label, inline },
  });
  if (!logged) {
    await response.body?.cancel();
    return auditUnavailableResponse(locals.lang);
  }
  return response;
};
