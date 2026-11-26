// POST /api/similar {kind, text, exclude?}: the risks or decisions already recorded that are
// worded like the text, for the warning on the risk and decision forms (decision 180). Only
// people who may record risks and decisions may ask, and they get only what they may read. The
// text goes in the body, never in the address, so it stays out of logs.
import type { APIRoute } from 'astro';
import { mayRecord } from '../../lib/record-server';
import { findSimilar, isSimilarKind, MAX_TEXT } from '../../lib/similar';
import { asUser } from '../../lib/server-db';

const RECORD_ID = /^(RK|DC)-[0-9]{3}$/;

export const POST: APIRoute = async ({ request, locals }) => {
  const user = locals.user;
  if (!user) return Response.json({ ok: false, reason: 'signed_out' }, { status: 401 });
  if (!mayRecord(user)) return Response.json({ ok: false, reason: 'not_allowed' }, { status: 403 });
  const body = (await request.json().catch(() => null)) as { kind?: unknown; text?: unknown; exclude?: unknown } | null;
  if (!body || !isSimilarKind(body.kind) || typeof body.text !== 'string' || body.text.length > MAX_TEXT * 2) {
    return Response.json({ ok: false, reason: 'bad_request' }, { status: 400 });
  }
  const exclude = typeof body.exclude === 'string' && RECORD_ID.test(body.exclude) ? body.exclude : null;
  const kind = body.kind;
  const text = body.text;
  const lang = locals.lang === 'fr' ? 'fr' : 'en';
  // A suggestion only: if it cannot be worked out, the form says nothing rather than failing.
  const matches = await asUser(user.claims, (db) => findSimilar(db, kind, text, lang, exclude)).catch(() => []);
  return Response.json({ ok: true, matches }, { headers: { 'cache-control': 'no-store' } });
};
