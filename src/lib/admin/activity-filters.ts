// Query-string filter parsing, Kinshasa (UTC+1) date conversion and keyset cursors for
// /admin/activity and /admin/activity.csv (decision 217).
import { isUuid } from '../http';
import {
  FILE_EVENTS,
  isAuditAction,
  isAuditedTable,
  SIGN_IN_EVENTS,
  type AccessEventType,
  type AuditAction,
  type AuditedTable,
} from './activity-tables';

export const ACTIVITY_TABS = ['changes', 'sign_ins', 'files'] as const;
export type ActivityTab = (typeof ACTIVITY_TABS)[number];

export type ActivityCursor = {
  at: string;
  id: number;
};

export type ActivityFilters = {
  tab: ActivityTab;
  person: string | null;
  table: AuditedTable | null;
  record: string | null;
  action: AuditAction | null;
  event: AccessEventType | null;
  reform: string | null;
  /** Calendar date in Kinshasa (YYYY-MM-DD), inclusive start. */
  from: string | null;
  /** Calendar date in Kinshasa (YYYY-MM-DD), inclusive end. */
  to: string | null;
  /** Start of `from` in Kinshasa (00:00:00+01:00) expressed as UTC ISO text. */
  fromUtc: string | null;
  /** Exclusive end of `to` in Kinshasa (next day 00:00:00+01:00) expressed as UTC ISO text. */
  toUtcExclusive: string | null;
  cursor: ActivityCursor | null;
};

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MAX_RECORD_FILTER = 100;

/** Validates a real calendar date in YYYY-MM-DD format (rejects e.g. 2026-02-30). */
export function parseIsoDate(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  const match = ISO_DATE.exec(trimmed);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return trimmed;
}

/**
 * Converts a Kinshasa (UTC+1, no daylight saving) start date to the UTC timestamp of 00:00:00+01:00
 * on that day. For example, 2026-12-10 becomes 2026-12-09T23:00:00.000Z.
 */
export function kinshasaDateStartUtc(dateStr: string): string | null {
  const valid = parseIsoDate(dateStr);
  if (!valid) return null;
  const [y, m, d] = valid.split('-').map(Number) as [number, number, number];
  // 00:00:00 UTC+1 is 1 hour earlier in UTC.
  const utcMs = Date.UTC(y, m - 1, d, 0, 0, 0) - 60 * 60 * 1000;
  return new Date(utcMs).toISOString();
}

/**
 * Converts a Kinshasa (UTC+1) inclusive end date to the exclusive UTC upper bound (00:00:00+01:00
 * on the following day). For example, 2026-12-10 becomes 2026-12-10T23:00:00.000Z.
 */
export function kinshasaDateEndExclusiveUtc(dateStr: string): string | null {
  const valid = parseIsoDate(dateStr);
  if (!valid) return null;
  const [y, m, d] = valid.split('-').map(Number) as [number, number, number];
  // Next day 00:00:00 UTC+1 is same day 23:00:00 UTC.
  const utcMs = Date.UTC(y, m - 1, d + 1, 0, 0, 0) - 60 * 60 * 1000;
  return new Date(utcMs).toISOString();
}

export function encodeCursor(at: string, id: number): string {
  return `${at}|${id}`;
}

export function decodeCursor(raw: string | null | undefined): ActivityCursor | null {
  if (!raw) return null;
  const parts = raw.trim().split('|');
  if (parts.length !== 2) return null;
  const [at, idRaw] = parts as [string, string];
  if (!/^\d+$/.test(idRaw)) return null;
  const id = Number(idRaw);
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  if (!at || Number.isNaN(Date.parse(at))) return null;
  return { at, id };
}

export function isActivityTab(value: string | null | undefined): value is ActivityTab {
  return typeof value === 'string' && (ACTIVITY_TABS as readonly string[]).includes(value);
}

/** Parses and validates all GET parameters for /admin/activity and /admin/activity.csv. */
export function parseActivityFilters(
  params: URLSearchParams,
  validReforms: readonly string[],
): ActivityFilters {
  const rawTab = params.get('tab');
  const tab: ActivityTab = isActivityTab(rawTab) ? rawTab : 'changes';

  const rawPerson = (params.get('person') ?? '').trim();
  const person = isUuid(rawPerson) ? rawPerson : null;

  const rawTable = (params.get('table') ?? '').trim();
  const table = tab === 'changes' && isAuditedTable(rawTable) ? rawTable : null;

  const rawRecord = (params.get('record') ?? '').trim().slice(0, MAX_RECORD_FILTER);
  const record = tab !== 'sign_ins' && rawRecord.length > 0 ? rawRecord : null;

  const rawAction = (params.get('action') ?? '').trim();
  const action = tab === 'changes' && isAuditAction(rawAction) ? rawAction : null;

  const rawEvent = (params.get('event') ?? '').trim();
  const allowedEvents: readonly string[] =
    tab === 'sign_ins' ? SIGN_IN_EVENTS : tab === 'files' ? FILE_EVENTS : [];
  const event = allowedEvents.includes(rawEvent) ? (rawEvent as AccessEventType) : null;

  const rawReform = (params.get('reform') ?? '').trim();
  const reform = tab !== 'sign_ins' && validReforms.includes(rawReform) ? rawReform : null;

  const from = parseIsoDate(params.get('from'));
  const to = parseIsoDate(params.get('to'));
  const fromUtc = from ? kinshasaDateStartUtc(from) : null;
  const toUtcExclusive = to ? kinshasaDateEndExclusiveUtc(to) : null;

  const cursor = decodeCursor(params.get('cursor'));

  return {
    tab,
    person,
    table,
    record,
    action,
    event,
    reform,
    from,
    to,
    fromUtc,
    toUtcExclusive,
    cursor,
  };
}

export function hasActiveFilters(filters: ActivityFilters): boolean {
  return Boolean(
    filters.person ||
      filters.table ||
      filters.record ||
      filters.action ||
      filters.event ||
      filters.reform ||
      filters.from ||
      filters.to,
  );
}

/** Builds a clean shareable link preserving relevant filters for tabs, paging or CSV export. */
export function activityHref(
  basePath: string,
  filters: ActivityFilters,
  overrides: {
    tab?: ActivityTab;
    cursor?: string | null;
    clearFilters?: boolean;
  } = {},
): string {
  const targetTab = overrides.tab ?? filters.tab;
  const p = new URLSearchParams();
  if (targetTab !== 'changes') p.set('tab', targetTab);

  if (!overrides.clearFilters) {
    if (filters.person) p.set('person', filters.person);
    if (filters.from) p.set('from', filters.from);
    if (filters.to) p.set('to', filters.to);

    if (targetTab === 'changes') {
      if (filters.table && filters.tab === 'changes') p.set('table', filters.table);
      if (filters.action && filters.tab === 'changes') p.set('action', filters.action);
      if (filters.record) p.set('record', filters.record);
      if (filters.reform) p.set('reform', filters.reform);
    } else if (targetTab === 'sign_ins') {
      if (filters.event && filters.tab === 'sign_ins') p.set('event', filters.event);
    } else if (targetTab === 'files') {
      if (filters.event && filters.tab === 'files') p.set('event', filters.event);
      if (filters.record) p.set('record', filters.record);
      if (filters.reform) p.set('reform', filters.reform);
    }

    if (overrides.cursor) {
      p.set('cursor', overrides.cursor);
    }
  }

  const qs = p.toString();
  return qs ? `${basePath}?${qs}` : basePath;
}
