// POST /api/jobs/tick: the hourly call from the scheduler (decision 119). Starts every job whose
// time has come on the schedule set on the Jobs page. Needs "Authorization: Bearer <JOBS_SECRET>";
// closed when JOBS_SECRET is unset. Answers 500 if a job failed, so the scheduler alerts.
import type { APIRoute } from 'astro';
import { env } from '../../../lib/env';
import { secretMatches } from '../../../lib/jobs/secret';
import { runDueJobs } from '../../../lib/jobs/tick';
import { createMailer } from '../../../lib/platform/smtp-email';

export const POST: APIRoute = async ({ request }) => {
  if (!secretMatches(request.headers.get('authorization'), env.jobsSecret)) return new Response(null, { status: 404 });
  const results = await runDueJobs(new Date(), createMailer());
  const failed = results.some((r) => r.status === 'failed');
  return Response.json({ ran: results }, { status: failed ? 500 : 200 });
};
