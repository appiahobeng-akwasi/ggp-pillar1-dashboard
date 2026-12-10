// When each scheduled job runs (decision 119). Pure, so it is unit-tested: given a job's schedule,
// the time now and when the schedule last started it, is it due, and when does it run next?
// Times are set in Kinshasa time (UTC+1, no daylight saving) and computed in UTC.
//
// The scheduler calls the app once an hour (the "tick"). A job is due when its latest scheduled
// time has passed, it has not run on the schedule since, and that time is less than GRACE_HOURS
// ago, so a late or missed tick still catches up but a job paused through its time is skipped.
import type { JobName } from './run';

export type Frequency = 'every_6h' | 'every_12h' | 'daily' | 'weekdays' | 'weekly' | 'fortnightly' | 'monthly';
export type ScheduleState = 'active' | 'paused' | 'stopped';
export type Schedule = {
  job: JobName;
  frequency: Frequency;
  /** Hour of the day in Kinshasa, 0 to 23. */
  hour: number;
  /** ISO weekday, 1 Monday to 7 Sunday, for weekly and fortnightly. */
  weekday: number | null;
  state: ScheduleState;
  pausedUntil: Date | null;
};

/** The frequencies each job may have, the default first. The snapshot is monthly by nature. */
export const FREQUENCIES: Record<JobName, readonly Frequency[]> = {
  nightly: ['daily', 'every_12h', 'every_6h'],
  daily: ['daily', 'weekdays'],
  weekly: ['weekly', 'fortnightly'],
  month_end: ['monthly'],
};
/** How long a pause lasts before the job resumes on its own. */
export const PAUSE_HOURS = [24, 72, 168] as const;
/** After this many hours past an expected slot with no run, the Tasks page flags the job as overdue. */
export const GRACE_HOURS = 3;

/**
 * How long after an expected slot a late hourly tick still catches up automatically (decision 224).
 * Daily, weekly and monthly jobs are idempotent per run_for date, so wider catch-up windows keep a
 * delayed external cron (such as GitHub Actions) from silently skipping a whole day, week or month.
 */
export const CATCH_UP_HOURS: Record<Frequency, number> = {
  every_6h: 3,
  every_12h: 6,
  daily: 18,
  weekdays: 18,
  weekly: 48,
  fortnightly: 48,
  monthly: 72,
};

export const catchUpHours = (frequency: Frequency): number => CATCH_UP_HOURS[frequency];

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const KINSHASA = HOUR; // UTC+1
// Fortnightly runs fall in even weeks counted from Monday 5 January 2026.
const FORTNIGHT_ANCHOR = Date.UTC(2026, 0, 5);

export const isFrequencyFor = (job: JobName, f: unknown): f is Frequency => typeof f === 'string' && (FREQUENCIES[job] as readonly string[]).includes(f);

/** Paused with the pause over counts as active: a pause ends on its own. */
export function effectiveState(s: Schedule, now: Date): ScheduleState {
  return s.state === 'paused' && s.pausedUntil !== null && s.pausedUntil.getTime() <= now.getTime() ? 'active' : s.state;
}

/** The scheduled times on one Kinshasa day (`day` is that day's date at 00:00 UTC), as UTC instants. */
function slotsOn(s: Schedule, day: number): number[] {
  const date = new Date(day);
  const isoWeekday = ((date.getUTCDay() + 6) % 7) + 1;
  const runsToday =
    s.frequency === 'weekdays'
      ? isoWeekday <= 5
      : s.frequency === 'weekly'
        ? isoWeekday === s.weekday
        : s.frequency === 'fortnightly'
          ? isoWeekday === s.weekday && Math.floor((day - FORTNIGHT_ANCHOR) / (7 * DAY)) % 2 === 0
          : s.frequency === 'monthly'
            ? date.getUTCDate() === 1
            : true;
  if (!runsToday) return [];
  const step = s.frequency === 'every_6h' ? 6 : s.frequency === 'every_12h' ? 12 : 24;
  const hours = Array.from({ length: 24 / step }, (_, i) => (s.hour + i * step) % 24).sort((a, b) => a - b);
  return hours.map((h) => day + h * HOUR - KINSHASA);
}

/** The Kinshasa calendar day of an instant, as that date at 00:00 UTC. */
const kinshasaDay = (t: number) => {
  const local = new Date(t + KINSHASA);
  return Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate());
};

/** The latest scheduled time at or before `now` (looking back up to 32 days), or null. */
export function lastSlot(s: Schedule, now: Date): Date | null {
  const today = kinshasaDay(now.getTime());
  for (let d = 0; d <= 32; d++) {
    const past = slotsOn(s, today - d * DAY).filter((t) => t <= now.getTime());
    if (past.length > 0) return new Date(Math.max(...past));
  }
  return null;
}

/** The first scheduled time after `after` (looking ahead up to 32 days), or null. */
export function slotAfter(s: Schedule, after: Date): Date | null {
  const today = kinshasaDay(after.getTime());
  for (let d = 0; d <= 32; d++) {
    const ahead = slotsOn(s, today + d * DAY).filter((t) => t > after.getTime());
    if (ahead.length > 0) return new Date(Math.min(...ahead));
  }
  return null;
}

/** When the job will next run on its schedule: never while stopped; after the pause while paused. */
export function nextRun(s: Schedule, now: Date): Date | null {
  const state = effectiveState(s, now);
  if (state === 'stopped') return null;
  const from = state === 'paused' && s.pausedUntil ? new Date(Math.max(now.getTime(), s.pausedUntil.getTime())) : now;
  return slotAfter(s, from);
}

/** Should the hourly tick start this job now? `lastRunAt` is when the schedule last started it. */
export function isDue(s: Schedule, now: Date, lastRunAt: Date | null): boolean {
  if (effectiveState(s, now) !== 'active') return false;
  const slot = lastSlot(s, now);
  if (!slot) return false;
  if (now.getTime() - slot.getTime() >= catchUpHours(s.frequency) * HOUR) return false;
  // A pause that ended after this time means the time fell inside the pause: skip it.
  if (s.state === 'paused' && s.pausedUntil && s.pausedUntil.getTime() > slot.getTime()) return false;
  return lastRunAt === null || lastRunAt.getTime() < slot.getTime();
}

export type HealthStatus = 'active' | 'overdue' | 'failed' | 'partial' | 'paused' | 'stopped';
export type JobHealth = {
  status: HealthStatus;
  lastExpectedSlot: Date | null;
  lateHours: number | null;
};

/**
 * True cadence health for the Tasks page (decision 224): distinguishes a genuinely on-schedule job
 * from one whose latest expected slot was missed, failed or only partly delivered.
 */
export function scheduleHealth(
  s: Schedule & { updatedAt?: Date | null },
  now: Date,
  lastRun: { startedAt: Date; status: string } | null,
  lastOkAt: Date | null,
): JobHealth {
  const state = effectiveState(s, now);
  if (state === 'stopped') return { status: 'stopped', lastExpectedSlot: null, lateHours: null };
  if (state === 'paused') return { status: 'paused', lastExpectedSlot: null, lateHours: null };

  const slot = lastSlot(s, now);
  if (!slot) return { status: 'active', lastExpectedSlot: null, lateHours: null };

  // A schedule changed, created or resumed after the latest slot has not yet missed a slot.
  if (s.updatedAt && s.updatedAt.getTime() > slot.getTime()) {
    return { status: 'active', lastExpectedSlot: slot, lateHours: null };
  }
  // A pause that covered the slot intentionally skipped it.
  if (s.state === 'paused' && s.pausedUntil && s.pausedUntil.getTime() > slot.getTime()) {
    return { status: 'active', lastExpectedSlot: slot, lateHours: null };
  }

  // If the latest run started at or after this slot, report its actual outcome.
  if (lastRun && lastRun.startedAt.getTime() >= slot.getTime()) {
    if (lastRun.status === 'failed') return { status: 'failed', lastExpectedSlot: slot, lateHours: null };
    if (lastRun.status === 'partial') return { status: 'partial', lastExpectedSlot: slot, lateHours: null };
    if (lastRun.status === 'succeeded' || lastRun.status === 'running') {
      return { status: 'active', lastExpectedSlot: slot, lateHours: null };
    }
  }
  if (lastOkAt && lastOkAt.getTime() >= slot.getTime()) {
    return { status: 'active', lastExpectedSlot: slot, lateHours: null };
  }

  const elapsedMs = now.getTime() - slot.getTime();
  if (elapsedMs >= GRACE_HOURS * HOUR) {
    return { status: 'overdue', lastExpectedSlot: slot, lateHours: Math.floor(elapsedMs / HOUR) };
  }
  return { status: 'active', lastExpectedSlot: slot, lateHours: null };
}

/**
 * Returns the missed slot when an active job has passed its entire catch-up window with no
 * completed run since that slot, so the tick can raise a single deduplicated alert.
 */
export function missedSlotAlert(
  s: Schedule & { updatedAt?: Date | null },
  now: Date,
  lastOkAt: Date | null,
): { slot: Date; lateHours: number } | null {
  if (effectiveState(s, now) !== 'active') return null;
  const slot = lastSlot(s, now);
  if (!slot) return null;
  if (s.updatedAt && s.updatedAt.getTime() > slot.getTime()) return null;
  if (s.state === 'paused' && s.pausedUntil && s.pausedUntil.getTime() > slot.getTime()) return null;
  if (lastOkAt && lastOkAt.getTime() >= slot.getTime()) return null;
  const elapsedMs = now.getTime() - slot.getTime();
  if (elapsedMs < catchUpHours(s.frequency) * HOUR) return null;
  return { slot, lateHours: Math.floor(elapsedMs / HOUR) };
}
