// The hourly tick (decision 119): the scheduler calls it once an hour (POST /api/jobs/tick or
// `npm run jobs -- tick`); it starts every job whose scheduled time has come, as set on the Jobs
// page. Also loads the schedules for that page and tells super administrators when a job is stopped.
import type pg from 'pg';
import { t, type Lang, type MessageKey } from '../../i18n';
import type { Mailer } from '../email/mailer';
import { env } from '../env';
import { inServerTransaction } from '../server-db';
import { logError } from '../errors';
import { alertEmail } from '../email/alert';
import { deliverTaggedEmails } from '../notices/tagged-send';
import { isDue, missedSlotAlert, type Frequency, type Schedule, type ScheduleState } from './schedule';
import { JOBS, runJob, type JobName, type JobResult } from './run';

/** A run still marked as running after this long was cut off by the host and will never finish. */
const STUCK_MINUTES = 60;

export type ScheduleRow = Schedule & { reason: string | null; updatedByName: string | null; updatedAt: Date };

/** The four schedules, in the order of JOBS. Runs as whoever `db` is (admins only, under RLS). */
export async function loadSchedules(db: pg.ClientBase): Promise<ScheduleRow[]> {
  const { rows } = await db.query<{
    job: JobName;
    frequency: Frequency;
    hour: number;
    weekday: number | null;
    state: ScheduleState;
    paused_until: Date | null;
    reason: string | null;
    by: string | null;
    updated_at: Date;
  }>(
    `select s.job, s.frequency, s.hour, s.weekday, s.state, s.paused_until, s.reason, p.full_name as by, s.updated_at
       from job_schedules s left join app_users u on u.user_id = s.updated_by left join people p on p.person_id = u.person_id`,
  );
  return JOBS.flatMap((job) => {
    const r = rows.find((x) => x.job === job);
    return r
      ? [{ job, frequency: r.frequency, hour: r.hour, weekday: r.weekday, state: r.state, pausedUntil: r.paused_until, reason: r.reason, updatedByName: r.by, updatedAt: r.updated_at }]
      : [];
  });
}

/** Starts every job that is due now, one after another (nightly before daily). */
export async function runDueJobs(now: Date, mailer: Mailer | null): Promise<JobResult[]> {
  const { due, stuck, missed } = await inServerTransaction(async (db) => {
    // A run the host cut off never records its end: close it as failed, so it shows on the Jobs
    // page, alerts the super administrators and no longer counts as done.
    const closed = await db.query<{ job: JobName; run_for: string }>(
      `update job_runs set status = 'failed', finished_at = now(), error = 'The run did not finish: the host stopped it.'
        where status = 'running' and started_at < now() - make_interval(mins => $1)
        returning job, run_for::text`,
      [STUCK_MINUTES],
    );
    const schedules = await loadSchedules(db);
    // Only a run that worked (or is still going) counts as the scheduled time being done. A
    // failed or skipped run leaves the job due, so the scheduler's retry and the next hourly
    // call try it again within the catch-up window, and a second failure shows as a failed call.
    const { rows } = await db.query<{ job: JobName; last_scheduled: Date | null; last_any: Date | null }>(
      `select job,
              max(started_at) filter (where triggered_by = 'schedule') as last_scheduled,
              max(started_at) as last_any
         from job_runs
        where status in ('running', 'succeeded', 'partial')
        group by job`,
    );
    const byJob = new Map(rows.map((r) => [r.job, r]));
    const dueJobs = schedules.filter((s) => isDue(s, now, byJob.get(s.job)?.last_scheduled ?? null)).map((s) => s.job);
    const missedAlerts: { job: JobName; slot: string; lateHours: number }[] = [];
    for (const s of schedules) {
      if (dueJobs.includes(s.job)) continue;
      const alert = missedSlotAlert(s, now, byJob.get(s.job)?.last_any ?? null);
      if (!alert) continue;
      const slotIso = alert.slot.toISOString();
      const seen = await db.query<{ ok: number }>(
        `select 1 as ok from error_log
          where source = 'job' and detail ->> 'job' = $1 and detail ->> 'missedSlot' = $2
          limit 1`,
        [s.job, slotIso],
      );
      if (seen.rows.length === 0) missedAlerts.push({ job: s.job, slot: slotIso, lateHours: alert.lateHours });
    }
    return { due: dueJobs, stuck: closed.rows, missed: missedAlerts };
  });
  for (const run of stuck) await logError({ source: 'job', error: new Error('A scheduled job did not finish: the host stopped it.'), detail: { job: run.job, runFor: run.run_for } }, mailer);
  for (const m of missed) {
    await logError(
      {
        source: 'job',
        error: new Error(`Scheduled job ${m.job} missed its expected slot (${m.slot}) by ${m.lateHours} hours.`),
        detail: { job: m.job, missedSlot: m.slot, lateHours: m.lateHours },
      },
      mailer,
    );
  }
  const results: JobResult[] = [];
  for (const job of due) results.push(await runJob(job, { triggeredBy: 'schedule', mailer }));
  // Any notice that named someone and was not emailed straight away goes now (decision 171).
  await deliverTaggedEmails(mailer).catch((error) => logError({ source: 'email', error, detail: { kind: 'tagged' } }));
  return results;
}

/** Emails the super administrators that a job was stopped, who stopped it and why. */
export async function alertJobStopped(job: JobName, reason: string, by: string, mailer: Mailer | null): Promise<void> {
  if (!mailer) return;
  const recipients = await inServerTransaction(async (db) => {
    const { rows } = await db.query<{ email: string; lang: Lang }>(
      `select u.email, p.preferred_language as lang from app_users u join people p using (person_id)
        where u.is_active and u.app_role = 'super_admin'`,
    );
    return rows;
  });
  const link = `${env.appBaseUrl}/admin/jobs`;
  for (const r of recipients) {
    const lang: Lang = r.lang === 'fr' ? 'fr' : 'en';
    const name = t(lang, `jobs.job_${job}` as MessageKey);
    // The reason is what an administrator typed: plain text only, never markup in the email.
    const body = t(lang, 'jobs.stopped_alert_body', { job: name, by, reason: reason.slice(0, 300) });
    await mailer
      .send({ to: r.email, ...alertEmail(lang, { subject: t(lang, 'jobs.stopped_alert_subject', { job: name }), body, href: link, label: t(lang, 'nav.jobs') }) })
      .catch(() => undefined);
  }
}
