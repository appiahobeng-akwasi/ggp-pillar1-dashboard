// Which stored file a person may open. Every lookup runs as that person, so the database decides
// (CLAUDE.md rule 1): a preview shows a file to exactly the people a download already reached,
// and to nobody else (decision 214). The routes that send a file and the pages that preview one
// both come through here, so the two can never disagree.
import type { AuthClaims } from '../auth';
import { asUser } from '../server-db';

export type StoredFile = { path: string; label: string };

// The three lookups, as text, so the database tests run exactly what the app runs, once per role
// (tests/db/evidence-preview.test.ts).
export const REVIEW_FILE_SQL = 'select label, file_path from review_files($1) where file_path = $2';
export const EVIDENCE_FILE_SQL = `select evidence_id, title, file_path, file_bytes, external_url, evidence_date::text as evidence_date, source_institution, validation_status, access_level
  from evidence_items where evidence_id = $1`;
export const UPLOADED_FILE_SQL = 'select file_path, file_name from evidence_uploads where upload_id = $1';

/**
 * One of a submission's files (evidence, proof of an instruction, the original upload), for
 * someone who may review that submission (`review_files`, decision 35). The path must be one the
 * database lists for this submission: a path made up by the caller is never opened.
 */
export async function reviewFile(claims: AuthClaims, submissionId: string, path: string): Promise<StoredFile | null> {
  return asUser(claims, async (db) => {
    const { rows } = await db.query<{ label: string; file_path: string }>(REVIEW_FILE_SQL, [submissionId, path]);
    return rows[0] ? { path: rows[0].file_path, label: rows[0].label } : null;
  });
}

export type EvidenceRecord = {
  evidenceId: string;
  title: string;
  /** Null when the entry has a web link or a reference only. */
  file: StoredFile | null;
  fileBytes: number | null;
  externalUrl: string | null;
  evidenceDate: string | null;
  sourceInstitution: string | null;
  validationStatus: 'pending' | 'validated' | 'rejected';
  accessLevel: string;
};

/** An evidence item and its file, if row-level security lets this person read the item. */
export async function evidenceFile(claims: AuthClaims, evidenceId: string): Promise<EvidenceRecord | null> {
  return asUser(claims, async (db) => {
    const { rows } = await db.query<{
      evidence_id: string;
      title: string;
      file_path: string | null;
      file_bytes: string | null;
      external_url: string | null;
      evidence_date: string | null;
      source_institution: string | null;
      validation_status: 'pending' | 'validated' | 'rejected';
      access_level: string;
    }>(
      EVIDENCE_FILE_SQL,
      [evidenceId],
    );
    const found = rows[0];
    if (!found) return null;
    return {
      evidenceId: found.evidence_id,
      title: found.title,
      file: found.file_path ? { path: found.file_path, label: found.title } : null,
      fileBytes: found.file_bytes === null ? null : Number(found.file_bytes),
      externalUrl: found.external_url,
      evidenceDate: found.evidence_date,
      sourceInstitution: found.source_institution,
      validationStatus: found.validation_status,
      accessLevel: found.access_level,
    };
  });
}

/** A file a person uploaded that is not approved yet: their own only (administrators, all). */
export async function uploadedFile(claims: AuthClaims, uploadId: string): Promise<StoredFile | null> {
  return asUser(claims, async (db) => {
    const { rows } = await db.query<{ file_path: string; file_name: string }>(UPLOADED_FILE_SQL, [uploadId]);
    return rows[0] ? { path: rows[0].file_path, label: rows[0].file_name } : null;
  });
}
