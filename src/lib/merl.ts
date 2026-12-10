// Indicator cadence and freshness helpers for the MERL view and admin health summary (decision 228).
// Freshness is computed against each indicator's declared reporting cadence (weekly, monthly,
// quarterly, annual) with a generous grace margin so indicators are not flagged mid-period.
import type { MessageKey } from '../i18n';

export type IndicatorFrequency = 'weekly' | 'monthly' | 'quarterly' | 'annual';

/** Maximum days since the latest approved period_end before an indicator is overdue for an update. */
export const CADENCE_DAYS: Record<IndicatorFrequency, number> = {
  weekly: 14,
  monthly: 45,
  quarterly: 110,
  annual: 400,
};

export type FreshnessStatus = 'current' | 'overdue' | 'missing';

export type IndicatorFreshness = {
  status: FreshnessStatus;
  daysSince: number | null;
  expectedDays: number | null;
};

export function isIndicatorFrequency(value: string | null | undefined): value is IndicatorFrequency {
  return value === 'weekly' || value === 'monthly' || value === 'quarterly' || value === 'annual';
}

const DAY_MS = 86_400_000;

function parseIsoDay(iso: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!match) return null;
  const ms = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return Number.isNaN(ms) ? null : ms;
}

/**
 * Evaluates whether an indicator's latest approved reporting period is current, overdue against
 * its expected reporting cadence, or missing altogether.
 */
export function indicatorFreshness(
  frequency: string | null | undefined,
  latestPeriodEnd: string | null | undefined,
  todayIso: string,
): IndicatorFreshness {
  const expectedDays = isIndicatorFrequency(frequency) ? CADENCE_DAYS[frequency] : null;
  if (!latestPeriodEnd) return { status: 'missing', daysSince: null, expectedDays };

  const periodMs = parseIsoDay(latestPeriodEnd);
  const todayMs = parseIsoDay(todayIso);
  if (periodMs === null || todayMs === null) return { status: 'current', daysSince: null, expectedDays };

  const daysSince = Math.max(0, Math.floor((todayMs - periodMs) / DAY_MS));
  if (expectedDays !== null && daysSince > expectedDays) {
    return { status: 'overdue', daysSince, expectedDays };
  }
  return { status: 'current', daysSince, expectedDays };
}

export function cadenceLabelKey(frequency: string | null | undefined): MessageKey | null {
  if (!isIndicatorFrequency(frequency)) return null;
  return `merl.freq_${frequency}` as MessageKey;
}
