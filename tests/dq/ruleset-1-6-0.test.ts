// Rule set 1.6.0 (decision 205): an upload of a pre-filled template may not change the locked
// cells that say which item a row is. It adds one blocking rule to 1.5.0 and changes nothing else;
// the rule's passing and failing case is in tests/dq/fixtures/B20.json, and these cases cover each
// locked column, what B20 leaves alone, and a real pre-filled workbook edited outside its lock.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as XLSX from 'xlsx';
import { describe, expect, it } from 'vitest';
import rulesFile from '../../rules/dq_rules.v1.json';
import { buildPersonalTemplate, ID_COLUMNS, LOCKED_COLUMNS, PREFILLED_SHEETS } from '../../src/lib/bulk/personal-template';
import { againstBaseline } from '../../src/lib/bulk/process';
import { readUpload } from '../../src/lib/bulk/read';
import { runGate } from '../../src/lib/gate/engine';
import { parseRuleSet, RULE_SET_V1 } from '../../src/lib/gate/rules';
import type { GateRow, Route } from '../../src/lib/gate/types';
import { RULES_ADDED_IN_1_6_0 } from '../support/ruleset-1-6-0';
import { rulesBefore1_6_1 } from '../support/ruleset-1-6-1';
import { buildCase } from './harness';

/** Rule set 1.6.0 as it was: the file with B09's one message (decision 211). */
const RULE_SET_1_6_0 = parseRuleSet({ ...rulesFile, ruleset_version: '1.6.0', rules: rulesBefore1_6_1(rulesFile.rules) });
const FILE_1_5_0 = { ...rulesFile, ruleset_version: '1.5.0', rules: rulesBefore1_6_1(rulesFile.rules).filter((r) => !RULES_ADDED_IN_1_6_0.includes(r.id)) };
const RULE_SET_1_5_0 = parseRuleSet(FILE_1_5_0);

type Cells = Record<string, string | number | boolean | null>;
const DOWNLOADED: Cells = { milestone_id: 'MS-001', reform_id: 'RA1', deliverable_id: 'DL-RA1-001', name: 'Land registry decree adopted', status: 'on_track' };

/** A row of MS-001 from a pre-filled template, with the cells as typed and the row as downloaded. */
const prefilledRow = (typed: Cells, extra: Partial<GateRow> = {}): GateRow => {
  const fields = Object.fromEntries(Object.entries(typed).filter(([column, value]) => column !== 'milestone_id' && value !== DOWNLOADED[column]));
  return {
    entity: 'milestone',
    op: 'update',
    id: 'MS-001',
    ref: { sheet: 'Milestones', row: 2 },
    fields,
    source: { ...DOWNLOADED, ...typed },
    baseline: { version: '2026-11-10 09:00:00+00', cells: DOWNLOADED },
    ...extra,
  };
};
const b20 = (rows: GateRow[], route: Route = 'bulk_upload', ruleSet = RULE_SET_V1) => {
  const { input, context } = buildCase({ route, rows });
  const result = runGate(input, context, ruleSet);
  return { findings: result.findings.filter((f) => f.ruleId === 'B20'), checked: result.checksRun['B20'] ?? 0 };
};

describe('rule set 1.6.0', () => {
  it('is 1.5.0 with B20 added as a blocking rule on bulk uploads, and nothing else changed', () => {
    expect(RULE_SET_1_6_0.version).toBe('1.6.0');
    expect(RULE_SET_1_6_0.threshold).toBe(RULE_SET_1_5_0.threshold);
    const shape = (r: (typeof RULE_SET_1_6_0.rules)[number]) => [r.id, r.tier, r.weight, r.routes, r.appliesTo, r.params, r.messageEn, r.messageFr];
    expect(RULE_SET_1_6_0.rules.filter((r) => !RULES_ADDED_IN_1_6_0.includes(r.id)).map(shape)).toEqual(RULE_SET_1_5_0.rules.map(shape));
    const added = RULE_SET_1_6_0.rules.filter((r) => RULES_ADDED_IN_1_6_0.includes(r.id));
    expect(added.map((r) => [r.id, r.tier, r.routes, r.appliesTo])).toEqual([['B20', 'blocking', ['bulk_upload'], ['workstream', 'deliverable', 'activity', 'milestone']]]);
  });

  it('locks the columns the pre-filled template locks, bar the ID that finds the item', () => {
    const rule = RULE_SET_V1.rules.find((r) => r.id === 'B20')!;
    const entityOf = { Workstreams: 'workstream', Deliverables: 'deliverable', Activities: 'activity', Milestones: 'milestone' } as const;
    for (const sheet of PREFILLED_SHEETS) {
      expect(rule.params.locked_columns?.[entityOf[sheet]]).toEqual(LOCKED_COLUMNS[sheet].filter((column) => column !== ID_COLUMNS[sheet]));
    }
  });

  it('an upload checked under rule set 1.5.0 is checked as 1.5.0 meant: B20 does not run', () => {
    const renamed = prefilledRow({ name: 'Land decree adopted' });
    expect(b20([renamed], 'bulk_upload', RULE_SET_1_5_0)).toEqual({ findings: [], checked: 0 });
    expect(b20([renamed]).findings).toHaveLength(1);
  });

  it('refuses a setting it does not understand', () => {
    const withParams = (params: unknown) => () => parseRuleSet({ ...rulesFile, rules: rulesFile.rules.map((r) => (r.id === 'B20' ? { ...r, params } : r)) });
    expect(withParams({ locked_columns: { milestone: [] } })).toThrow(/not a setting the gate knows/);
    expect(withParams({ locked_columns: { milestone: 'name' } })).toThrow(/not a setting the gate knows/);
    expect(withParams({ locked: { milestone: ['name'] } })).toThrow(/not a setting the gate knows/);
  });
});

describe('B20: the locked cells of a pre-filled template stay as downloaded', () => {
  it('refuses each locked cell that changed, naming its column, in English and French', () => {
    const { findings } = b20([prefilledRow({ reform_id: 'RA2', deliverable_id: '', name: 'Land decree adopted', status: 'at_risk' })]);
    expect(findings.map((f) => [f.field, f.valueSeen])).toEqual([
      ['reform_id', 'RA2'],
      ['deliverable_id', ''],
      ['name', 'Land decree adopted'],
    ]);
    expect(findings[2]?.messageEn).toBe(
      'Row 2: name is locked (grey) in your template and cannot be changed. Put back what the file had when you downloaded it. To rename the item, use its update card. To move it, use the blank template.',
    );
    expect(findings[2]?.messageFr).toBe(
      "Ligne 2 : name est verrouillé (gris) dans votre modèle et ne peut pas être modifié. Remettez la valeur du fichier téléchargé. Pour renommer l'élément, utilisez sa fiche de mise à jour. Pour le déplacer, utilisez le modèle vierge.",
    );
  });

  it('checks each kind of item by its own locked columns', () => {
    const row = (entity: string, sheet: string, cells: Cells, typed: Cells): GateRow => ({
      entity,
      op: 'update',
      id: String(Object.values(cells)[0]),
      ref: { sheet, row: 2 },
      fields: { status: 'on_track' },
      source: { ...cells, ...typed },
      baseline: { version: 'v', cells },
    });
    const fields = (r: GateRow) => b20([r]).findings.map((f) => f.field);
    expect(fields(row('workstream', 'Workstreams', { workstream_id: 'WS-RA1-01', reform_id: 'RA1', name: 'Finance' }, { reform_id: 'RA2' }))).toEqual(['reform_id']);
    expect(fields(row('deliverable', 'Deliverables', { deliverable_id: 'DL-RA1-001', workstream_id: 'WS-RA1-01', name: 'Decree' }, { workstream_id: 'WS-RA1-02' }))).toEqual(['workstream_id']);
    expect(fields(row('activity', 'Activities', { activity_id: 'AC-RA1-0001', deliverable_id: 'DL-RA1-001', name: 'Draft' }, { name: 'Redraft' }))).toEqual(['name']);
  });

  it('lets through what the lock allows: open cells, spaces around a locked value, and a row as downloaded', () => {
    expect(b20([prefilledRow({ status: 'at_risk', name: '  Land registry decree adopted ' })])).toEqual({ findings: [], checked: 1 });
  });

  it('leaves alone new rows, the blank template and the update card', () => {
    const fresh: GateRow = { entity: 'milestone', op: 'create', id: 'MS-900', ref: { sheet: 'Milestones', row: 9 }, fields: { name: 'New' }, source: { milestone_id: 'MS-900', name: 'New' } };
    const { baseline: _baseline, ...blank } = prefilledRow({ name: 'Land decree adopted' });
    expect(b20([fresh, blank])).toEqual({ findings: [], checked: 0 });
    expect(b20([{ entity: 'milestone', op: 'update', id: 'MS-001', fields: { name: 'Land decree adopted' } }], 'web_form')).toEqual({ findings: [], checked: 0 });
  });
});

describe('B20 on a real pre-filled workbook, edited where Excel would not let it', () => {
  const template = new Uint8Array(readFileSync(join(import.meta.dirname, '..', '..', 'templates', 'Bulk_Upload_Template_v1.1.0.xlsx')));
  const file = buildPersonalTemplate({
    template,
    preparedFor: 'lead@example.org',
    preparedOn: '2026-12-04',
    rows: { Milestones: [{ milestone_id: 'MS-001', reform_id: 'RA1', deliverable_id: 'DL-RA1-001', name: 'Land registry decree adopted', planned_date: '2026-12-15', status: 'on_track', __version: '2026-11-10 09:00:00+00' }] },
    nextIds: [],
  });

  /** The file with some cells of the first milestone typed over, as an app that ignores the lock would save it. */
  const edited = (cells: Record<string, string>) => {
    const book = XLSX.read(file, { type: 'buffer' });
    const sheet = book.Sheets['Milestones']!;
    const headings = (XLSX.utils.sheet_to_json<string[]>(sheet, { header: 1 })[0] ?? []).map(String);
    for (const [column, value] of Object.entries(cells)) sheet[XLSX.utils.encode_cell({ r: 1, c: headings.indexOf(column) })] = { t: 's', v: value };
    const read = readUpload(new Uint8Array(XLSX.write(book, { type: 'buffer', bookType: 'xlsx' }) as Buffer), 'mine.xlsx', 'x');
    expect(read.workbook.prefilled).toBe(true);
    const source = read.sheets['Milestones']![0]!.cells;
    const row: GateRow = { entity: 'milestone', op: 'update', id: 'MS-001', ref: { sheet: 'Milestones', row: 2 }, source, fields: { name: source['name'], status: source['status'] } };
    return againstBaseline(row, read.baseline?.['Milestones:MS-001']);
  };

  it('refuses a name typed over the grey cell', () => {
    const row = edited({ name: 'Land decree adopted' });
    expect(row.fields).toEqual({ name: 'Land decree adopted' });
    expect(b20([row]).findings.map((f) => [f.field, f.valueSeen])).toEqual([['name', 'Land decree adopted']]);
  });

  it('lets through a change to a yellow cell', () => {
    const row = edited({ status: 'at_risk' });
    expect(row.fields).toEqual({ status: 'at_risk' });
    expect(b20([row])).toEqual({ findings: [], checked: 1 });
  });
});
