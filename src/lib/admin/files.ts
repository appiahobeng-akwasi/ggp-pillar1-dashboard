// Server loader for /admin/files, /admin/files.csv, /admin/files/batch/[batchId] and
// /admin/files/publication/[publicationId] (decisions 218 and 222). Every query runs as the
// signed-in user through security definer functions: aal2 admins see all four kinds, MERL officers
// see approved evidence items only (enforced in Postgres), and batch/publication downloads stay
// strictly admin-only.
import type { Lang } from '../../i18n';
import type { AuthClaims } from '../auth';
import type { StoredFile } from '../evidence/access';
import { asUser } from '../server-db';
import type { ReformOption } from './activity';
import {
  encodeFilesCursor,
  parseFilesFilters,
  type FileKind,
  type FileType,
  type FilesFilters,
} from './files-filters';
import { ADMIN_ROLES } from './users';

export const FILES_PAGE_SIZE = 50;
export const FILES_CSV_MAX = 10_000;

/** Roles permitted to open /admin/files and /admin/files.csv (MERL officers are DB-scoped to evidence only). */
export const FILES_ROLES: readonly string[] = [...ADMIN_ROLES, 'merl_officer'];

export function canReadFiles(role: string): boolean {
  return FILES_ROLES.includes(role);
}

export type UploaderOption = {
  userId: string;
  name: string;
};

export type LinkedRecord = {
  objectType: string;
  objectId: string;
};

export type AdminFileRow = {
  kind: FileKind;
  itemId: string;
  sortKey: string;
  title: string;
  fileName: string | null;
  fileMime: string | null;
  fileType: FileType;
  fileBytes: number | null;
  fileSha256: string | null;
  hasFile: boolean;
  isWebLink: boolean;
  uploadedBy: string | null;
  uploaderName: string | null;
  uploadedAt: string;
  accessLevel: string | null;
  validationStatus: string | null;
  linkedRecords: LinkedRecord[];
  reformIds: string[];
};

export type FilesKindSummary = {
  kind: FileKind;
  count: number;
  bytes: number;
};

export type FilesPageData = {
  filters: FilesFilters;
  people: UploaderOption[];
  reforms: ReformOption[];
  rows: AdminFileRow[];
  byKind: FilesKindSummary[];
  totalCount: number;
  totalBytes: number;
  hasMore: boolean;
  nextCursor: string | null;
};

type FileDbRow = {
  kind: FileKind;
  item_id: string;
  sort_key: string;
  title: string;
  file_name: string | null;
  file_mime: string | null;
  file_type: FileType;
  file_bytes: string | number | null;
  file_sha256: string | null;
  has_file: boolean;
  is_web_link: boolean;
  uploaded_by: string | null;
  uploader_name: string | null;
  uploaded_at: string;
  access_level: string | null;
  validation_status: string | null;
  linked_records: { object_type: string; object_id: string }[] | null;
  reform_ids: string[] | null;
};

function toFileRow(r: FileDbRow): AdminFileRow {
  return {
    kind: r.kind,
    itemId: r.item_id,
    sortKey: r.sort_key,
    title: r.title,
    fileName: r.file_name,
    fileMime: r.file_mime,
    fileType: r.file_type,
    fileBytes: r.file_bytes === null ? null : Number(r.file_bytes),
    fileSha256: r.file_sha256,
    hasFile: r.has_file,
    isWebLink: r.is_web_link,
    uploadedBy: r.uploaded_by,
    uploaderName: r.uploader_name,
    uploadedAt: r.uploaded_at,
    accessLevel: r.access_level,
    validationStatus: r.validation_status,
    linkedRecords: (r.linked_records ?? []).map((l) => ({
      objectType: l.object_type,
      objectId: l.object_id,
    })),
    reformIds: r.reform_ids ?? [],
  };
}

/** Loads filter options, per-kind totals and one page (up to 50 files) in a single transaction. */
export async function loadFilesPage(
  claims: AuthClaims,
  params: URLSearchParams,
  lang: Lang,
): Promise<FilesPageData> {
  return asUser(claims, async (db) => {
    const reformsRes = await db.query<{ reform_id: string; name: string }>(
      `select reform_id,
              case when $1 = 'fr' and name_fr is not null then name_fr else name_en end as name
         from reforms
        order by reform_id`,
      [lang],
    );
    const reforms: ReformOption[] = reformsRes.rows.map((r) => ({ id: r.reform_id, name: r.name }));
    const filters = parseFilesFilters(
      params,
      reforms.map((r) => r.id),
    );

    const peopleRes = await db.query<{ user_id: string; full_name: string }>(
      'select user_id, full_name from admin_files_uploaders()',
    );
    const people: UploaderOption[] = peopleRes.rows.map((r) => ({
      userId: r.user_id,
      name: r.full_name,
    }));

    const summaryRes = await db.query<{ kind: FileKind; file_count: string; total_bytes: string }>(
      `select kind, file_count, total_bytes
         from admin_files_summary($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        filters.q,
        filters.kind,
        filters.reform,
        filters.fileType,
        filters.uploadedBy,
        filters.fromUtc,
        filters.toUtcExclusive,
        filters.validation,
        filters.access,
      ],
    );
    const byKind: FilesKindSummary[] = summaryRes.rows.map((r) => ({
      kind: r.kind,
      count: Number(r.file_count),
      bytes: Number(r.total_bytes),
    }));
    const totalCount = byKind.reduce((sum, item) => sum + item.count, 0);
    const totalBytes = byKind.reduce((sum, item) => sum + item.bytes, 0);

    const { rows } = await db.query<FileDbRow>(
      `select kind, item_id, sort_key, title, file_name, file_mime, file_type,
              file_bytes, file_sha256, has_file, is_web_link, uploaded_by, uploader_name,
              to_char(uploaded_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as uploaded_at,
              access_level, validation_status, linked_records, reform_ids
         from admin_files($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
      [
        filters.q,
        filters.kind,
        filters.reform,
        filters.fileType,
        filters.uploadedBy,
        filters.fromUtc,
        filters.toUtcExclusive,
        filters.validation,
        filters.access,
        filters.cursor?.at ?? null,
        filters.cursor?.key ?? null,
        FILES_PAGE_SIZE + 1,
      ],
    );

    const hasMore = rows.length > FILES_PAGE_SIZE;
    const pageRows = (hasMore ? rows.slice(0, FILES_PAGE_SIZE) : rows).map(toFileRow);
    const last = pageRows[pageRows.length - 1];

    return {
      filters,
      people,
      reforms,
      rows: pageRows,
      byKind,
      totalCount,
      totalBytes,
      hasMore,
      nextCursor: hasMore && last ? encodeFilesCursor(last.uploadedAt, last.sortKey) : null,
    };
  });
}

/** Loads up to FILES_CSV_MAX metadata rows for /admin/files.csv. */
export async function loadFilesCsv(
  claims: AuthClaims,
  params: URLSearchParams,
): Promise<{ filters: FilesFilters; rows: AdminFileRow[] }> {
  return asUser(claims, async (db) => {
    const reformsRes = await db.query<{ reform_id: string }>('select reform_id from reforms order by reform_id');
    const filters = parseFilesFilters(
      params,
      reformsRes.rows.map((r) => r.reform_id),
    );
    const { rows } = await db.query<FileDbRow>(
      `select kind, item_id, sort_key, title, file_name, file_mime, file_type,
              file_bytes, file_sha256, has_file, is_web_link, uploaded_by, uploader_name,
              to_char(uploaded_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as uploaded_at,
              access_level, validation_status, linked_records, reform_ids
         from admin_files($1, $2, $3, $4, $5, $6, $7, $8, $9, null, null, $10)`,
      [
        filters.q,
        filters.kind,
        filters.reform,
        filters.fileType,
        filters.uploadedBy,
        filters.fromUtc,
        filters.toUtcExclusive,
        filters.validation,
        filters.access,
        FILES_CSV_MAX,
      ],
    );
    return { filters, rows: rows.map(toFileRow) };
  });
}

/** Admin-only lookup for an original bulk upload file; never accepts a storage path from the request. */
export async function adminBatchFile(claims: AuthClaims, batchId: string): Promise<StoredFile | null> {
  return asUser(claims, async (db) => {
    const { rows } = await db.query<{ file_path: string; file_name: string }>(
      'select file_path, file_name from admin_batch_file($1)',
      [batchId],
    );
    return rows[0] ? { path: rows[0].file_path, label: rows[0].file_name } : null;
  });
}

/** Admin-only lookup for a stored publication file; never accepts a storage path from the request. */
export async function adminPublicationFile(claims: AuthClaims, publicationId: string): Promise<StoredFile | null> {
  return asUser(claims, async (db) => {
    const { rows } = await db.query<{ file_path: string; label: string }>(
      'select file_path, label from admin_publication_file($1)',
      [publicationId],
    );
    return rows[0] ? { path: rows[0].file_path, label: rows[0].label } : null;
  });
}
