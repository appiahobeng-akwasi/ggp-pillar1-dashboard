// POST or GET /api/jobs/tick: the hourly call from the scheduler (decisions 119 and 224). Starts
// every job whose time has come on the schedule set on the Jobs page. Needs "Authorization: Bearer
// <JOBS_SECRET>" (or CRON_SECRET for host-managed schedules); closed when neither secret is set.
// Answers 500 if a job failed, so the scheduler alerts.
import type { APIRoute } from 'astro';
import { env } from '../../../lib/env';
import { secretMatches } from '../../../lib/jobs/secret';
import { runDueJobs } from '../../../lib/jobs/tick';
import { createMailer } from '../../../lib/platform/smtp-email';

const authorized = (request: Request): boolean => {
  const header = request.headers.get('authorization');
  return secretMatches(header, env.jobsSecret) || secretMatches(header, env.cronSecret);
};

const handle: APIRoute = async ({ request }) => {
  if (!authorized(request)) return new Response(null, { status: 404 });
  const results = await runDueJobs(new Date(), createMailer());
  const failed = results.some((r) => r.status === 'failed');
  return Response.json({ ran: results }, { status: failed ? 500 : 200 });
};

export const POST = handle;
export const GET = handle;
