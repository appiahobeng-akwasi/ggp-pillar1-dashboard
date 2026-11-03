import type { APIRoute } from 'astro';
import { storage } from '../../../lib/platform/s3-storage';
import { asUser } from '../../../lib/server-db';

// Opens one of a submission's files for someone who may review it (decision 35): the database
// lists the files that person may open; the link works for 60 seconds.
export const GET: APIRoute = async ({ params, url, locals }) => {
  const user = locals.user;
  const id = params['id'] ?? '';
  const path = url.searchParams.get('path') ?? '';
  if (!user || !/^[0-9a-f-]{36}$/.test(id) || !path) return new Response(null, { status: 404 });
  const file = await asUser(user.claims, async (db) => {
    const { rows } = await db.query<{ label: string; file_path: string }>('select label, file_path from review_files($1) where file_path = $2', [id, path]);
    return rows[0] ?? null;
  });
  if (!file) return new Response(null, { status: 404 });
  const extension = file.file_path.split('.').pop() ?? '';
  const name = file.label.endsWith(`.${extension}`) ? file.label : `${file.label}.${extension}`;
  return new Response(null, { status: 302, headers: { location: await storage.signedDownloadUrl(file.file_path, name), 'cache-control': 'no-store' } });
};
