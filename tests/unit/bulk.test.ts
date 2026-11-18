// Bulk upload: reading real workbooks safely, the file rules on what was read, and turning
// template rows into submission rows (build step 7).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import manifest from '../../templates/template_manifest.v1.json';
import { csvCell } from '../../src/lib/bulk/csv';
import { columnForField, mapRow, mapSheets, SHEETS, UPLOAD_SNAPSHOT_TYPE, type Lookups } from '../../src/lib/bulk/map';
import { cellFor, columnLetter, fileColumns } from '../../src/lib/bulk/process';
import { templateDownload } from '../../src/lib/bulk/template-download';
import { readUpload } from '../../src/lib/bulk/read';
import { runGate } from '../../src/lib/gate/engine';
import { RULE_SET_V1 } from '../../src/lib/gate/rules';
import { ACCEPTED_TEMPLATE_VERSIONS, expectedColumns, offeredTemplate, templateColumns, type TemplateManifest } from '../../src/lib/gate/template';
import { baseContext } from '../dq/harness';
import { zip } from '../support/files';
import { csv, sheetColumns, workbook } from '../support/workbooks';

const read = (bytes: Buffer, name = 'upload.xlsx') => readUpload(new Uint8Array(bytes), name, 'f'.repeat(64));
const fileFindings = (bytes: Buffer, name = 'upload.xlsx') => {
  const { workbook: info } = read(bytes, name);
  return runGate({ route: 'bulk_upload', rows: [], workbook: info }, baseContext(0)).findings.map((f) => f.ruleId);
};
const milestone = { milestone_id: 'MS-009', reform_id: 'RA1', name: 'Validation workshop held', status: 'on_track' };
// The tests below that do not name a template version run on a 1.1.0 file, the template people
// have today (tests/support/workbooks.ts). Its headings:
const V110 = { version: '1.1.0', Milestones: [...templateColumns('Milestones', '1.1.0')!] };

describe('reading a workbook', () => {
  it('reads the template version, sheets, headings and rows', () => {
    const result = read(workbook({ sheets: { Milestones: [milestone, { ...milestone, milestone_id: 'MS-010' }] } }));
    expect(result.workbook).toMatchObject({ templateVersion: V110.version, hasMacros: false, readable: true });
    expect(result.workbook.sheets.find((s) => s.name === 'Milestones')).toMatchObject({ headers: V110.Milestones, dataRows: 2, formulaCells: [] });
    expect(result.sheets['Milestones']![0]).toEqual({ row: 2, cells: expect.objectContaining({ milestone_id: 'MS-009', status: 'on_track', owner_email: null }) });
  });

  it('turns Excel date cells into YYYY-MM-DD and keeps text that only looks like a date', () => {
    const result = read(workbook({ sheets: { Milestones: [{ ...milestone, planned_date: new Date(Date.UTC(2026, 11, 15)), forecast_date: '15/12/2026' }] } }));
    expect(result.sheets['Milestones']![0]!.cells).toMatchObject({ planned_date: '2026-12-15', forecast_date: '15/12/2026' });
  });

  it('notes formula cells without calculating them', () => {
    const result = read(workbook({ sheets: { Milestones: [{ ...milestone, comments: { formula: '1+1' } }] } }));
    expect(result.workbook.sheets.find((s) => s.name === 'Milestones')!.formulaCells).toEqual(['Q2']);
  });

  it('names a CSV after the template sheet whose headings it has', () => {
    const result = read(csv('Milestones', [{ milestone_id: 'MS-009', status: 'on_track' }]), 'milestones.csv');
    expect(result.workbook.sheets.map((s) => s.name)).toEqual(['Milestones']);
    expect(result.sheets['Milestones']![0]!.cells['milestone_id']).toBe('MS-009');
  });

  it('does not open a ZIP that would unpack to too much data (zip bomb)', () => {
    const bomb = zip({ '[Content_Types].xml': '<x/>', 'xl/workbook.xml': '<w/>' });
    // Claim 100 MB unpacked for the second entry in the central directory.
    const central = bomb.lastIndexOf(Buffer.from('xl/workbook.xml')) - 46;
    bomb.writeUInt32LE(100 * 1024 * 1024, central + 24);
    expect(read(bomb).workbook.readable).toBe(false);
  });

  it('rejects a large local entry size even if the central directory claims a small entry', () => {
    const archive = zip({ '[Content_Types].xml': '<x/>', 'xl/workbook.xml': '<w/>' }, true);
    archive.writeUInt32LE(100 * 1024 * 1024, 22);
    expect(read(archive).workbook.readable).toBe(false);
  });

  it('rejects compressed content that exceeds both size declarations', () => {
    const name = '[Content_Types].xml';
    const archive = zip({ [name]: 'x'.repeat(4096), 'xl/workbook.xml': '<w/>' }, true);
    const central = archive.lastIndexOf(Buffer.from(name)) - 46;
    archive.writeUInt32LE(1, 22);
    archive.writeUInt32LE(1, central + 24);
    expect(read(archive).workbook.readable).toBe(false);
  });

  it('does not build data rows for a sheet with excess headings', () => {
    const headers = [...V110.Milestones, ...Array.from({ length: 1000 }, (_, i) => `extra_${i}`)];
    const result = read(workbook({ sheets: { Milestones: [milestone] }, headers: { Milestones: headers } }));
    expect(result.sheets['Milestones']).toBeUndefined();
    expect(result.workbook.sheets.find((s) => s.name === 'Milestones')?.headers.length).toBeGreaterThan(V110.Milestones.length);
  });

  it('marks a file that is not a workbook as unreadable', () => {
    expect(read(Buffer.from('this is not a spreadsheet')).workbook.readable).toBe(false);
  });
});

describe('file rules on real files (docs/03 section 11)', () => {
  it('a good file passes every file rule', () => {
    expect(fileFindings(workbook({ sheets: { Milestones: [milestone] } }))).toEqual([]);
  });

  it.each([
    ['a macro file (.xlsm)', () => fileFindings(workbook({ sheets: { Milestones: [milestone] }, macro: true }), 'upload.xlsm'), 'F01'],
    ['a macro hidden in a file named .xlsx', () => fileFindings(workbook({ sheets: { Milestones: [milestone] }, macro: true })), 'F01'],
    ['an unreadable file', () => fileFindings(Buffer.from('not a spreadsheet')), 'F01'],
    ['an old template version', () => fileFindings(workbook({ version: '0.9.0', sheets: { Milestones: [milestone] } })), 'F03'],
    ['no recognised sheet', () => fileFindings(workbook({ sheets: { Sheet1: [] } })), 'F04'],
    ['a renamed heading', () => fileFindings(workbook({ sheets: { Milestones: [milestone] }, headers: { Milestones: V110.Milestones.map((h) => (h === 'status' ? 'Status' : h)) } })), 'F05'],
    ['a formula cell', () => fileFindings(workbook({ sheets: { Milestones: [{ ...milestone, comments: { formula: 'NOW()' } }] } })), 'F06'],
    ['2,001 rows on a sheet', () => fileFindings(workbook({ sheets: { Milestones: Array.from({ length: 2001 }, (_, i) => ({ ...milestone, milestone_id: `MS-${String(i % 1000).padStart(3, '0')}` })) } })), 'F07'],
    ['no data rows', () => fileFindings(workbook({ sheets: { Milestones: [] } })), 'F07'],
  ])('flags %s', (_label, run, rule) => {
    expect(run()).toContain(rule);
  });
});

describe('the template files (decisions 114 and 148)', () => {
  const shipped = (version: string) => read(readFileSync(new URL(`../../templates/Bulk_Upload_Template_v${version}.xlsx`, import.meta.url)), `Bulk_Upload_Template_v${version}.xlsx`).workbook;

  it.each(ACCEPTED_TEMPLATE_VERSIONS)('template %s says its version and has exactly the headings the manifest gives it', (version) => {
    const info = shipped(version);
    expect(info.templateVersion).toBe(version);
    for (const sheet of Object.keys(manifest.sheets)) expect(info.sheets.find((s) => s.name === sheet)?.headers, sheet).toEqual(templateColumns(sheet, version));
    expect(info.sheets.map((s) => s.name)).toEqual(Object.keys(manifest.sheets));
    // An empty template passes every file rule except "no data rows".
    expect(runGate({ route: 'bulk_upload', rows: [], workbook: info }, baseContext(0)).findings.map((f) => f.ruleId)).toEqual(['F07']);
  });

  it('1.1.0 carries acceptance criteria and neither of the columns added in 1.2.0', () => {
    expect(templateColumns('Deliverables', '1.1.0')).toContain('acceptance_criteria');
    expect(templateColumns('Milestones', '1.1.0')).toContain('acceptance_criteria');
    for (const sheet of Object.keys(manifest.sheets)) {
      expect(templateColumns(sheet, '1.1.0'), sheet).not.toContain('owner_institution');
      expect(templateColumns(sheet, '1.1.0'), sheet).not.toContain('instrument_type');
    }
  });

  it('1.2.0 changes or moves no heading of 1.1.0: every new column is at the end of its sheet', () => {
    for (const sheet of Object.keys(manifest.sheets)) {
      const before = templateColumns(sheet, '1.1.0')!;
      const after = templateColumns(sheet, '1.2.0')!;
      expect(after.slice(0, before.length), sheet).toEqual(before);
      expect(after.slice(before.length), sheet).toEqual((manifest.columns_added['1.2.0'] as Record<string, string[]>)[sheet] ?? []);
    }
    expect(manifest.columns_added['1.2.0']).toEqual({
      Workstreams: ['owner_institution'],
      Deliverables: ['owner_institution', 'instrument_type'],
      Activities: ['owner_institution'],
      Milestones: ['owner_institution'],
    });
    // So a column keeps its letter, and a cell reference means the same in both versions.
    expect(columnLetter('Deliverables', 'acceptance_criteria')).toBe('S');
    expect(columnLetter('Deliverables', 'owner_institution')).toBe('T');
    expect(columnLetter('Deliverables', 'instrument_type')).toBe('U');
  });

  it('accepts the current version and the one before, and no other (rule F03)', () => {
    expect(ACCEPTED_TEMPLATE_VERSIONS).toEqual(['1.1.0', '1.2.0']);
    expect(templateColumns('Milestones', '1.0.0')).toBeNull();
    expect(fileFindings(workbook({ version: '1.0.0', sheets: { Milestones: [milestone] } }))).toEqual(['F03']);
    expect(fileFindings(workbook({ template: '1.2.0', sheets: { Milestones: [milestone] } }))).toEqual([]);
  });
});

describe('which template is offered for download: one setting, offered_version in the manifest', () => {
  it('is 1.1.0 until the Project Lead agrees to the new columns (open question 45)', () => {
    expect(manifest.offered_version).toBe('1.1.0');
    expect(offeredTemplate()).toEqual({ version: '1.1.0', fileName: 'Bulk_Upload_Template_v1.1.0.xlsx' });
    expect(templateDownload()).toMatchObject({ version: '1.1.0', fileName: 'Bulk_Upload_Template_v1.1.0.xlsx' });
    expect(templateDownload().url).toContain('Bulk_Upload_Template_v1.1.0');
  });

  it('flipping it offers 1.2.0, with that file', () => {
    const flipped: TemplateManifest = { ...manifest, offered_version: '1.2.0' };
    expect(offeredTemplate(flipped)).toEqual({ version: '1.2.0', fileName: 'Bulk_Upload_Template_v1.2.0.xlsx' });
    expect(templateDownload(flipped)).toMatchObject({ version: '1.2.0', fileName: 'Bulk_Upload_Template_v1.2.0.xlsx' });
    expect(templateDownload(flipped).url).toContain('Bulk_Upload_Template_v1.2.0');
  });

  it('refuses to offer a version uploads would not accept', () => {
    expect(() => offeredTemplate({ ...manifest, offered_version: '1.0.0' })).toThrow(/not an accepted version/);
  });
});

describe('files in template 1.1.0 and 1.2.0', () => {
  const lookups: Lookups = { idPatterns: RULE_SET_V1.idPatterns, personByEmail: () => undefined, stored: () => undefined, indicatorValue: () => undefined };
  const deliverable = { deliverable_id: 'DL-RA1-800', workstream_id: 'WS-RA1-01', name: 'Agricultural credit guarantee decree', status: 'on_track', owner_institution: 'BCC', instrument_type: 'decree' };

  it('a 1.2.0 file carries the institutional owner and the kind of instrument', () => {
    const result = read(workbook({ template: '1.2.0', sheets: { Deliverables: [deliverable], Workstreams: [{ workstream_id: 'WS-RA1-80', reform_id: 'RA1', owner_institution: 'BCC' }] } }));
    expect(result.workbook.templateVersion).toBe('1.2.0');
    expect(result.workbook.sheets.find((s) => s.name === 'Deliverables')!.headers).toEqual(templateColumns('Deliverables', '1.2.0'));
    expect(result.sheets['Deliverables']![0]!.cells).toMatchObject({ owner_institution: 'BCC', instrument_type: 'decree' });
    const rows = mapSheets(result.sheets, lookups);
    expect(rows.map((r) => [r.entity, r.id, r.fields?.['owner_institution'], r.fields?.['instrument_type']])).toEqual([
      ['workstream', 'WS-RA1-80', 'BCC', undefined],
      ['deliverable', 'DL-RA1-800', 'BCC', 'decree'],
    ]);
  });

  it('a 1.1.0 file is read exactly as before: its rows have no cell for the newer columns, and nothing is written for them', () => {
    const result = read(workbook({ sheets: { Deliverables: [deliverable] } }));
    expect(result.workbook.templateVersion).toBe('1.1.0');
    expect(Object.keys(result.sheets['Deliverables']![0]!.cells)).toEqual(templateColumns('Deliverables', '1.1.0'));
    const row = mapSheets(result.sheets, lookups)[0]!;
    expect(row.fields).not.toHaveProperty('owner_institution');
    expect(row.fields).not.toHaveProperty('instrument_type');
    expect(Object.keys(row.source!)).not.toContain('owner_institution');
  });

  it('a file must have the headings of the version it says it is (rule F05)', () => {
    const newHeadings = { Deliverables: sheetColumns('1.2.0')['Deliverables']! };
    const oldHeadings = { Deliverables: sheetColumns('1.1.0')['Deliverables']! };
    // 1.1.0 on the README with a column added by hand, and 1.2.0 on the README with the columns missing.
    expect(fileFindings(workbook({ template: '1.1.0', headers: newHeadings, sheets: { Deliverables: [deliverable] } }))).toContain('F05');
    expect(fileFindings(workbook({ template: '1.2.0', headers: oldHeadings, sheets: { Deliverables: [deliverable] } }))).toContain('F05');
    // A heading renamed in a 1.2.0 file.
    expect(fileFindings(workbook({ template: '1.2.0', headers: { Deliverables: newHeadings.Deliverables.map((h) => (h === 'owner_institution' ? 'institution' : h)) }, sheets: { Deliverables: [deliverable] } }))).toContain('F05');
  });

  it('a CSV has no README, so it may have the headings of either accepted version', () => {
    for (const template of ['1.1.0', '1.2.0'] as const) {
      const result = read(csv('Deliverables', [{ deliverable_id: 'DL-RA1-800', owner_institution: 'BCC' }], template), 'deliverables.csv');
      expect(result.workbook.sheets.map((s) => s.name), template).toEqual(['Deliverables']);
      expect(result.sheets['Deliverables']![0]!.cells['owner_institution'], template).toBe(template === '1.2.0' ? 'BCC' : undefined);
      expect(runGate({ route: 'bulk_upload', rows: [], workbook: result.workbook }, baseContext(0)).findings.map((f) => f.ruleId), template).toEqual([]);
    }
    expect(expectedColumns('Deliverables', ['deliverable_id', 'name'], null)).toEqual(templateColumns('Deliverables', '1.2.0'));
  });

  it('a row with no owner is shown on a cell its file has: the institution in 1.2.0, the owner email in 1.1.0', () => {
    const finding = { sheet: 'Milestones', rowRef: 14, field: 'owner_institution' };
    const v120 = fileColumns({ sheets: [{ name: 'Milestones', headers: sheetColumns('1.2.0')['Milestones']!, dataRows: 1, formulaCells: [] }] });
    const v110 = fileColumns({ sheets: [{ name: 'Milestones', headers: sheetColumns('1.1.0')['Milestones']!, dataRows: 1, formulaCells: [] }] });
    expect(columnForField('Milestones', 'owner_institution', v120['Milestones'])).toBe('owner_institution');
    expect(cellFor(finding, v120)).toBe('T14');
    expect(columnForField('Milestones', 'owner_institution', v110['Milestones'])).toBe('owner_email');
    expect(cellFor(finding, v110)).toBe('H14');
  });
});

describe('template rows to submission rows', () => {
  const person = '11111111-1111-4111-8111-111111111111';
  const lookups: Lookups = {
    idPatterns: RULE_SET_V1.idPatterns,
    personByEmail: (email) => (email === 'owner@example.org' ? person : undefined),
    stored: (entity, id) =>
      entity === 'milestone' && id === 'MS-009'
        ? { record: { milestone_id: 'MS-009', reform_id: 'RA1', name: 'Validation workshop held', status: 'on_track', next_action: null }, version: '2026-11-01 10:00:00+00' }
        : undefined,
    indicatorValue: (code, reform, period) => (code === 'O1.1' && reform === 'RA1' && period === '2026-10-31' ? { id: 'v-1', record: { value: 3 }, version: '' } : undefined),
  };
  const map = (sheet: string, cells: Record<string, string | number | boolean | null>) => mapRow(sheet, { row: 5, cells }, lookups);

  it('every template column has a mapping, and every mapped sheet is in the template', () => {
    for (const [sheet, columns] of Object.entries(manifest.sheets)) expect(Object.keys(SHEETS[sheet]!.columns).sort(), sheet).toEqual([...columns].sort());
    expect(Object.keys(SHEETS).sort()).toEqual(Object.keys(manifest.sheets).sort());
  });

  it('an existing ID is an update with only the changed, non-blank cells (decision 27)', () => {
    const row = map('Milestones', { milestone_id: 'MS-009', name: 'Validation workshop held', status: 'delayed', next_action: 'Book the venue', comments: null, reform_id: 'RA1' });
    expect(row).toMatchObject({ entity: 'milestone', op: 'update', id: 'MS-009', fields: { status: 'delayed', next_action: 'Book the venue' }, base_updated_at: '2026-11-01 10:00:00+00', ref: { sheet: 'Milestones', row: 5 } });
    expect(Object.keys(row.fields!)).toEqual(['status', 'next_action']);
  });

  it('an unknown ID is a new item with that ID; a blank ID a new item without one', () => {
    expect(map('Milestones', { milestone_id: 'MS-300', name: 'Decree published' })).toMatchObject({ op: 'create', id: 'MS-300', fields: { name: 'Decree published' } });
    expect(map('Milestones', { milestone_id: null, name: 'Decree published' })).not.toHaveProperty('id');
  });

  it('carries acceptance criteria on milestones and deliverables (decision 114)', () => {
    expect(map('Milestones', { milestone_id: 'MS-300', acceptance_criteria: 'Decree signed and published' }).fields).toMatchObject({ acceptance_criteria: 'Decree signed and published' });
    expect(map('Deliverables', { deliverable_id: null, acceptance_criteria: 'Report validated by the ministry' }).fields).toMatchObject({ acceptance_criteria: 'Report validated by the ministry' });
  });

  it('turns owner emails into people, and keeps an unknown email so B03 can flag it', () => {
    expect(map('Milestones', { milestone_id: 'MS-300', owner_email: ' Owner@Example.org ' }).fields).toMatchObject({ owner_person_id: person });
    expect(map('Milestones', { milestone_id: 'MS-300', owner_email: 'nobody@example.org' }).fields).toMatchObject({ owner_person_id: 'nobody@example.org' });
  });

  it('reads reform lists, linked objects, evidence and dependency lists', () => {
    expect(map('Risks', { risk_id: 'RK-300', reform_ids: 'RA1; RA2' }).links).toEqual([
      { object_type: 'reform', object_id: 'RA1' },
      { object_type: 'reform', object_id: 'RA2' },
    ]);
    expect(map('Evidence_Register', { evidence_id: 'EV-300', linked_objects: 'MS-009, DC-001, XYZ' }).links).toEqual([
      { object_type: 'milestone', object_id: 'MS-009' },
      { object_type: 'decision', object_id: 'DC-001' },
      { object_type: 'unknown', object_id: 'XYZ' },
    ]);
    expect(map('Deliverables', { deliverable_id: 'DL-RA1-001', evidence_ids: 'EV-001;EV-002', depends_on: 'DL-RA1-002' })).toMatchObject({ evidence_ids: ['EV-001', 'EV-002'], depends_on: ['DL-RA1-002'] });
  });

  it('reads yes/no (and oui/non) as true/false, and keeps anything else for B04', () => {
    expect(map('Milestones', { milestone_id: 'MS-300', is_decision_gate: 'yes' }).fields).toMatchObject({ is_decision_gate: true });
    expect(map('Stage_Updates', { stage_record_id: 'PT-001', escalation_needed: 'non' }).fields).toMatchObject({ escalation_needed: false });
    expect(map('Milestones', { milestone_id: 'MS-300', is_decision_gate: 'maybe' }).fields).toMatchObject({ is_decision_gate: 'maybe' });
  });

  it('matches indicator values on indicator, reform and period', () => {
    expect(map('Indicator_Values', { indicator_code: 'O1.1', reform_id: 'RA1', period_end: '2026-10-31', value: 4 })).toMatchObject({ op: 'update', id: 'v-1', fields: { value: 4 } });
    expect(map('Indicator_Values', { indicator_code: 'O1.1', reform_id: 'RA1', period_end: '2026-11-30', value: 4 })).toMatchObject({ op: 'create', fields: { snapshot_type: UPLOAD_SNAPSHOT_TYPE } });
  });

  it('attributes a row to its reported_by person only for the Secretariat (decision 33)', () => {
    const cells = { milestone_id: 'MS-009', status: 'delayed', reported_by_email: 'Owner@example.org' };
    expect(mapRow('Milestones', { row: 5, cells }, lookups, { reportedByPerRow: true }).on_behalf_of_person_id).toBe(person);
    expect(mapRow('Milestones', { row: 5, cells: { ...cells, reported_by_email: 'stranger@example.org' } }, lookups, { reportedByPerRow: true }).on_behalf_of_person_id).toBe('stranger@example.org');
    expect(mapRow('Milestones', { row: 5, cells }, lookups)).not.toHaveProperty('on_behalf_of_person_id');
    expect(columnForField('Milestones', 'on_behalf_of_person_id')).toBe('reported_by_email');
  });

  it('notes columns the dashboard does not use (decision 29), and never writes them', () => {
    const row = map('Stage_Updates', { stage_record_id: 'PT-001', validation_status: 'validated', reported_by_email: 'someone@example.org' });
    expect(row.ignored).toEqual(['validation_status']);
    expect(row.fields).not.toHaveProperty('validation_status');
    expect(row.fields).not.toHaveProperty('reported_by_email');
  });
});

describe('cells in messages and the gap list', () => {
  it('finds the template column and cell for a finding', () => {
    expect(columnForField('Milestones', 'owner_person_id')).toBe('owner_email');
    expect(columnForField('Risks', 'links')).toBe('reform_ids');
    expect(columnForField('Milestones', 'evidence')).toBe('evidence_ids');
    expect(columnLetter('Milestones', 'status')).toBe('L');
    expect(cellFor({ sheet: 'Milestones', rowRef: 14, field: 'status' })).toBe('L14');
    expect(cellFor({ sheet: 'Milestones', rowRef: 14, field: 'reform_id' })).toBe('B14');
    expect(cellFor({ sheet: 'Milestones', rowRef: 14, field: null })).toBeNull();
  });

  it('makes CSV cells safe: quoted, and never read as formulas', () => {
    expect(csvCell('=HYPERLINK("http://x")')).toBe(`"'=HYPERLINK(""http://x"")"`);
    expect(csvCell('-1')).toBe(`"'-1"`);
    expect(csvCell('Row 2: plain')).toBe('"Row 2: plain"');
    expect(csvCell(null)).toBe('""');
  });
});
