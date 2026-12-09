import type { APIRoute } from 'astro';
import { reviewFile } from '../../../lib/evidence/access';
import { fileResponse } from '../../../lib/evidence/open';
import { isUuid } from '../../../lib/http';

// One of a submission's files, for someone who may review it (decision 35): the database lists
// the files that person may open. A plain request downloads the file through a link that works for
// 60 seconds. With inline=1, a photo or a PDF is sent through the app instead (decisions 82 and
// 214), so the page can show it on request without loading anything from the storage host.
export const GET: APIRoute = async ({ params, url, locals }) => {
  const user = locals.user;
  const id = params['id'] ?? '';
  const path = url.searchParams.get('path') ?? '';
  if (!user || !isUuid(id) || !path) return new Response(null, { status: 404 });
  const file = await reviewFile(user.claims, id, path);
  if (!file) return new Response(null, { status: 404 });
  return fileResponse(file.path, file.label, url.searchParams.get('inline') === '1');
};
