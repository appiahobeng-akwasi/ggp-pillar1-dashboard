// Health check for the host's monitoring (decision 66): does the database answer, does file
// storage answer. Says nothing else: no versions, no counts, no names.
import type { APIRoute } from 'astro';
import { storage } from '../lib/platform/s3-storage';
import { serverRead } from '../lib/server-db';

const within = <T>(ms: number, work: Promise<T>): Promise<T> =>
  Promise.race([work, new Promise<T>((_, reject) => setTimeout(() => reject(new Error('timeout')), ms))]);

type Health = { status: 'ok' | 'down'; database: 'ok' | 'down'; storage: 'ok' | 'down' };

// The address is open to everyone, so its answer is kept for a few seconds: however often it is
// asked, it reaches the database and the file store at most once in that time, and never takes
// connections from signed-in people.
const KEEP_MS = 10_000;
let last: { at: number; health: Promise<Health> } | undefined;

async function check(): Promise<Health> {
  const database = await within(3000, serverRead('select 1'))
    .then(() => 'ok' as const)
    .catch(() => 'down' as const);
  const files = (await storage.reachable()) ? ('ok' as const) : ('down' as const);
  return { status: database === 'ok' && files === 'ok' ? 'ok' : 'down', database, storage: files };
}

export const GET: APIRoute = async () => {
  const now = Date.now();
  if (!last || now - last.at > KEEP_MS) last = { at: now, health: check() };
  const health = await last.health;
  return Response.json(health, { status: health.status === 'ok' ? 200 : 503, headers: { 'cache-control': 'no-store' } });
};
