// The runs list on Scheduled jobs: the filter read from the address, written back, and turned
// into SQL with bound values only.
import { describe, expect, it } from 'vitest';
import { runFilter, runFilterQuery, runWhere } from '../../src/lib/jobs/history';

const read = (q: string) => runFilter(new URLSearchParams(q));

describe('the runs filter', () => {
  it('defaults to every job, all runs, page 1', () => {
    expect(read('')).toEqual({ job: null, show: 'all', page: 1 });
  });

  it('reads a job, what to show and a page, and ignores anything else', () => {
    expect(read('run_job=weekly&show=done&page=3')).toEqual({ job: 'weekly', show: 'done', page: 3 });
    expect(read("run_job=drop table&show=everything&page=-2")).toEqual({ job: null, show: 'all', page: 1 });
  });

  it('writes back only what differs from the defaults', () => {
    expect(runFilterQuery({ job: null, show: 'all', page: 1 })).toBe('');
    expect(runFilterQuery({ job: 'daily', show: 'problems', page: 2 })).toBe('?run_job=daily&show=problems&page=2');
  });

  it('passes the job as a bound value, never as text in the SQL', () => {
    expect(runWhere(read(''))).toEqual({ sql: '', values: [] });
    const w = runWhere(read('run_job=month_end&show=problems'));
    expect(w.values).toEqual(['month_end']);
    expect(w.sql).toContain('r.job = $1');
    expect(w.sql).not.toContain('month_end');
    expect(w.sql).toContain("r.status in ('failed', 'skipped')");
    expect(runWhere(read('show=done')).sql).toContain("c.key <> 'emails_disabled'");
  });
});
