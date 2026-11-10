// Health check for the host's monitoring (decision 66): does the database answer, does file
// storage answer. Says nothing else: no versions, no counts, no names.
import type { APIRoute } from 'astro';
import { checkHealth, keptHealth } from '../lib/health';
import { storage } from '../lib/platform/s3-storage';
import { serverRead } from '../lib/server-db';

// The address is open to everyone, so its answer is kept for a few seconds and one check runs at
// a time: however often it is asked, it never takes connections from signed-in people. Each part
// is tried twice before it counts as down (decision 128).
const health = keptHealth(() =>
  checkHealth({
    database: () => serverRead('select 1').then(() => true),
    storage: () => storage.reachable(),
  }),
);

export const GET: APIRoute = async () => {
  const answer = await health();
  return Response.json(answer, { status: answer.status === 'ok' ? 200 : 503, headers: { 'cache-control': 'no-store' } });
};
