// When each scheduled job runs (decision 119). Kinshasa is UTC+1, so 07:00 there is 06:00 UTC.
import { describe, expect, it } from 'vitest';
import { catchUpHours, effectiveState, FREQUENCIES, isDue, lastSlot, missedSlotAlert, nextRun, scheduleHealth, type Schedule } from '../../src/lib/jobs/schedule';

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
    // GitHub started the tick 40 minutes late, or even 8 hours late: still due within daily 18h catch-up.
    expect(isDue(daily, at('2026-11-06T06:40:00Z'), at('2026-11-05T06:01:00Z'))).toBe(true);
    expect(isDue(daily, at('2026-11-06T14:00:00Z'), at('2026-11-05T06:01:00Z'))).toBe(true);
    // Already run on the schedule today.
    expect(isDue(daily, at('2026-11-06T07:00:00Z'), at('2026-11-06T06:02:00Z'))).toBe(false);
    // Past the 18-hour daily catch-up window: left for the next day.
    expect(isDue(daily, at('2026-11-07T00:30:00Z'), at('2026-11-05T06:01:00Z'))).toBe(false);
    // Never run before.
    expect(isDue(daily, at('2026-11-06T06:10:00Z'), null)).toBe(true);
  });

  it('gives weekly and monthly jobs wider catch-up windows than 6-hour jobs', () => {
    expect(catchUpHours('every_6h')).toBe(3);
    expect(catchUpHours('every_12h')).toBe(6);
    expect(catchUpHours('daily')).toBe(18);
    expect(catchUpHours('weekly')).toBe(48);
    expect(catchUpHours('monthly')).toBe(72);

    const weekly: Schedule = { job: 'weekly', frequency: 'weekly', hour: 7, weekday: 1, state: 'active', pausedUntil: null };
    // Monday 9 Nov 2026 06:00 UTC slot; 30 hours later (Tuesday afternoon) still catches up.
    expect(isDue(weekly, at('2026-11-10T12:00:00Z'), at('2026-11-02T06:05:00Z'))).toBe(true);
    // 50 hours later (Wednesday morning) is past the 48-hour catch-up window.
    expect(isDue(weekly, at('2026-11-11T08:00:00Z'), at('2026-11-02T06:05:00Z'))).toBe(false);

    const monthly: Schedule = { job: 'month_end', frequency: 'monthly', hour: 1, weekday: null, state: 'active', pausedUntil: null };
    // 1 Dec 00:00 UTC slot; 50 hours later still catches up.
    expect(isDue(monthly, at('2026-12-03T02:00:00Z'), at('2026-11-01T00:05:00Z'))).toBe(true);
    expect(isDue(monthly, at('2026-12-04T01:00:00Z'), at('2026-11-01T00:05:00Z'))).toBe(false);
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

describe('scheduleHealth and missedSlotAlert', () => {
  const olderSchedule = { ...daily, updatedAt: at('2026-11-01T00:00:00Z') };

  it('reports active when the latest slot succeeded, or within the 3-hour grace window, or freshly updated', () => {
    expect(scheduleHealth(olderSchedule, at('2026-11-06T12:00:00Z'), { startedAt: at('2026-11-06T06:05:00Z'), status: 'succeeded' }, at('2026-11-06T06:05:00Z'))).toMatchObject({
      status: 'active',
      lateHours: null,
    });
    // Still within 3h grace after 06:00 UTC slot.
    expect(scheduleHealth(olderSchedule, at('2026-11-06T08:30:00Z'), null, null)).toMatchObject({ status: 'active' });
    // Resumed or created after the 06:00 UTC slot: not yet overdue.
    expect(scheduleHealth({ ...daily, updatedAt: at('2026-11-06T08:00:00Z') }, at('2026-11-06T12:00:00Z'), null, null)).toMatchObject({ status: 'active' });
  });

  it('flags overdue, failed, partial, paused and stopped honestly', () => {
    // 5 hours past 06:00 UTC slot with no completion since yesterday.
    expect(scheduleHealth(olderSchedule, at('2026-11-06T11:10:00Z'), { startedAt: at('2026-11-05T06:05:00Z'), status: 'succeeded' }, at('2026-11-05T06:05:00Z'))).toMatchObject({
      status: 'overdue',
      lateHours: 5,
    });
    expect(scheduleHealth(olderSchedule, at('2026-11-06T07:00:00Z'), { startedAt: at('2026-11-06T06:05:00Z'), status: 'failed' }, null)).toMatchObject({ status: 'failed' });
    expect(scheduleHealth(olderSchedule, at('2026-11-06T07:00:00Z'), { startedAt: at('2026-11-06T06:05:00Z'), status: 'partial' }, at('2026-11-06T06:05:00Z'))).toMatchObject({ status: 'partial' });
    expect(scheduleHealth({ ...olderSchedule, state: 'stopped' }, at('2026-11-06T12:00:00Z'), null, null)).toMatchObject({ status: 'stopped' });
    expect(scheduleHealth({ ...olderSchedule, state: 'paused', pausedUntil: at('2026-11-07T00:00:00Z') }, at('2026-11-06T12:00:00Z'), null, null)).toMatchObject({ status: 'paused' });
  });

  it('raises missedSlotAlert only after the full catch-up window expires without a completion', () => {
    // 10h past 06:00 UTC: still inside 18h catch-up window, so no missed-slot alert yet.
    expect(missedSlotAlert(olderSchedule, at('2026-11-06T16:00:00Z'), at('2026-11-05T06:05:00Z'))).toBeNull();
    // 19h past 06:00 UTC: missed entire daily catch-up window.
    const alert = missedSlotAlert(olderSchedule, at('2026-11-07T01:00:00Z'), at('2026-11-05T06:05:00Z'));
    expect(alert?.slot.toISOString()).toBe('2026-11-06T06:00:00.000Z');
    expect(alert?.lateHours).toBe(19);
    // Once a run completed at or after the slot, no alert.
    expect(missedSlotAlert(olderSchedule, at('2026-11-07T01:00:00Z'), at('2026-11-06T10:00:00Z'))).toBeNull();
  });
});
