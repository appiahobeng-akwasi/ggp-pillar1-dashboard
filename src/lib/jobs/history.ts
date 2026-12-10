// The history of job runs on Scheduled jobs: a page of 50 at a time, newest first, narrowed by
// job and by what the run did. Every run is kept; the page only chooses which to show. The last
// run of each job is read on its own, so a job that runs once a month keeps its "Last run" however
// many daily runs came after it.
import type pg from 'pg';
import { pageNumber } from '../http';
import { isJob, JOBS, type JobName } from './run';

export const RUNS_PER_PAGE = 50;

/** What a run did: every run, runs that did something (or failed or were skipped), or only problems. */
export const RUN_SHOWS = ['all', 'done', 'problems'] as const;
export type RunShow = (typeof RUN_SHOWS)[number];

export type RunFilter = { job: JobName | null; show: RunShow; page: number };

export type JobRun = {
  job_run_id: string;
  job: JobName;
  run_for: string;
  started_at: string;
  status: string;
  counts: Record<string, number> | null;
  error: string | null;
  by: string | null;
};

/** The filter from the address. Anything the page does not send is read as its default. */
export function runFilter(params: URLSearchParams): RunFilter {
  const job = params.get('run_job');
  const show = params.get('show');
  return {
    job: isJob(job) ? job : null,
    show: (RUN_SHOWS as readonly string[]).includes(show ?? '') ? (show as RunShow) : 'all',
    page: pageNumber(params.get('page')),
  };
}

/** The address for a filter, keeping only what differs from the defaults. */
export function runFilterQuery(filter: RunFilter): string {
  const p = new URLSearchParams();
  if (filter.job) p.set('run_job', filter.job);
  if (filter.show !== 'all') p.set('show', filter.show);
  if (filter.page > 1) p.set('page', String(filter.page));
  const q = p.toString();
  return q ? `?${q}` : '';
}

/**
 * A run that did something: it failed, was skipped or is still running, or one of its counts is
 * above zero. "Email is off" is a note, not something done.
 */
const DID_SOMETHING = `(r.status <> 'succeeded' or exists (
    select 1 from jsonb_each(coalesce(r.counts, '{}'::jsonb)) c
     where c.key <> 'emails_disabled' and jsonb_typeof(c.value) = 'number' and (c.value)::numeric > 0))`;

/** The where clause and its values for a filter. Only fixed text and bound values reach the SQL. */
export function runWhere(filter: RunFilter): { sql: string; values: unknown[] } {
  const parts: string[] = [];
  const values: unknown[] = [];
  if (filter.job) {
    values.push(filter.job);
    parts.push(`r.job = $${values.length}`);
  }
  if (filter.show === 'done') parts.push(DID_SOMETHING);
  if (filter.show === 'problems') parts.push(`r.status in ('failed', 'skipped')`);
  return { sql: parts.length ? `where ${parts.join(' and ')}` : '', values };
}

const RUN_SELECT = `select r.job_run_id, r.job, r.run_for::text, r.started_at::text, r.status, r.counts, r.error, p.full_name as by
  from job_runs r left join app_users u on u.user_id = r.triggered_by_user left join people p on p.person_id = u.person_id`;

/** One page of runs for the filter, and how many runs match it in all. */
export async function loadRuns(db: pg.ClientBase, filter: RunFilter): Promise<{ rows: JobRun[]; total: number }> {
  const { sql, values } = runWhere(filter);
  const total = (await db.query<{ n: number }>(`select count(*)::int as n from job_runs r ${sql}`, values)).rows[0]?.n ?? 0;
  const { rows } = await db.query<JobRun>(
    `${RUN_SELECT} ${sql} order by r.started_at desc, r.job_run_id limit ${RUNS_PER_PAGE} offset $${values.length + 1}`,
    [...values, (filter.page - 1) * RUNS_PER_PAGE],
  );
  return { rows, total };
}

/** The latest run of each job, however long ago. */
export async function loadLastRuns(db: pg.ClientBase): Promise<Map<JobName, JobRun>> {
  const { rows } = await db.query<JobRun>(
    `select distinct on (r.job) r.job_run_id, r.job, r.run_for::text, r.started_at::text, r.status, r.counts, r.error, p.full_name as by
       from job_runs r left join app_users u on u.user_id = r.triggered_by_user left join people p on p.person_id = u.person_id
      where r.job = any($1)
      order by r.job, r.started_at desc`,
    [[...JOBS]],
  );
  return new Map(rows.map((r) => [r.job, r]));
}

/** The latest completed or active run of each job (succeeded, partial or running), for cadence health. */
export async function loadLastSuccessfulRuns(db: pg.ClientBase): Promise<Map<JobName, Date>> {
  const { rows } = await db.query<{ job: JobName; last_ok: Date }>(
    `select job, max(started_at) as last_ok
       from job_runs
      where job = any($1) and status in ('running', 'succeeded', 'partial')
      group by job`,
    [[...JOBS]],
  );
  return new Map(rows.map((r) => [r.job, new Date(r.last_ok)]));
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The run just started with Run now, from its ID in the address; null for anything else. */
export async function loadRun(db: pg.ClientBase, id: string | null): Promise<JobRun | null> {
  if (!id || !UUID.test(id)) return null;
  const { rows } = await db.query<JobRun>(`${RUN_SELECT} where r.job_run_id = $1`, [id]);
  return rows[0] ?? null;
}
