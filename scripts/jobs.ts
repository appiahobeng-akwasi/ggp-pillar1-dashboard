// Runs a scheduled job (build step 12). For system cron or any scheduler. Examples:
//   npm run jobs -- daily
//   npm run jobs -- month_end --date 2026-11-30
//   npm run jobs -- tick           every hour: runs what is due on the Jobs page schedules (decision 119)
// Exits with 1 if the job failed, so the scheduler can alert. See docs/manuals/admin-guide.md.
import { parseArgs } from 'node:util';
import { defaultRunDate, isJob, isRunDate, JOBS, runJob, type JobResult } from '../src/lib/jobs/run';
import { runDueJobs } from '../src/lib/jobs/tick';
import { createMailer } from '../src/lib/platform/smtp-email';
import { closePool } from '../src/lib/server-db';

const { positionals, values } = parseArgs({ allowPositionals: true, options: { date: { type: 'string' } } });
const job = positionals[0];
if ((!isJob(job) && job !== 'tick') || (values.date !== undefined && (job === 'tick' || !isRunDate(values.date)))) {
  console.error(`Usage: npm run jobs -- <${JOBS.join('|')}> [--date YYYY-MM-DD]\n       npm run jobs -- tick`);
  process.exit(1);
}

// The nightly checks close escalations against how overdue items are "today": for a past date
// they would close live ones. They run for today only.
if (job === 'nightly' && values.date !== undefined && values.date < defaultRunDate('nightly')) {
  console.error('The nightly checks run for today only, not for a past date.');
  process.exit(1);
}

try {
  const results: JobResult[] =
    job === 'tick' ? await runDueJobs(new Date(), createMailer()) : [await runJob(job, { date: values.date, triggeredBy: 'schedule', mailer: createMailer() })];
  if (results.length === 0) console.log('Nothing is due.');
  for (const result of results) console.log(`${result.job} for ${result.runFor}: ${result.status} ${JSON.stringify(result.counts)}${result.error ? ` (${result.error})` : ''}`);
  // Partly failed (some emails not sent, decision 92) also exits 1, so the scheduler alerts.
  process.exitCode = results.some((r) => r.status === 'failed' || r.status === 'partial') ? 1 : 0;
} finally {
  await closePool();
}
