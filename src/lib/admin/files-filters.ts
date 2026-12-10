// Filter parsing, formatting, keyset cursors and link helpers for /admin/files and /admin/files.csv
// (decision 218). Pure module with zero database or framework runtime imports.
import { formatNumber, type Lang, type MessageKey } from '../../i18n';
import { isUuid } from '../http';
import {
  kinshasaDateEndExclusiveUtc,
  kinshasaDateStartUtc,
  parseIsoDate,
} from './activity-filters';
import type { PillTone } from './activity-tables';

export const FILE_KINDS = ['evidence', 'upload', 'batch', 'publication'] as const;
export type FileKind = (typeof FILE_KINDS)[number];

export const FILE_TYPES = ['pdf', 'image', 'word', 'spreadsheet', 'web_link', 'other'] as const;
export type FileType = (typeof FILE_TYPES)[number];

export const VALIDATION_STATUSES = ['pending', 'validated', 'rejected'] as const;
export type ValidationStatus = (typeof VALIDATION_STATUSES)[number];

export const ACCESS_LEVELS = ['internal', 'restricted', 'external', 'public'] as const;
export type AccessLevel = (typeof ACCESS_LEVELS)[number];

export const FILE_KIND_KEYS: Record<FileKind, MessageKey> = {
  evidence: 'admin.files_kind_evidence',
  upload: 'admin.files_kind_upload',
  batch: 'admin.files_kind_batch',
  publication: 'admin.files_kind_publication',
};

export const FILE_TYPE_KEYS: Record<FileType, MessageKey> = {
  pdf: 'admin.files_type_pdf',
  image: 'admin.files_type_image',
  word: 'admin.files_type_word',
  spreadsheet: 'admin.files_type_spreadsheet',
  web_link: 'admin.files_type_web_link',
  other: 'admin.files_type_other',
};

export const VALIDATION_KEYS: Record<ValidationStatus, MessageKey> = {
  pending: 'admin.files_validation_pending',
  validated: 'admin.files_validation_validated',
  rejected: 'admin.files_validation_rejected',
};

export const ACCESS_LEVEL_KEYS: Record<AccessLevel, MessageKey> = {
  internal: 'admin.files_access_internal',
  restricted: 'admin.files_access_restricted',
  external: 'admin.files_access_external',
  public: 'admin.files_access_public',
};

export const LINKED_TYPE_KEYS: Record<string, MessageKey> = {
  reform: 'admin.activity_table_reforms',
  workstream: 'admin.activity_table_workstreams',
  deliverable: 'admin.activity_table_deliverables',
  activity: 'admin.activity_table_activities',
  milestone: 'admin.activity_table_milestones',
  reform_stage: 'admin.activity_table_reform_stages',
  risk: 'admin.activity_table_risks',
  decision: 'admin.activity_table_decisions',
  adaptation: 'admin.activity_table_adaptations',
  indicator: 'admin.activity_table_indicators',
  submission: 'admin.activity_table_submissions',
};

export type FilesCursor = {
  at: string;
  key: string;
};

export type FilesFilters = {
  q: string | null;
  kind: FileKind | null;
  reform: string | null;
  fileType: FileType | null;
  uploadedBy: string | null;
  from: string | null;
  to: string | null;
  fromUtc: string | null;
  toUtcExclusive: string | null;
  validation: ValidationStatus | null;
  access: AccessLevel | null;
  cursor: FilesCursor | null;
};

const MAX_QUERY_LEN = 120;

export function isFileKind(value: string): value is FileKind {
  return (FILE_KINDS as readonly string[]).includes(value);
}

export function isFileType(value: string): value is FileType {
  return (FILE_TYPES as readonly string[]).includes(value);
}

export function isValidationStatus(value: string): value is ValidationStatus {
  return (VALIDATION_STATUSES as readonly string[]).includes(value);
}

export function isAccessLevel(value: string): value is AccessLevel {
  return (ACCESS_LEVELS as readonly string[]).includes(value);
}

export function kindPillTone(kind: string): PillTone {
  switch (kind) {
    case 'evidence':
      return 'green';
    case 'upload':
      return 'amber';
    case 'batch':
      return 'blue';
    case 'publication':
      return 'accent';
    default:
      return 'grey';
  }
}

export function validationPillTone(status: string | null): PillTone {
  switch (status) {
    case 'validated':
      return 'green';
    case 'pending':
      return 'amber';
    case 'rejected':
      return 'red';
    default:
      return 'grey';
  }
}

/** Formats a byte count into human-readable units (B/KB/MB/GB in EN, o/Ko/Mo/Go in FR). */
export function formatBytes(bytes: number | null, lang: Lang): string {
  if (bytes === null || !Number.isFinite(bytes) || bytes < 0) return '';
  const units = lang === 'fr' ? ['o', 'Ko', 'Mo', 'Go'] : ['B', 'KB', 'MB', 'GB'];
  if (bytes < 1024) return `${Math.round(bytes)} ${units[0]}`;
  let value = bytes / 1024;
  let unit = 1;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${formatNumber(value, lang)} ${units[unit]}`;
}

/** First 12 characters of a SHA-256 fingerprint for display; the full hash goes in `title`. */
export function shortSha256(hash: string | null): string | null {
  if (!hash) return null;
  const trimmed = hash.trim();
  return trimmed.length > 0 ? trimmed.slice(0, 12) : null;
}

export type FileLinks = {
  /** View/preview page URL when one exists (evidence items). */
  view: string | null;
  /** Safe access-checked open/download URL. */
  open: string | null;
};

/** Safe access-checked routes for opening or previewing a listed file. Never exposes a storage path. */
export function fileOpenHref(kind: string, itemId: string): FileLinks {
  const id = itemId.trim();
  if (!id) return { view: null, open: null };
  const enc = encodeURIComponent(id);
  switch (kind) {
    case 'evidence':
      return { view: `/evidence/${enc}/view`, open: `/evidence/${enc}` };
    case 'upload':
      return { view: null, open: isUuid(id) ? `/evidence/uploads/${enc}` : null };
    case 'batch':
      return { view: null, open: isUuid(id) ? `/admin/files/batch/${enc}` : null };
    case 'publication':
      return { view: null, open: `/admin/files/publication/${enc}` };
    default:
      return { view: null, open: null };
  }
}

/** Dashboard link for a linked object (from evidence_links or linked submissions). */
export function linkedObjectHref(objectType: string, objectId: string): string | null {
  const id = objectId.trim();
  if (!id) return null;
  const enc = encodeURIComponent(id);
  switch (objectType) {
    case 'reform':
      return `/pathway?reform=${enc}`;
    case 'workstream':
      return `/items/workstream/${enc}`;
    case 'deliverable':
      return `/items/deliverable/${enc}`;
    case 'activity':
      return `/items/activity/${enc}`;
    case 'milestone':
      return `/items/milestone/${enc}`;
    case 'reform_stage':
      return `/pathway?stage=${enc}`;
    case 'risk':
      return `/risks?risk=${enc}`;
    case 'decision':
      return `/governance?decision=${enc}`;
    case 'adaptation':
      return `/governance?tab=adaptations&adaptation=${enc}`;
    case 'indicator':
      return `/merl?indicator=${enc}`;
    case 'submission':
      return isUuid(id) ? `/approvals/${enc}` : null;
    default:
      return null;
  }
}

export function encodeFilesCursor(at: string, key: string): string {
  return `${at}|${key}`;
}

export function decodeFilesCursor(raw: string | null | undefined): FilesCursor | null {
  if (!raw) return null;
  const parts = raw.trim().split('|');
  if (parts.length !== 2) return null;
  const [at, key] = parts as [string, string];
  if (!at || Number.isNaN(Date.parse(at))) return null;
  if (!/^(evidence|upload|batch|publication):[^\s|]{1,120}$/.test(key)) return null;
  return { at, key };
}

export function parseFilesFilters(
  params: URLSearchParams,
  validReforms: readonly string[],
): FilesFilters {
  const rawQ = (params.get('q') ?? '').trim().slice(0, MAX_QUERY_LEN);
  const q = rawQ.length > 0 ? rawQ : null;

  const rawKind = (params.get('kind') ?? '').trim();
  const kind = isFileKind(rawKind) ? rawKind : null;

  const rawReform = (params.get('reform') ?? '').trim();
  const reform = validReforms.includes(rawReform) ? rawReform : null;

  const rawType = (params.get('type') ?? '').trim();
  const fileType = isFileType(rawType) ? rawType : null;

  const rawUploadedBy = (params.get('uploaded_by') ?? '').trim();
  const uploadedBy = isUuid(rawUploadedBy) ? rawUploadedBy : null;

  const from = parseIsoDate(params.get('from'));
  const to = parseIsoDate(params.get('to'));
  const fromUtc = from ? kinshasaDateStartUtc(from) : null;
  const toUtcExclusive = to ? kinshasaDateEndExclusiveUtc(to) : null;

  const rawValidation = (params.get('validation') ?? '').trim();
  const validation = isValidationStatus(rawValidation) ? rawValidation : null;

  const rawAccess = (params.get('access') ?? '').trim();
  const access = isAccessLevel(rawAccess) ? rawAccess : null;

  const cursor = decodeFilesCursor(params.get('cursor'));

  return {
    q,
    kind,
    reform,
    fileType,
    uploadedBy,
    from,
    to,
    fromUtc,
    toUtcExclusive,
    validation,
    access,
    cursor,
  };
}

export function hasActiveFilesFilters(filters: FilesFilters): boolean {
  return Boolean(
    filters.q ||
      filters.kind ||
      filters.reform ||
      filters.fileType ||
      filters.uploadedBy ||
      filters.from ||
      filters.to ||
      filters.validation ||
      filters.access,
  );
}

export function filesHref(
  basePath: string,
  filters: FilesFilters,
  overrides: { cursor?: string | null; kind?: FileKind | null; clearFilters?: boolean } = {},
): string {
  const p = new URLSearchParams();
  if (!overrides.clearFilters) {
    if (filters.q) p.set('q', filters.q);
    const kind = 'kind' in overrides ? overrides.kind : filters.kind;
    if (kind) p.set('kind', kind);
    if (filters.reform) p.set('reform', filters.reform);
    if (filters.fileType) p.set('type', filters.fileType);
    if (filters.uploadedBy) p.set('uploaded_by', filters.uploadedBy);
    if (filters.from) p.set('from', filters.from);
    if (filters.to) p.set('to', filters.to);
    if (filters.validation) p.set('validation', filters.validation);
    if (filters.access) p.set('access', filters.access);
    if (overrides.cursor) p.set('cursor', overrides.cursor);
  }
  const qs = p.toString();
  return qs ? `${basePath}?${qs}` : basePath;
}
