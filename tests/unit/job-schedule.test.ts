// When each scheduled job runs (decision 119). Kinshasa is UTC+1, so 07:00 there is 06:00 UTC.
import { describe, expect, it } from 'vitest';
import { effectiveState, FREQUENCIES, isDue, lastSlot, nextRun, type Schedule } from '../../src/lib/jobs/schedule';

const at = (iso: string) => new Date(iso);
const daily: Schedule = { job: 'daily', frequency: 'daily', hour: 7, weekday: null, state: 'active', pausedUntil: null };

describe('scheduled times (Kinshasa)', () => {
  it('daily at 07:00 Kinshasa is 06:00 UTC', () => {
    expect(lastSlot(daily, at('2026-11-06T06:30:00Z'))?.toISOString()).toBe('2026-11-06T06:00:00.000Z');
    expect(lastSlot(daily, at('2026-11-06T05:59:00Z'))?.toISOString()).toBe('2026-11-05T06:00:00.000Z');
    expect(nextRun(daily, at('2026-11-06T06:30:00Z'))?.toISOString()).toBe('2026-11-07T06:00:00.000Z');
  });

  it('a late-evening Kinshasa hour falls on the right day in UTC', () => {
    const late: Schedule = { ...daily, hour: 0 };
    // 00:00 Kinshasa on 7 Nov is 23:00 UTC on 6 Nov.
    expect(nextRun(late, at('2026-11-06T12:00:00Z'))?.toISOString()).toBe('2026-11-06T23:00:00.000Z');
  });

  it('weekdays only skips Saturday and Sunday', () => {
    const weekdays: Schedule = { ...daily, frequency: 'weekdays' };
    // Friday 6 Nov 2026, after the run: next is Monday 9 Nov.
    expect(nextRun(weekdays, at('2026-11-06T07:00:00Z'))?.toISOString()).toBe('2026-11-09T06:00:00.000Z');
  });

  it('every 6 hours and every 12 hours count from the chosen hour', () => {
    const six: Schedule = { job: 'nightly', frequency: 'every_6h', hour: 2, weekday: null, state: 'active', pausedUntil: null };
    // 02:00, 08:00, 14:00, 20:00 Kinshasa = 01, 07, 13, 19 UTC.
    expect(nextRun(six, at('2026-11-06T07:30:00Z'))?.toISOString()).toBe('2026-11-06T13:00:00.000Z');
    const twelve: Schedule = { ...six, frequency: 'every_12h' };
    expect(nextRun(twelve, at('2026-11-06T07:30:00Z'))?.toISOString()).toBe('2026-11-06T13:00:00.000Z');
    expect(nextRun(twelve, at('2026-11-06T13:30:00Z'))?.toISOString()).toBe('2026-11-07T01:00:00.000Z');
  });

  it('weekly on a chosen day, fortnightly every other week', () => {
    const weekly: Schedule = { job: 'weekly', frequency: 'weekly', hour: 7, weekday: 1, state: 'active', pausedUntil: null };
    expect(nextRun(weekly, at('2026-11-06T12:00:00Z'))?.toISOString()).toBe('2026-11-09T06:00:00.000Z');
    const fortnightly: Schedule = { ...weekly, frequency: 'fortnightly' };
    const first = nextRun(fortnightly, at('2026-11-06T12:00:00Z'))!;
    const second = nextRun(fortnightly, first)!;
    expect(second.getTime() - first.getTime()).toBe(14 * 24 * 3_600_000);
    expect(first.getUTCDay()).toBe(1);
  });

  it('monthly runs on the 1st', () => {
    const monthly: Schedule = { job: 'month_end', frequency: 'monthly', hour: 1, weekday: null, state: 'active', pausedUntil: null };
    // 01:00 Kinshasa on 1 Dec is 00:00 UTC on 1 Dec.
    expect(nextRun(monthly, at('2026-11-06T12:00:00Z'))?.toISOString()).toBe('2026-12-01T00:00:00.000Z');
  });

  it('each job offers only sensible frequencies, its current one first', () => {
    expect(FREQUENCIES.month_end).toEqual(['monthly']);
    expect(FREQUENCIES.daily[0]).toBe('daily');
    expect(FREQUENCIES.weekly).toContain('fortnightly');
  });
});

describe('isDue: what the hourly tick starts', () => {
  it('runs once after its time, catches up a late tick, and not twice', () => {
    expect(isDue(daily, at('2026-11-06T05:59:00Z'), at('2026-11-05T06:01:00Z'))).toBe(false);
    expect(isDue(daily, at('2026-11-06T06:00:00Z'), at('2026-11-05T06:01:00Z'))).toBe(true);
    // GitHub started the tick 40 minutes late: still due.
    expect(isDue(daily, at('2026-11-06T06:40:00Z'), at('2026-11-05T06:01:00Z'))).toBe(true);
    // Already run on the schedule today.
    expect(isDue(daily, at('2026-11-06T07:00:00Z'), at('2026-11-06T06:02:00Z'))).toBe(false);
    // More than 3 hours late: left for the next time rather than run at an odd hour.
    expect(isDue(daily, at('2026-11-06T09:30:00Z'), at('2026-11-05T06:01:00Z'))).toBe(false);
    // Never run before.
    expect(isDue(daily, at('2026-11-06T06:10:00Z'), null)).toBe(true);
  });

  it('a stopped job never runs; a paused one waits for its pause to end and skips times inside it', () => {
    expect(isDue({ ...daily, state: 'stopped' }, at('2026-11-06T06:10:00Z'), null)).toBe(false);
    const paused: Schedule = { ...daily, state: 'paused', pausedUntil: at('2026-11-06T08:00:00Z') };
    expect(isDue(paused, at('2026-11-06T06:10:00Z'), null)).toBe(false);
    // The pause ended at 08:00 UTC; the 06:00 time fell inside it, so it is skipped.
    expect(isDue(paused, at('2026-11-06T08:30:00Z'), null)).toBe(false);
    expect(effectiveState(paused, at('2026-11-06T08:30:00Z'))).toBe('active');
    expect(nextRun(paused, at('2026-11-06T06:10:00Z'))?.toISOString()).toBe('2026-11-07T06:00:00.000Z');
    // The next day it runs as usual.
    expect(isDue(paused, at('2026-11-07T06:05:00Z'), null)).toBe(true);
    expect(nextRun({ ...daily, state: 'stopped' }, at('2026-11-06T06:10:00Z'))).toBeNull();
  });
});
