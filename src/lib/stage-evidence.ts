// Pure builder for on-screen pathway stage evidence: turns form values and an optional checked
// upload into an `evidence_item` submission row linked to the stage record, which then goes
// through the standard DQ gate, approval workflow, and MERL evidence validation queue.
import { safeExternalUrl } from './evidence/url';
import type { GateRow } from './gate/types';
import { evidenceRow } from './item-rows';

export type StageEvidenceUpload = {
  upload_id: string;
  file_name: string;
  file_path: string;
  file_sha256: string;
  file_mime: string;
  file_bytes: number;
};

export type StageEvidenceForm = {
  title: string;
  evidenceType: string;
  evidenceDate: string;
  sourceInstitution: string;
  externalUrl: string;
};

export function readStageEvidenceForm(read: (name: string) => unknown, fallbackDate: string): StageEvidenceForm {
  const str = (name: string, max = 500) => {
    const raw = read(name);
    return typeof raw === 'string' ? raw.trim().slice(0, max) : '';
  };
  return {
    title: str('evidence_title', 300),
    evidenceType: str('evidence_type', 60) || 'other',
    evidenceDate: str('evidence_date', 20) || fallbackDate,
    sourceInstitution: str('evidence_source', 200),
    externalUrl: str('evidence_url', 2000),
  };
}

export type StageEvidenceProblem = 'source_needed' | 'bad_url';

/** Checks that either a file or a safe http/https web link was provided. */
export function validateStageEvidenceSource(hasFile: boolean, externalUrl: string): StageEvidenceProblem | null {
  const trimmed = externalUrl.trim();
  if (trimmed !== '' && safeExternalUrl(trimmed) === null) return 'bad_url';
  if (!hasFile && trimmed === '') return 'source_needed';
  return null;
}

/** Builds an `evidence_item` creation row linked to the given `reform_stage`. */
export function stageEvidenceRow(input: {
  stageRecordId: string;
  stage: string;
  form: StageEvidenceForm;
  upload: StageEvidenceUpload | null;
}): GateRow {
  const safeUrl = safeExternalUrl(input.form.externalUrl);
  const evidenceType = input.form.evidenceType || 'other';
  const evidenceDate = input.form.evidenceDate || null;
  const sourceInstitution = input.form.sourceInstitution || null;
  const target = { entity: 'reform_stage', id: input.stageRecordId };

  if (input.upload) {
    const title = input.form.title || input.upload.file_name.replace(/\.[^.]+$/, '');
    const row = evidenceRow(input.upload, { title, evidenceType, evidenceDate, sourceInstitution }, target);
    return {
      ...row,
      fields: {
        ...row.fields,
        pathway_stage: input.stage,
        ...(safeUrl ? { external_url: safeUrl } : {}),
      },
    };
  }

  return {
    entity: 'evidence_item',
    op: 'create',
    fields: {
      title: input.form.title,
      evidence_type: evidenceType,
      evidence_date: evidenceDate,
      source_institution: sourceInstitution,
      external_url: safeUrl,
      pathway_stage: input.stage,
      access_level: 'restricted',
    },
    links: [{ object_type: target.entity, object_id: target.id }],
  };
}
