// Unit tests for follow-up batch improvements (decisions 227, 228, 229):
// approval ageing/turnaround, Connections gap repair actions, MERL indicator cadence freshness,
// and Admin Programme Health North Star aggregation.
import { describe, expect, it } from 'vitest';
import { computeApprovalMetrics, percentile, REVIEW_SLA_DAYS } from '../../src/lib/approvals';
import { buildNorthStar, pctOf } from '../../src/lib/admin/health';
import { gapFixAction } from '../../src/lib/link-gaps';
import { CADENCE_DAYS, cadenceLabelKey, indicatorFreshness } from '../../src/lib/merl';

describe('approval ageing and turnaround metrics (decision 227)', () => {
  const now = new Date('2026-12-10T12:00:00Z');

  it('computes waiting count, overdue past SLA, backup cover and oldest days', () => {
    const queue = [
      { createdAt: '2026-12-10T06:00:00Z', isBackupCover: false }, // 0 days
      { createdAt: '2026-12-07T08:00:00Z', isBackupCover: true }, // 3 days (>= SLA)
      { createdAt: '2026-12-02T10:00:00Z', isBackupCover: true }, // 8 days (>= SLA)
    ];
    const metrics = computeApprovalMetrics(queue, [2, 6, 12, 24, 48], now);
    expect(REVIEW_SLA_DAYS).toBe(3);
    expect(metrics.waitingCount).toBe(3);
    expect(metrics.overdueCount).toBe(2);
    expect(metrics.backupCoverCount).toBe(2);
    expect(metrics.oldestDays).toBe(8);
    expect(metrics.decidedCount).toBe(5);
    expect(metrics.medianHours).toBe(12);
    expect(metrics.p90Hours).toBeCloseTo(38.4, 1);
  });

  it('omits p90 when fewer than five decisions exist and handles empty queues', () => {
    const empty = computeApprovalMetrics([], [], now);
    expect(empty).toEqual({
      waitingCount: 0,
      overdueCount: 0,
      backupCoverCount: 0,
      oldestDays: 0,
      decidedCount: 0,
      medianHours: null,
      p90Hours: null,
    });
    const few = computeApprovalMetrics([], [4, 10], now);
    expect(few.medianHours).toBe(7);
    expect(few.p90Hours).toBeNull();
    expect(percentile([], 0.5)).toBeNull();
    expect(percentile([9], 0.9)).toBe(9);
  });
});

describe('Connections gap repair links (decision 228)', () => {
  const full = { sends: true, records: true, validates: true };
  const contrib = { sends: true, records: false, validates: false };
  const viewer = { sends: false, records: false, validates: false };

  it('returns governed repair links for permitted roles and hides them from viewers', () => {
    expect(gapFixAction('no_evidence', { kind: 'milestone', id: 'MS-001' }, contrib)).toEqual({
      href: '/items/milestone/MS-001#evidence-uploads',
      labelKey: 'connections.fix_attach_evidence',
    });
    expect(gapFixAction('complete_no_evidence', { kind: 'deliverable', id: 'DL-RA1-001' }, full)).toEqual({
      href: '/items/deliverable/DL-RA1-001#evidence-uploads',
      labelKey: 'connections.fix_attach_evidence',
    });
    expect(gapFixAction('no_owner', { kind: 'workstream', id: 'WS-RA1-01' }, contrib)).toEqual({
      href: '/items/workstream/WS-RA1-01?focus=owner#update-card',
      labelKey: 'connections.fix_assign_owner',
    });
    expect(gapFixAction('reform_only', { kind: 'risk', id: 'RK-001' }, full)).toEqual({
      href: '/records/risk/RK-001',
      labelKey: 'connections.fix_link_record',
    });
    expect(gapFixAction('unlinked', { kind: 'decision', id: 'DC-001' }, full)).toEqual({
      href: '/records/decision/DC-001',
      labelKey: 'connections.fix_link_record',
    });
    expect(gapFixAction('unlinked', { kind: 'evidence', id: 'EV-001' }, full)).toEqual({
      href: '/evidence/EV-001/view',
      labelKey: 'connections.fix_open_evidence',
    });
    // Contributors cannot edit risks or validate evidence; viewers get no repair links.
    expect(gapFixAction('reform_only', { kind: 'risk', id: 'RK-001' }, contrib)).toBeNull();
    expect(gapFixAction('unlinked', { kind: 'evidence', id: 'EV-001' }, contrib)).toBeNull();
    expect(gapFixAction('no_evidence', { kind: 'milestone', id: 'MS-001' }, viewer)).toBeNull();
    expect(gapFixAction('no_owner', { kind: 'milestone', id: 'MS-001' }, viewer)).toBeNull();
  });
});

describe('MERL indicator cadence freshness (decision 228)', () => {
  it('marks missing, current and overdue indicators against each declared cadence', () => {
    expect(indicatorFreshness('quarterly', null, '2026-12-10')).toEqual({
      status: 'missing',
      daysSince: null,
      expectedDays: CADENCE_DAYS.quarterly,
    });
    expect(indicatorFreshness('monthly', '2026-11-15', '2026-12-10').status).toBe('current');
    expect(indicatorFreshness('monthly', '2026-10-01', '2026-12-10').status).toBe('overdue');
    expect(indicatorFreshness('quarterly', '2026-09-30', '2026-12-10').status).toBe('current');
    expect(indicatorFreshness('quarterly', '2026-06-30', '2026-12-10').status).toBe('overdue');
    expect(indicatorFreshness('annual', '2026-01-01', '2026-12-10').status).toBe('current');
    expect(indicatorFreshness('annual', '2025-09-01', '2026-12-10').status).toBe('overdue');
    expect(indicatorFreshness(null, '2026-01-01', '2026-12-10').status).toBe('current');
    expect(cadenceLabelKey('quarterly')).toBe('merl.freq_quarterly');
    expect(cadenceLabelKey('unknown')).toBeNull();
  });
});

describe('Admin Programme Health North Star aggregation (decision 229)', () => {
  it('computes overall and per-reform readiness percentages cleanly', () => {
    const summary = buildNorthStar([
      { reformId: 'RA1', nameEn: 'Ag Finance', nameFr: null, activeItems: 10, confirmedOwned: 8, staleItems: 1, unownedItems: 1, overdueItems: 2 },
      { reformId: 'RA2', nameEn: 'Ag Insurance', nameFr: null, activeItems: 10, confirmedOwned: 2, staleItems: 4, unownedItems: 6, overdueItems: 3 },
    ]);
    expect(summary.activeItems).toBe(20);
    expect(summary.confirmedOwned).toBe(10);
    expect(summary.staleItems).toBe(5);
    expect(summary.unownedItems).toBe(7);
    expect(summary.overdueItems).toBe(5);
    expect(summary.pct).toBe(50);
    expect(summary.byReform[0]!.northStarPct).toBe(80);
    expect(summary.byReform[1]!.northStarPct).toBe(20);
    expect(buildNorthStar([]).pct).toBeNull();
    expect(pctOf(3, 0)).toBeNull();
  });
});
