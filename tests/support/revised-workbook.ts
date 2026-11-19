// The cleaned revised records (seed/revised_2026_11/*.csv, decision 138) turned back into an
// upload workbook in the template's format, so they can go through the real upload reader, the
// mapping and the gate like any file a reform lead sends.
//
// Nothing is added: a cell is filled only where the CSVs hold a value. Dates go in as date cells
// and numbers as numbers, as the template asks. What the CSVs hold in a file of their own goes
// back to the column the template has for it: evidence links to `evidence_ids` and
// `linked_objects`, reform links to `reform_ids`. Two things have no column in any template:
// a workstream's link to the institutions list (`lead_institution`) and an action's institution.
// The institutional owner of a workstream, instrument, activity or milestone has a column from
// template 1.2.0; in a 1.1.0 file it is left out.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CSV_DIR, fromCsv } from '../../scripts/seed/revised-scope';
import { workbook, type BookSpec, type TemplateVersion } from './workbooks';

type Row = Record<string, string>;
type Value = string | number | boolean | Date | null;

const read = (name: string): Row[] => fromCsv(readFileSync(join(CSV_DIR, `${name}.csv`), 'utf8'));

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const WHOLE = new Set(['progress_pct', 'likelihood', 'impact', 'residual_likelihood', 'residual_impact']);

/** A CSV value as a spreadsheet cell: a date as a date, a whole number as a number, empty as empty. */
function cell(column: string, value: string | undefined): Value {
  if (value === undefined || value === '') return null;
  const date = DATE.exec(value);
  if (date) return new Date(Date.UTC(Number(date[1]), Number(date[2]) - 1, Number(date[3])));
  if (WHOLE.has(column) && /^\d+$/.test(value)) return Number(value);
  return value;
}

const cells = (row: Row, extra: Record<string, string> = {}): Record<string, Value> =>
  Object.fromEntries(Object.entries({ ...row, ...extra }).map(([column, value]) => [column, cell(column, value)]));

/** The sheets of an upload workbook holding every cleaned revised record. Columns a template version lacks are dropped when the file is written. */
export function revisedSheets(): BookSpec['sheets'] {
  const evidenceLinks = read('evidence_links');
  const evidenceOf = (type: string, id: string) => evidenceLinks.filter((l) => l['object_type'] === type && l['object_id'] === id).map((l) => l['evidence_id']).join(';');
  const reformsOf = (links: Row[], key: string, id: string) => links.filter((l) => l[key] === id).map((l) => l['object_id']).join(';');
  const riskLinks = read('risk_links');
  const decisionLinks = read('decision_links');
  return {
    Workstreams: read('workstreams').map((w) => cells(w)),
    Deliverables: read('deliverables').map((d) => cells(d, { evidence_ids: evidenceOf('deliverable', d['deliverable_id']!) })),
    Activities: read('activities').map((a) => cells(a)),
    Milestones: read('milestones').map((m) => cells(m, { evidence_ids: evidenceOf('milestone', m['milestone_id']!) })),
    Stage_Updates: read('reform_stages').map((s) => cells(s, { evidence_ids: evidenceOf('reform_stage', s['stage_record_id']!) })),
    Risks: read('risks').map((r) => cells(r, { reform_ids: reformsOf(riskLinks, 'risk_id', r['risk_id']!) })),
    Decisions: read('decisions').map((d) => cells(d, { reform_ids: reformsOf(decisionLinks, 'decision_id', d['decision_id']!), evidence_ids: evidenceOf('decision', d['decision_id']!) })),
    Actions: read('actions').map((a) => cells(a)),
    Evidence_Register: read('evidence_items').map((e) =>
      cells(e, { linked_objects: evidenceLinks.filter((l) => l['evidence_id'] === e['evidence_id']).map((l) => l['object_id']).join(';') }),
    ),
  };
}

/** The cleaned revised records as an upload workbook of this template version. */
export function revisedWorkbook(template: TemplateVersion): Buffer {
  return workbook({ template, sheets: revisedSheets() });
}

export const ISSUED_NAME = 'GGP_Policy_Reform_Dashboard_Revised_Seed_Data_v1.xlsx';

/**
 * The revised seed workbook as the programme issued it. It is Restricted and never in git: it is
 * read from `source/` in the project folder, or from the file REVISED_SEED_WORKBOOK names. Null
 * where it is not there (CI), so the tests that need it skip.
 */
export function issuedWorkbook(): Buffer | null {
  const file = process.env['REVISED_SEED_WORKBOOK'] ?? join(CSV_DIR, '..', '..', 'source', ISSUED_NAME);
  return existsSync(file) ? readFileSync(file) : null;
}
