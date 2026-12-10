// Unit tests for /admin/files filter parsing, size formatting, SHA-256 shortening, cursors,
// links and EN/FR label completeness (decision 218).
import { describe, expect, it } from 'vitest';
import { t, type Lang } from '../../src/i18n';
import {
  ACCESS_LEVEL_KEYS,
  ACCESS_LEVELS,
  decodeFilesCursor,
  encodeFilesCursor,
  FILE_KIND_KEYS,
  FILE_KINDS,
  FILE_TYPE_KEYS,
  FILE_TYPES,
  fileOpenHref,
  filesHref,
  formatBytes,
  hasActiveFilesFilters,
  LINKED_TYPE_KEYS,
  linkedObjectHref,
  parseFilesFilters,
  shortSha256,
  VALIDATION_KEYS,
  VALIDATION_STATUSES,
} from '../../src/lib/admin/files-filters';

const REFORMS = ['RA1', 'RA2', 'RA3'];
const VALID_UUID = '11111111-2222-4333-8444-555555555555';
const LANGS: Lang[] = ['en', 'fr'];

describe('files labels in English and French', () => {
  it('every kind, file type, validation status, access level and linked type exists in both catalogues', () => {
    for (const lang of LANGS) {
      for (const kind of FILE_KINDS) expect(t(lang, FILE_KIND_KEYS[kind]).length).toBeGreaterThan(0);
      for (const ft of FILE_TYPES) expect(t(lang, FILE_TYPE_KEYS[ft]).length).toBeGreaterThan(0);
      for (const vs of VALIDATION_STATUSES) expect(t(lang, VALIDATION_KEYS[vs]).length).toBeGreaterThan(0);
      for (const al of ACCESS_LEVELS) expect(t(lang, ACCESS_LEVEL_KEYS[al]).length).toBeGreaterThan(0);
      for (const key of Object.values(LINKED_TYPE_KEYS)) expect(t(lang, key).length).toBeGreaterThan(0);
    }
  });
});

describe('formatBytes() and shortSha256()', () => {
  it('formats sizes in English and French units and leaves null blank', () => {
    expect(formatBytes(null, 'en')).toBe('');
    expect(formatBytes(512, 'en')).toBe('512 B');
    expect(formatBytes(512, 'fr')).toBe('512 o');
    expect(formatBytes(1536, 'en')).toBe('1.5 KB');
    expect(formatBytes(1536, 'fr')).toBe('1,5 Ko');
    expect(formatBytes(2 * 1024 * 1024, 'en')).toBe('2 MB');
    expect(formatBytes(2 * 1024 * 1024, 'fr')).toBe('2 Mo');
    expect(formatBytes(1.5 * 1024 * 1024 * 1024, 'en')).toBe('1.5 GB');
  });

  it('shortens SHA-256 hashes to 12 characters', () => {
    const full = 'a1b2c3d4e5f6789012345678901234567890abcdef1234567890abcdef123456';
    expect(shortSha256(full)).toBe('a1b2c3d4e5f6');
    expect(shortSha256(null)).toBeNull();
    expect(shortSha256('   ')).toBeNull();
  });
});

describe('fileOpenHref() and linkedObjectHref()', () => {
  it('routes every file kind through its access-checked route', () => {
    expect(fileOpenHref('evidence', 'EV-104')).toEqual({ view: '/evidence/EV-104/view', open: '/evidence/EV-104' });
    expect(fileOpenHref('upload', VALID_UUID)).toEqual({ view: null, open: `/evidence/uploads/${VALID_UUID}` });
    expect(fileOpenHref('upload', 'not-a-uuid')).toEqual({ view: null, open: null });
    expect(fileOpenHref('batch', VALID_UUID)).toEqual({ view: null, open: `/admin/files/batch/${VALID_UUID}` });
    expect(fileOpenHref('batch', 'bad')).toEqual({ view: null, open: null });
    expect(fileOpenHref('publication', 'PUB-001')).toEqual({ view: null, open: '/admin/files/publication/PUB-001' });
  });

  it('links related records cleanly', () => {
    expect(linkedObjectHref('milestone', 'MS-012')).toBe('/items/milestone/MS-012');
    expect(linkedObjectHref('reform', 'RA1')).toBe('/pathway?reform=RA1');
    expect(linkedObjectHref('reform_stage', 'PT-002')).toBe('/pathway?stage=PT-002');
    expect(linkedObjectHref('risk', 'RK-001')).toBe('/risks?risk=RK-001');
    expect(linkedObjectHref('decision', 'DC-001')).toBe('/governance?decision=DC-001');
    expect(linkedObjectHref('submission', VALID_UUID)).toBe(`/approvals/${VALID_UUID}`);
    expect(linkedObjectHref('submission', 'invalid')).toBeNull();
    expect(linkedObjectHref('other', 'X-1')).toBeNull();
  });
});

describe('parseFilesFilters(), cursors and filesHref()', () => {
  it('round-trips valid keyset cursors and rejects invalid ones', () => {
    const encoded = encodeFilesCursor('2026-12-10T11:22:33.123456Z', 'evidence:EV-104');
    expect(decodeFilesCursor(encoded)).toEqual({ at: '2026-12-10T11:22:33.123456Z', key: 'evidence:EV-104' });
    expect(decodeFilesCursor('bad-time|evidence:EV-104')).toBeNull();
    expect(decodeFilesCursor('2026-12-10T11:22:33Z|unknown:123')).toBeNull();
    expect(decodeFilesCursor('2026-12-10T11:22:33Z')).toBeNull();
  });

  it('parses valid filters with Kinshasa UTC+1 date bounds and ignores invalid parameters', () => {
    const clean = parseFilesFilters(
      new URLSearchParams({
        q: '  decree  ',
        kind: 'evidence',
        reform: 'RA1',
        type: 'pdf',
        uploaded_by: VALID_UUID,
        from: '2026-12-01',
        to: '2026-12-10',
        validation: 'validated',
        access: 'restricted',
      }),
      REFORMS,
    );
    expect(clean.q).toBe('decree');
    expect(clean.kind).toBe('evidence');
    expect(clean.reform).toBe('RA1');
    expect(clean.fileType).toBe('pdf');
    expect(clean.uploadedBy).toBe(VALID_UUID);
    expect(clean.fromUtc).toBe('2026-11-30T23:00:00.000Z');
    expect(clean.toUtcExclusive).toBe('2026-12-10T23:00:00.000Z');
    expect(clean.validation).toBe('validated');
    expect(clean.access).toBe('restricted');
    expect(hasActiveFilesFilters(clean)).toBe(true);

    const url = filesHref('/admin/files.csv', clean);
    expect(url).toContain('q=decree');
    expect(url).toContain('kind=evidence');
    expect(url).toContain('type=pdf');
    expect(filesHref('/admin/files', clean, { clearFilters: true })).toBe('/admin/files');

    const invalid = parseFilesFilters(
      new URLSearchParams({
        kind: 'bogus',
        reform: 'RA99',
        type: 'exe',
        uploaded_by: 'nope',
        from: '2026-02-30',
        validation: 'ok',
        access: 'secret',
      }),
      REFORMS,
    );
    expect(hasActiveFilesFilters(invalid)).toBe(false);
  });
});
