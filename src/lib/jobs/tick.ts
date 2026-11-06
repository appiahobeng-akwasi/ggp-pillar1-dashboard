// The hourly tick (decision 119): the scheduler calls it once an hour (POST /api/jobs/tick or
// `npm run jobs -- tick`); it starts every job whose scheduled time has come, as set on the Jobs
// page. Also loads the schedules for that page and tells super administrators when a job is stopped.
import type pg from 'pg';
import { t, type Lang, type MessageKey } from '../../i18n';
import type { Mailer } from '../email/mailer';
import { env } from '../env';
import { inServerTransaction } from '../server-db';
import { isDue, type Frequency, type Schedule, type ScheduleState } from './schedule';
import { JOBS, runJob, type JobName, type JobResult } from './run';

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
  const due = await inServerTransaction(async (db) => {
    const schedules = await loadSchedules(db);
    const { rows } = await db.query<{ job: JobName; last: Date }>(
      "select job, max(started_at) as last from job_runs where triggered_by = 'schedule' group by job",
    );
    return schedules.filter((s) => isDue(s, now, rows.find((r) => r.job === s.job)?.last ?? null)).map((s) => s.job);
  });
  const results: JobResult[] = [];
  for (const job of due) results.push(await runJob(job, { triggeredBy: 'schedule', mailer }));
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
    const body = t(lang, 'jobs.stopped_alert_body', { job: name, by, reason });
    await mailer
      .send({ to: r.email, subject: t(lang, 'jobs.stopped_alert_subject', { job: name }), text: `${body}\n\n${link}`, html: `<p>${body}</p><p><a href="${link}">${link}</a></p>` })
      .catch(() => undefined);
  }
}
