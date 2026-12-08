import { describe, expect, it } from 'vitest';
import { safeExternalUrl } from '../../src/lib/evidence/url';
import { linkedObjectHref, mayValidateEvidence, readEvidenceFilter } from '../../src/lib/evidence/validate';
import { isWithdrawable, submissionFixHref, submissionFormHref } from '../../src/lib/submissions';

describe('safeExternalUrl', () => {
  it('accepts http and https URLs and trims whitespace', () => {
    expect(safeExternalUrl('  https://example.org/docs/note.pdf  ')).toBe('https://example.org/docs/note.pdf');
    expect(safeExternalUrl('http://minagri.gouv.cd/arrete')).toBe('http://minagri.gouv.cd/arrete');
  });

  it('rejects javascript, data, relative, empty, or malformed URLs', () => {
    expect(safeExternalUrl(null)).toBeNull();
    expect(safeExternalUrl('')).toBeNull();
    expect(safeExternalUrl('   ')).toBeNull();
    expect(safeExternalUrl('javascript:alert(1)')).toBeNull();
    expect(safeExternalUrl('data:text/html,<b>x</b>')).toBeNull();
    expect(safeExternalUrl('/relative/path')).toBeNull();
    expect(safeExternalUrl('not a url')).toBeNull();
  });
});

describe('evidence validation helpers', () => {
  it('allows only MERL officers and administrators to validate evidence', () => {
    expect(mayValidateEvidence('super_admin')).toBe(true);
    expect(mayValidateEvidence('programme_admin')).toBe(true);
    expect(mayValidateEvidence('merl_officer')).toBe(true);
    expect(mayValidateEvidence('reform_lead')).toBe(false);
    expect(mayValidateEvidence('contributor')).toBe(false);
    expect(mayValidateEvidence('viewer_internal')).toBe(false);
    expect(mayValidateEvidence('viewer_counterpart')).toBe(false);
  });

  it('defaults unknown status filters to pending', () => {
    expect(readEvidenceFilter(null)).toBe('pending');
    expect(readEvidenceFilter('validated')).toBe('validated');
    expect(readEvidenceFilter('rejected')).toBe('rejected');
    expect(readEvidenceFilter('all')).toBe('all');
    expect(readEvidenceFilter('bogus')).toBe('pending');
  });

  it('maps linked evidence objects to their dashboard pages', () => {
    expect(linkedObjectHref('milestone', 'MS-001')).toBe('/items/milestone/MS-001');
    expect(linkedObjectHref('deliverable', 'DL-RA1-001')).toBe('/items/deliverable/DL-RA1-001');
    expect(linkedObjectHref('reform', 'RA1')).toBe('/pathway?reform=RA1');
    expect(linkedObjectHref('reform_stage', 'PT-001')).toBe('/pathway?stage=PT-001');
    expect(linkedObjectHref('risk', 'RK-001')).toBe('/risks?risk=RK-001');
    expect(linkedObjectHref('decision', 'DC-001')).toBe('/governance?decision=DC-001');
    expect(linkedObjectHref('indicator_value', '123')).toBeNull();
  });
});

describe('submission fix links and withdrawal', () => {
  const SUB = '11111111-1111-1111-1111-111111111111';

  it('routes every returned or rejected submission to an actionable page instead of /my-items', () => {
    expect(submissionFixHref({ route: 'bulk_upload', submissionId: SUB, entity: null, itemId: null })).toBe(`/uploads/${SUB}`);
    expect(submissionFixHref({ route: 'web_form', submissionId: SUB, entity: 'milestone', itemId: 'MS-001' })).toBe('/items/milestone/MS-001');
    // New delivery item (no ID yet) -> submission detail page, not /my-items loop
    expect(submissionFixHref({ route: 'web_form', submissionId: SUB, entity: 'deliverable', itemId: null })).toBe(`/submissions/${SUB}`);
    // Risk, decision, and reform detail edits -> submission detail page
    expect(submissionFixHref({ route: 'web_form', submissionId: SUB, entity: 'risk', itemId: 'RK-001' })).toBe(`/submissions/${SUB}`);
    expect(submissionFixHref({ route: 'web_form', submissionId: SUB, entity: 'decision', itemId: null })).toBe(`/submissions/${SUB}`);
    expect(submissionFixHref({ route: 'web_form', submissionId: SUB, entity: 'reform', itemId: 'RA1' })).toBe(`/submissions/${SUB}`);
  });

  it('builds the matching form link from a submission row', () => {
    expect(submissionFormHref({ entity: 'deliverable', op: 'create', fields: {} })).toBe('/items/deliverable/new');
    expect(submissionFormHref({ entity: 'milestone', op: 'update', id: 'MS-001', fields: {} })).toBe('/items/milestone/MS-001');
    expect(submissionFormHref({ entity: 'risk', op: 'create', fields: {} })).toBe('/records/risk/new');
    expect(submissionFormHref({ entity: 'risk', op: 'create', id: 'RK-105', fields: {} })).toBe('/records/risk/new');
    expect(submissionFormHref({ entity: 'risk', op: 'update', id: 'RK-001', fields: {} })).toBe('/records/risk/RK-001');
    expect(submissionFormHref({ entity: 'decision', op: 'create', fields: {} })).toBe('/records/decision/new');
    expect(submissionFormHref({ entity: 'decision', op: 'create', id: 'DC-105', fields: {} })).toBe('/records/decision/new');
    expect(submissionFormHref({ entity: 'decision', op: 'update', id: 'DC-001', fields: {} })).toBe('/records/decision/DC-001');
    expect(submissionFormHref({ entity: 'action', op: 'create', fields: {} })).toBe('/records/action/new');
    expect(submissionFormHref({ entity: 'action', op: 'update', id: 'AN-0001', fields: {} })).toBe('/records/action/AN-0001');
    expect(submissionFormHref({ entity: 'reform', op: 'update', id: 'RA1', fields: {} })).toBe('/records/reform/RA1');
    expect(submissionFormHref({ entity: 'reform_stage', op: 'update', id: 'PT-002', fields: {} })).toBe('/pathway?stage=PT-002');
    expect(
      submissionFormHref({
        entity: 'evidence_item',
        op: 'create',
        fields: {},
        links: [{ object_type: 'reform_stage', object_id: 'PT-002' }],
      }),
    ).toBe('/pathway?stage=PT-002');
  });

  it('allows withdrawal only for unapproved submission statuses', () => {
    expect(isWithdrawable('draft')).toBe(true);
    expect(isWithdrawable('rejected_by_gate')).toBe(true);
    expect(isWithdrawable('proposed')).toBe(true);
    expect(isWithdrawable('returned')).toBe(true);
    expect(isWithdrawable('approved')).toBe(false);
    expect(isWithdrawable('applied')).toBe(false);
    expect(isWithdrawable('withdrawn')).toBe(false);
  });
});
