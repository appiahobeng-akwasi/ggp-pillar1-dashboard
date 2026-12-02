// A small, made-up world for the rule fixtures: three reforms, a few items and one person.
// Each fixture can override any part of the context or the workbook.
import manifest from '../../templates/template_manifest.v1.json';
import { SCHEMA_LISTS } from '../../src/lib/gate/entities';
import { templateColumns } from '../../src/lib/gate/template';
import type { GateContext, GateInput, GateRow, Route, WorkbookInfo } from '../../src/lib/gate/types';

export const PERSON = '11111111-1111-4111-8111-111111111111';
export const TODAY = '2026-11-20';

const { reform_id: _reforms, yes_no: _yesNo, ...lookupLists } = manifest.lists;

export function baseContext(rowCount: number): GateContext {
  return {
    today: TODAY,
    mode: 'gate',
    lists: { ...lookupLists, ...SCHEMA_LISTS },
    existing: [
      'reform:RA1',
      'reform:RA2',
      'reform:RA3',
      'workstream:WS-RA1-01',
      'deliverable:DL-RA1-001',
      'milestone:MS-001',
      'milestone:MS-002',
      'reform_stage:PT-001',
      'reform_stage:PT-002',
      'reform_stage:PT-003',
      'risk:RK-001',
      'decision:DC-001',
      'evidence_item:EV-001',
      'indicator:O1.1',
      'indicator:P1.4',
      `person:${PERSON}`,
    ],
    stored: {
      'milestone:MS-001': {
        milestone_id: 'MS-001',
        scope: 'reform',
        reform_id: 'RA1',
        name: 'Land registry decree adopted',
        status: 'on_track',
        planned_date: '2026-12-15',
        owner_person_id: PERSON,
        next_action: 'Prepare the draft decree',
        last_confirmed_at: '2026-11-10T09:00:00Z',
      },
      'milestone:MS-002': {
        milestone_id: 'MS-002',
        scope: 'reform',
        reform_id: 'RA1',
        name: 'Validation workshop held',
        status: 'not_started',
        planned_date: '2027-01-20',
        owner_person_id: PERSON,
        next_action: 'Book the venue',
      },
      'reform_stage:PT-001': { stage_record_id: 'PT-001', reform_id: 'RA1', stage: 'problem_identified', status: 'complete', exit_date: '2026-05-04' },
      'reform_stage:PT-002': { stage_record_id: 'PT-002', reform_id: 'RA1', stage: 'reform_agreed', status: 'in_progress', entry_date: '2026-05-05' },
      'reform_stage:PT-003': { stage_record_id: 'PT-003', reform_id: 'RA1', stage: 'technical_design', status: 'not_started' },
    },
    // RA1's first three stages (decision 191): stage 1 complete, stage 2 under way with its gate
    // checklist met, stage 3 not started.
    stageOrder: ['problem_identified', 'reform_agreed', 'technical_design', 'consultation', 'validation', 'approval', 'implementation'],
    stages: {
      'PT-001': { reformId: 'RA1', stage: 'problem_identified', position: 1, status: 'complete', evidence: true, risks: true, owners: true, go: true, next: 'PT-002', nextNamed: true },
      'PT-002': { reformId: 'RA1', stage: 'reform_agreed', position: 2, status: 'in_progress', evidence: true, risks: true, owners: true, go: true, next: 'PT-003', nextNamed: false },
      'PT-003': { reformId: 'RA1', stage: 'technical_design', position: 3, status: 'not_started', evidence: false, risks: true, owners: true, go: false, next: null, nextNamed: true },
    },
    evidenceLinked: ['milestone:MS-002'],
    evidenceWithLinks: ['EV-001'],
    rowScope: Array.from({ length: rowCount }, () => true),
    rowReforms: Array.from({ length: rowCount }, () => ['RA1']),
    lockedPeriods: ['2026-06-30'],
    previousValues: {},
    evidenceFiles: {},
    acceptedUploads: {},
    dependencies: [],
    supportedTemplateVersions: manifest.accepted_versions,
    owners: {
      'workstream:WS-RA1-01': { institution: null, parent: null },
      'deliverable:DL-RA1-001': { institution: null, parent: 'WS-RA1-01' },
    },
  };
}

/** A file in template 1.1.0, the one people have today; a fixture may make it a 1.2.0 file. */
export function baseWorkbook(): WorkbookInfo {
  return {
    fileName: 'Bulk_Upload_Template_v1.1.0.xlsx',
    bytes: 48_000,
    sha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    hasMacros: false,
    templateVersion: '1.1.0',
    sheets: [{ name: 'Milestones', headers: [...templateColumns('Milestones', '1.1.0')!], dataRows: 1, formulaCells: [] }],
  };
}

export type FixtureCase = {
  route: Route;
  rows: GateRow[];
  context?: Partial<GateContext>;
  workbook?: Partial<WorkbookInfo>;
  expect?: { field?: string; value?: string; sheet?: string; cell?: string };
};

export type Fixture = { rule: string; pass: FixtureCase; fail: FixtureCase };

export function buildCase(fixture: FixtureCase): { input: GateInput; context: GateContext } {
  const input: GateInput = { route: fixture.route, rows: fixture.rows };
  if (fixture.workbook !== undefined) input.workbook = { ...baseWorkbook(), ...fixture.workbook };
  return { input, context: { ...baseContext(fixture.rows.length), ...fixture.context } };
}
