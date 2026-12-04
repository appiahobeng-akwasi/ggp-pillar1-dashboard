// POST /api/gantt: a change made on the Gantt chart (decision 206).
//   {action: 'review', chart, edits}  what the change is, what it affects and who may approve it
//   {action: 'send', chart, edits, extend, reason, approver, token, submissionId, fixes}  sends it,
//     with any details the check asked for, filled in on the review (decision 209)
// The change is an update like any other: it goes through the gate and waits for approval, and
// nothing on the chart moves until it is approved (CLAUDE.md rule 2). Row-level security and
// user_can_submit() decide who may send one; the answer is in the person's own language.
import type { APIRoute } from 'astro';
import { isUuid } from '../../lib/http';
import { readEdits } from '../../lib/gantt-edit';
import { readFixes } from '../../lib/gantt-fix';
import { MAX_REASON, PROGRAMME, reviewChange, sendChange } from '../../lib/gantt-server';
import { sentLink } from '../../lib/approvers';
import { t } from '../../i18n';

const CHART = /^[A-Za-z0-9_-]{1,20}$/;
const ITEM_KEY = /^(workstream|deliverable):[A-Za-z0-9_.-]{1,40}$/;
const TOKEN = /^[A-Za-z0-9_-]{16,64}$/;

const noStore = { 'cache-control': 'no-store' };

export const POST: APIRoute = async ({ request, locals }) => {
  const user = locals.user;
  if (!user) return Response.json({ ok: false, reason: 'signed_out' }, { status: 401 });
  const lang = locals.lang === 'fr' ? 'fr' : 'en';
  // JSON only: a form from another site cannot send it (the browser would ask first).
  if (!/^\s*application\/json\b/i.test(request.headers.get('content-type') ?? '')) {
    return Response.json({ ok: false, reason: 'bad_request' }, { status: 415 });
  }
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const chart = typeof body?.['chart'] === 'string' && CHART.test(body['chart']) ? body['chart'] : null;
  const edits = readEdits(body?.['edits']);
  if (!body || chart === null || edits === null) {
    return Response.json({ ok: false, message: t(lang, 'gantt.edit.bad_request') }, { status: 400, headers: noStore });
  }

  if (body['action'] === 'review') {
    const review = await reviewChange(user, lang, chart, edits);
    return Response.json(review, { status: review.ok ? 200 : 422, headers: noStore });
  }

  if (body['action'] === 'send') {
    const extend = Array.isArray(body['extend']) ? body['extend'].filter((k): k is string => typeof k === 'string' && ITEM_KEY.test(k)).slice(0, 50) : [];
    const reason = typeof body['reason'] === 'string' ? body['reason'].slice(0, MAX_REASON) : null;
    const approver = isUuid(body['approver']) ? (body['approver'] as string) : null;
    const token = typeof body['token'] === 'string' && TOKEN.test(body['token']) ? body['token'] : null;
    const submissionId = isUuid(body['submissionId']) ? (body['submissionId'] as string) : null;
    const fixes = readFixes(body['fixes']);
    const sent = await sendChange(user, lang, chart, { edits, extend, reason, approver, token, submissionId, fixes });
    if (!sent.ok) return Response.json(sent, { status: 422, headers: noStore });
    const base = `/gantt?reform=${encodeURIComponent(chart === PROGRAMME ? PROGRAMME : chart)}`;
    return Response.json({ ok: true, redirect: sentLink(base, sent.approver, '1', sent.replaced ? { replaced: '1' } : {}) }, { headers: noStore });
  }

  return Response.json({ ok: false, message: t(lang, 'gantt.edit.bad_request') }, { status: 400, headers: noStore });
};
