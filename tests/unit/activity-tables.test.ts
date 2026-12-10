// Unit tests for the Activity table/event map and record links (decision 217).
// Verifies every table, action and event key resolves cleanly in both en.json and fr.json.
import { describe, expect, it } from 'vitest';
import { t, type Lang } from '../../src/i18n';
import {
  ACCESS_EVENT_KEYS,
  accessEventSummary,
  accessObjectHref,
  ACTIVITY_TABLE_KEYS,
  ALL_ACCESS_EVENTS,
  AUDIT_ACTION_FILTER_KEYS,
  AUDIT_ACTION_VERB_KEYS,
  AUDIT_ACTIONS,
  AUDITED_TABLES,
  changeActionLabel,
  eventPillTone,
  recordHref,
  tableLabel,
} from '../../src/lib/admin/activity-tables';

const LANGS: Lang[] = ['en', 'fr'];

describe('activity table and event maps', () => {
  it('every audited table has a non-empty label in both English and French', () => {
    expect(AUDITED_TABLES.length).toBe(41);
    for (const table of AUDITED_TABLES) {
      const key = ACTIVITY_TABLE_KEYS[table];
      expect(key, table).toBe(`admin.activity_table_${table}`);
      for (const lang of LANGS) {
        const label = tableLabel(lang, table);
        expect(label.trim().length, `${lang}:${table}`).toBeGreaterThan(0);
        // Never leak raw snake_case table names into the UI.
        expect(label, `${lang}:${table}`).not.toContain('_');
      }
    }
  });

  it('every audit action and access event type exists in both catalogues', () => {
    for (const action of AUDIT_ACTIONS) {
      for (const lang of LANGS) {
        expect(t(lang, AUDIT_ACTION_VERB_KEYS[action]).length).toBeGreaterThan(0);
        expect(t(lang, AUDIT_ACTION_FILTER_KEYS[action]).length).toBeGreaterThan(0);
      }
    }
    for (const event of ALL_ACCESS_EVENTS) {
      for (const lang of LANGS) {
        expect(t(lang, ACCESS_EVENT_KEYS[event]).length).toBeGreaterThan(0);
      }
      expect(eventPillTone(event)).toBeTruthy();
    }
  });

  it('builds plain-language change and access phrases without table or event codes', () => {
    expect(changeActionLabel('en', 'update', 'milestones')).toBe('Changed milestone');
    expect(changeActionLabel('en', 'insert', 'evidence_items')).toBe('Created evidence');
    expect(changeActionLabel('fr', 'update', 'milestones')).toBe('Modification : jalon');
    expect(changeActionLabel('fr', 'insert', 'evidence_items')).toBe('Création : preuve');

    expect(accessEventSummary('en', 'file_open', 'evidence', { external: true })).toBe('Opened a web link');
    expect(accessEventSummary('en', 'export', 'activity_export', {})).toBe('Exported the activity list');
    expect(accessEventSummary('fr', 'export', 'activity_export', {})).toBe("Export du journal d'activité");
    expect(accessEventSummary('en', 'export', 'files_export', {})).toBe('Exported the files list');
    expect(accessEventSummary('en', 'export', 'upload_gaps_export', {})).toBe('Exported upload problems');
    expect(accessEventSummary('en', 'sign_in', null, {})).toBe('Signed in');
  });

  it('falls back cleanly for an unknown future table name', () => {
    expect(tableLabel('en', 'future_setting')).toBe('future setting');
  });
});

describe('recordHref() and accessObjectHref()', () => {
  const sampleUuid = '11111111-2222-4333-8444-555555555555';

  it('links each known audited table to its dashboard page', () => {
    expect(recordHref('milestones', 'MS-012')).toBe('/items/milestone/MS-012');
    expect(recordHref('evidence_items', 'EV-104')).toBe('/evidence/EV-104/view');
    expect(recordHref('risks', 'RK-005')).toBe('/risks?risk=RK-005');
    expect(recordHref('decisions', 'DC-003')).toBe('/governance?decision=DC-003');
    expect(recordHref('adaptations', 'AD-001')).toBe('/governance?tab=adaptations&adaptation=AD-001');
    expect(recordHref('reforms', 'RA1')).toBe('/pathway?reform=RA1');
    expect(recordHref('indicators', 'O1.1')).toBe('/merl?indicator=O1.1');
    expect(recordHref('app_users', sampleUuid)).toBe(`/admin/users/${sampleUuid}`);
    expect(recordHref('app_users', 'not-a-uuid')).toBeNull();
    expect(recordHref('people', sampleUuid)).toBe(`/admin/people/${sampleUuid}`);
    expect(recordHref('submissions', sampleUuid)).toBe(`/approvals/${sampleUuid}`);
    expect(recordHref('review_packs', sampleUuid)).toBe(`/reviews/${sampleUuid}`);
    expect(recordHref('log_retention', 'default')).toBe('/admin/activity#retention');
    expect(recordHref('unknown_table', 'X-1')).toBeNull();
  });

  it('links known file and export access objects safely', () => {
    expect(accessObjectHref('evidence', 'EV-104')).toBe('/evidence/EV-104/view');
    expect(accessObjectHref('evidence_upload', sampleUuid)).toBe(`/evidence/uploads/${sampleUuid}`);
    expect(accessObjectHref('evidence_upload', 'bad')).toBeNull();
    expect(accessObjectHref('submission_file', sampleUuid)).toBe(`/approvals/${sampleUuid}`);
    expect(accessObjectHref('upload_gaps_export', sampleUuid)).toBe(`/approvals/${sampleUuid}`);
    expect(accessObjectHref('upload_batch', sampleUuid)).toBe(`/admin/files/batch/${sampleUuid}`);
    expect(accessObjectHref('upload_batch', 'bad')).toBeNull();
    expect(accessObjectHref('publication', 'PUB-001')).toBe('/admin/files/publication/PUB-001');
    expect(accessObjectHref('activity_export', null)).toBeNull();
  });
});
