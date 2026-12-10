// Unit tests for Activity filter parsing, Kinshasa (UTC+1) date conversion and keyset cursors.
import { describe, expect, it } from 'vitest';
import {
  activityHref,
  decodeCursor,
  encodeCursor,
  hasActiveFilters,
  kinshasaDateEndExclusiveUtc,
  kinshasaDateStartUtc,
  parseActivityFilters,
  parseIsoDate,
} from '../../src/lib/admin/activity-filters';

const REFORMS = ['RA1', 'RA2', 'RA3', 'RA4', 'RA5', 'RA6'];
const VALID_UUID = '11111111-2222-4333-8444-555555555555';

describe('Kinshasa date conversion (UTC+1)', () => {
  it('converts Kinshasa start date (00:00 UTC+1) to 23:00 UTC the previous day', () => {
    expect(kinshasaDateStartUtc('2026-12-10')).toBe('2026-12-09T23:00:00.000Z');
    // Handles month and year boundaries cleanly.
    expect(kinshasaDateStartUtc('2026-01-01')).toBe('2025-12-31T23:00:00.000Z');
    expect(kinshasaDateStartUtc('2026-03-01')).toBe('2026-02-28T23:00:00.000Z');
  });

  it('converts Kinshasa inclusive end date to exclusive 23:00 UTC on that day (00:00 next day UTC+1)', () => {
    expect(kinshasaDateEndExclusiveUtc('2026-12-10')).toBe('2026-12-10T23:00:00.000Z');
    expect(kinshasaDateEndExclusiveUtc('2026-12-31')).toBe('2026-12-31T23:00:00.000Z');
    // A single day spans exactly 24 hours.
    const start = Date.parse(kinshasaDateStartUtc('2026-12-10')!);
    const end = Date.parse(kinshasaDateEndExclusiveUtc('2026-12-10')!);
    expect(end - start).toBe(24 * 60 * 60 * 1000);
  });

  it('rejects malformed or impossible calendar dates', () => {
    expect(parseIsoDate('2026-02-30')).toBeNull();
    expect(parseIsoDate('2026-13-01')).toBeNull();
    expect(parseIsoDate('10-12-2026')).toBeNull();
    expect(parseIsoDate('not-a-date')).toBeNull();
    expect(kinshasaDateStartUtc('2026-02-29')).toBeNull();
    expect(kinshasaDateStartUtc('2024-02-29')).toBe('2024-02-28T23:00:00.000Z');
  });
});

describe('keyset cursor encoding and decoding', () => {
  it('round-trips valid microsecond ISO timestamps and positive integer IDs', () => {
    const encoded = encodeCursor('2026-12-10T11:22:33.123456Z', 9876);
    expect(decodeCursor(encoded)).toEqual({ at: '2026-12-10T11:22:33.123456Z', id: 9876 });
  });

  it('rejects tampered or invalid cursors', () => {
    expect(decodeCursor(null)).toBeNull();
    expect(decodeCursor('')).toBeNull();
    expect(decodeCursor('not-a-timestamp|5')).toBeNull();
    expect(decodeCursor('2026-12-10T00:00:00Z|0')).toBeNull();
    expect(decodeCursor('2026-12-10T00:00:00Z|-1')).toBeNull();
    expect(decodeCursor('2026-12-10T00:00:00Z|abc')).toBeNull();
    expect(decodeCursor('2026-12-10T00:00:00Z|1|extra')).toBeNull();
  });
});

describe('parseActivityFilters() and activityHref()', () => {
  it('defaults to the changes tab with empty filters and ignores invalid values', () => {
    const parsed = parseActivityFilters(
      new URLSearchParams({
        tab: 'bogus',
        person: 'not-a-uuid',
        table: 'nonexistent',
        action: 'truncate',
        reform: 'RA99',
        from: '2026-99-99',
        cursor: 'bad',
      }),
      REFORMS,
    );
    expect(parsed).toEqual({
      tab: 'changes',
      person: null,
      table: null,
      record: null,
      action: null,
      event: null,
      reform: null,
      from: null,
      to: null,
      fromUtc: null,
      toUtcExclusive: null,
      cursor: null,
    });
    expect(hasActiveFilters(parsed)).toBe(false);
  });

  it('parses valid Changes tab filters and keeps them in shareable links', () => {
    const parsed = parseActivityFilters(
      new URLSearchParams({
        person: VALID_UUID,
        table: 'milestones',
        record: '  MS-012  ',
        action: 'update',
        reform: 'RA1',
        from: '2026-12-01',
        to: '2026-12-10',
      }),
      REFORMS,
    );
    expect(parsed.tab).toBe('changes');
    expect(parsed.person).toBe(VALID_UUID);
    expect(parsed.table).toBe('milestones');
    expect(parsed.record).toBe('MS-012');
    expect(parsed.action).toBe('update');
    expect(parsed.reform).toBe('RA1');
    expect(parsed.fromUtc).toBe('2026-11-30T23:00:00.000Z');
    expect(parsed.toUtcExclusive).toBe('2026-12-10T23:00:00.000Z');
    expect(hasActiveFilters(parsed)).toBe(true);

    // Switching tabs keeps shared filters (person, dates) and drops table/action.
    const toSignIns = activityHref('/admin/activity', parsed, { tab: 'sign_ins' });
    expect(toSignIns).toContain('tab=sign_ins');
    expect(toSignIns).toContain(`person=${VALID_UUID}`);
    expect(toSignIns).toContain('from=2026-12-01');
    expect(toSignIns).not.toContain('table=');
    expect(toSignIns).not.toContain('action=');
    expect(toSignIns).not.toContain('reform=');

    // Clearing filters resets to the tab alone.
    expect(activityHref('/admin/activity', parsed, { clearFilters: true })).toBe('/admin/activity');
  });

  it('restricts event filter choices to the active access tab', () => {
    const signInsWithFileEvent = parseActivityFilters(
      new URLSearchParams({ tab: 'sign_ins', event: 'file_open' }),
      REFORMS,
    );
    expect(signInsWithFileEvent.event).toBeNull();

    const signInsValid = parseActivityFilters(
      new URLSearchParams({ tab: 'sign_ins', event: 'sign_in_refused' }),
      REFORMS,
    );
    expect(signInsValid.event).toBe('sign_in_refused');

    const filesValid = parseActivityFilters(
      new URLSearchParams({ tab: 'files', event: 'export', reform: 'RA2', record: 'EV-104' }),
      REFORMS,
    );
    expect(filesValid.event).toBe('export');
    expect(filesValid.reform).toBe('RA2');
    expect(filesValid.record).toBe('EV-104');
  });
});
