// Metadata-only CSV export for /admin/files (decisions 218, 221 and 222): aal2 admins (all kinds)
// and MERL officers (evidence only, enforced in Postgres), up to 10,000 rows, UTF-8 with BOM for
// Excel accents, formula-injection escaping, fail-closed on audit failure.
// Never includes file contents or internal storage paths.
import type { APIRoute } from 'astro';
import { formatDateTime, t } from '../../i18n';
import { csvResponse, formatCsv } from '../../lib/admin/csv';
import { canReadFiles, loadFilesCsv } from '../../lib/admin/files';
import {
  ACCESS_LEVEL_KEYS,
  FILE_KIND_KEYS,
  FILE_TYPE_KEYS,
  isAccessLevel,
  isValidationStatus,
  VALIDATION_KEYS,
} from '../../lib/admin/files-filters';
import { kinshasaToday } from '../../lib/gate/dates';
import { auditUnavailableResponse, logAccess } from '../../lib/security/access-log';

export const GET: APIRoute = async ({ locals, url, request, clientAddress }) => {
  const user = locals.user;
  if (!user) return new Response(null, { status: 401 });
  if (!canReadFiles(user.role)) return new Response(null, { status: 403 });

  const lang = locals.lang;
  const { filters, rows } = await loadFilesCsv(user.claims, url.searchParams);

  const headers = [
    t(lang, 'admin.files_csv_kind'),
    t(lang, 'admin.files_csv_id'),
    t(lang, 'admin.files_csv_title'),
    t(lang, 'admin.files_csv_file_name'),
    t(lang, 'admin.files_csv_type'),
    t(lang, 'admin.files_csv_mime'),
    t(lang, 'admin.files_csv_bytes'),
    t(lang, 'admin.files_csv_uploaded_by'),
    t(lang, 'admin.files_csv_uploaded_on'),
    t(lang, 'admin.files_csv_reforms'),
    t(lang, 'admin.files_csv_linked'),
    t(lang, 'admin.files_csv_access'),
    t(lang, 'admin.files_csv_validation'),
    t(lang, 'admin.files_csv_sha256'),
  ];

  const csvRows = rows.map((r) => [
    t(lang, FILE_KIND_KEYS[r.kind]),
    r.itemId,
    r.title,
    r.fileName ?? '',
    t(lang, FILE_TYPE_KEYS[r.fileType]),
    r.fileMime ?? '',
    r.fileBytes ?? '',
    r.uploaderName ?? '',
    formatDateTime(r.uploadedAt, lang),
    r.reformIds.join(', '),
    r.linkedRecords.map((l) => `${l.objectType}:${l.objectId}`).join('; '),
    r.accessLevel && isAccessLevel(r.accessLevel) ? t(lang, ACCESS_LEVEL_KEYS[r.accessLevel]) : '',
    r.validationStatus && isValidationStatus(r.validationStatus) ? t(lang, VALIDATION_KEYS[r.validationStatus]) : '',
    r.fileSha256 ?? '',
  ]);

  const filterMeta: Record<string, string> = {};
  if (filters.q) filterMeta['q'] = filters.q;
  if (filters.kind) filterMeta['kind'] = filters.kind;
  if (filters.reform) filterMeta['reform'] = filters.reform;
  if (filters.fileType) filterMeta['type'] = filters.fileType;
  if (filters.uploadedBy) filterMeta['uploaded_by'] = filters.uploadedBy;
  if (filters.from) filterMeta['from'] = filters.from;
  if (filters.to) filterMeta['to'] = filters.to;
  if (filters.validation) filterMeta['validation'] = filters.validation;
  if (filters.access) filterMeta['access'] = filters.access;

  const logged = await logAccess(request, clientAddress, {
    eventType: 'export',
    userId: user.userId,
    objectType: 'files_export',
    detail: {
      rows: csvRows.length,
      filters: filterMeta,
    },
  });
  if (!logged) return auditUnavailableResponse(lang);

  const csv = formatCsv(headers, csvRows);
  return csvResponse(csv, `files-${kinshasaToday()}.csv`);
};
