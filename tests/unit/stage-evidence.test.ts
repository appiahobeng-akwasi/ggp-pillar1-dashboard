import { describe, expect, it } from 'vitest';
import { readStageEvidenceForm, stageEvidenceRow, validateStageEvidenceSource } from '../../src/lib/stage-evidence';

describe('stage evidence helpers', () => {
  it('reads and trims form values with fallback date and default type', () => {
    const map = new Map<string, string>([
      ['evidence_title', '  Signed Reform Charter  '],
      ['evidence_type', 'signed_agreement'],
      ['evidence_date', ''],
      ['evidence_source', '  MINAGRI  '],
      ['evidence_url', '  https://example.org/charter.pdf  '],
    ]);
    expect(readStageEvidenceForm((k) => map.get(k) ?? null, '2026-12-08')).toEqual({
      title: 'Signed Reform Charter',
      evidenceType: 'signed_agreement',
      evidenceDate: '2026-12-08',
      sourceInstitution: 'MINAGRI',
      externalUrl: 'https://example.org/charter.pdf',
    });
  });

  it('requires either a file or a valid http/https URL', () => {
    expect(validateStageEvidenceSource(false, '')).toBe('source_needed');
    expect(validateStageEvidenceSource(false, 'javascript:alert(1)')).toBe('bad_url');
    expect(validateStageEvidenceSource(true, 'ftp://example.org/file')).toBe('bad_url');
    expect(validateStageEvidenceSource(true, '')).toBeNull();
    expect(validateStageEvidenceSource(false, 'https://example.org/charter.pdf')).toBeNull();
  });

  it('builds a file-backed evidence_item row linked to reform_stage and defaulting title from file name', () => {
    const row = stageEvidenceRow({
      stageRecordId: 'PT-002',
      stage: 'reform_agreed',
      form: {
        title: '',
        evidenceType: 'signed_agreement',
        evidenceDate: '2026-12-01',
        sourceInstitution: 'MINAGRI',
        externalUrl: '',
      },
      upload: {
        upload_id: '11111111-1111-4111-8111-111111111111',
        file_name: 'ra1-signed-charter.pdf',
        file_path: 'evidence/2026/abcd.pdf',
        file_sha256: 'a'.repeat(64),
        file_mime: 'application/pdf',
        file_bytes: 1024,
      },
    });
    expect(row).toEqual({
      entity: 'evidence_item',
      op: 'create',
      upload_id: '11111111-1111-4111-8111-111111111111',
      fields: {
        title: 'ra1-signed-charter',
        evidence_type: 'signed_agreement',
        evidence_date: '2026-12-01',
        source_institution: 'MINAGRI',
        access_level: 'restricted',
        file_path: 'evidence/2026/abcd.pdf',
        file_sha256: 'a'.repeat(64),
        file_mime: 'application/pdf',
        file_bytes: 1024,
        pathway_stage: 'reform_agreed',
      },
      links: [{ object_type: 'reform_stage', object_id: 'PT-002' }],
    });
  });

  it('builds a URL-only evidence_item row linked to reform_stage', () => {
    const row = stageEvidenceRow({
      stageRecordId: 'PT-002',
      stage: 'reform_agreed',
      form: {
        title: 'Ministerial circular on reform charter',
        evidenceType: 'circular',
        evidenceDate: '2026-12-01',
        sourceInstitution: 'BCC',
        externalUrl: 'https://example.org/circular.pdf',
      },
      upload: null,
    });
    expect(row).toEqual({
      entity: 'evidence_item',
      op: 'create',
      fields: {
        title: 'Ministerial circular on reform charter',
        evidence_type: 'circular',
        evidence_date: '2026-12-01',
        source_institution: 'BCC',
        external_url: 'https://example.org/circular.pdf',
        pathway_stage: 'reform_agreed',
        access_level: 'restricted',
      },
      links: [{ object_type: 'reform_stage', object_id: 'PT-002' }],
    });
  });
});
