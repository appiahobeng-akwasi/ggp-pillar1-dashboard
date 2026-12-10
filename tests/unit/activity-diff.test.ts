// Unit tests for the before-and-after audit diff helper (decision 217).
import { describe, expect, it } from 'vitest';
import { DIFF_TRUNCATE_AT, diffAuditRow, formatDiffValue, truncateDiffValue } from '../../src/lib/admin/activity-diff';

describe('diffAuditRow()', () => {
  it('lists only fields that changed on update and skips internal columns', () => {
    const before = {
      milestone_id: 'MS-012',
      status: 'on_track',
      progress_pct: 40,
      comments: 'Waiting for signature',
      updated_at: '2026-12-01T10:00:00Z',
      created_at: '2026-11-01T08:00:00Z',
      auth_user_id: 'old-auth',
      file_sha256: 'aaa',
      last_sign_in_at: '2026-12-01T09:00:00Z',
    };
    const after = {
      milestone_id: 'MS-012',
      status: 'delayed',
      progress_pct: 55,
      comments: 'Waiting for signature',
      updated_at: '2026-12-10T10:00:00Z',
      created_at: '2026-11-01T08:00:00Z',
      auth_user_id: 'new-auth',
      file_sha256: 'bbb',
      last_sign_in_at: '2026-12-10T09:00:00Z',
    };

    expect(diffAuditRow(before, after, 'update')).toEqual([
      { field: 'progress_pct', before: '40', after: '55' },
      { field: 'status', before: 'on_track', after: 'delayed' },
    ]);
  });

  it('treats null, undefined and empty string as equal when blank', () => {
    expect(diffAuditRow({ blocker: null, notes: '' }, { blocker: '', notes: null }, 'update')).toEqual([]);
  });

  it('compares nested objects and arrays structurally', () => {
    const same = diffAuditRow(
      { meta: { b: 2, a: 1 }, tags: ['RA1', 'RA2'] },
      { meta: { a: 1, b: 2 }, tags: ['RA1', 'RA2'] },
      'update',
    );
    expect(same).toEqual([]);

    const changed = diffAuditRow(
      { reform_ids: ['RA1'] },
      { reform_ids: ['RA1', 'RA2'] },
      'update',
    );
    expect(changed).toEqual([{ field: 'reform_ids', before: 'RA1', after: 'RA1, RA2' }]);
  });

  it('lists populated fields on insert and removed fields on delete', () => {
    expect(
      diffAuditRow(
        null,
        { evidence_id: 'EV-104', title: 'Signed decree', updated_at: '2026-12-10T00:00:00Z', notes: null },
        'insert',
      ),
    ).toEqual([
      { field: 'evidence_id', before: null, after: 'EV-104' },
      { field: 'title', before: null, after: 'Signed decree' },
    ]);

    expect(
      diffAuditRow(
        { risk_id: 'RK-009', status: 'closed', created_at: '2026-10-01T00:00:00Z', blocker: '' },
        null,
        'delete',
      ),
    ).toEqual([
      { field: 'risk_id', before: 'RK-009', after: null },
      { field: 'status', before: 'closed', after: null },
    ]);
  });
});

describe('formatDiffValue() and truncateDiffValue()', () => {
  it('formats scalars, arrays and objects cleanly', () => {
    expect(formatDiffValue(null)).toBeNull();
    expect(formatDiffValue('')).toBeNull();
    expect(formatDiffValue([])).toBeNull();
    expect(formatDiffValue(true)).toBe('true');
    expect(formatDiffValue(42)).toBe('42');
    expect(formatDiffValue(['RA1', 'RA2'])).toBe('RA1, RA2');
    expect(formatDiffValue({ a: 1 })).toBe('{"a":1}');
  });

  it('cuts values longer than 120 characters and leaves shorter ones intact', () => {
    const exact = 'a'.repeat(DIFF_TRUNCATE_AT);
    expect(truncateDiffValue(exact)).toEqual({ short: exact, full: exact, truncated: false });

    const long = `${'word '.repeat(30)}end`;
    const cut = truncateDiffValue(long);
    expect(cut.truncated).toBe(true);
    expect(cut.full).toBe(long);
    expect(cut.short.length).toBeLessThanOrEqual(DIFF_TRUNCATE_AT + 3);
    expect(cut.short.endsWith('...')).toBe(true);
  });
});
