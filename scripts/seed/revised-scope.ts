// The revised seed of 18 Nov 2026 (decision 138), in two steps that can each be re-run:
//
//   npm run seed:revised -- --import <workbook.xlsx>   workbook -> seed/revised_2026_11/*.csv
//   npm run seed:revised                                seed/revised_2026_11/*.csv -> db/seed/0120_*.sql
//
// The workbook is Restricted and stays out of git (source/); the cleaned CSVs and the generated
// SQL are tracked. Every change made to the source is written to _transformation_log.csv.
// Nothing here invents a value: a cell the source leaves empty stays empty.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as XLSX from 'xlsx';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const CSV_DIR = join(ROOT, 'seed', 'revised_2026_11');
export const SQL_FILE = join(ROOT, 'db', 'seed', '0120_revised_scope_2026_11.sql');
/** The day the revised workbook was issued: the "as of" date of every record it carries. */
export const AS_OF = '2026-11-18';
const SOURCE_LABEL = 'Revised seed v1 (18 Nov 2026)';
// The eight stages of the workbook of 18 Nov 2026, as seed 0120 was generated and applied with them.
// The pathway now has seven (decision 184): migration 0047 and seed 0130 fold the eighth
// (institutionalised) into implementation after this seed loads. 0120 is not regenerated, because a
// seed file that has been applied must not change (the runner refuses).
export const STAGES = ['problem_identified', 'reform_agreed', 'technical_design', 'consultation', 'validation', 'approval', 'implementation', 'institutionalised'];

type Row = Record<string, string>;
type Log = { table: string; record: string; action: string; detail: string };

// --- CSV (RFC 4180) ---------------------------------------------------------------------------
const cell = (value: string) => (/[",\n\r]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value);
export function toCsv(columns: string[], rows: Row[]): string {
  return [columns.join(','), ...rows.map((row) => columns.map((c) => cell(row[c] ?? '')).join(','))].join('\n') + '\n';
}
export function fromCsv(text: string): Row[] {
  const table: string[][] = [];
  let field = '';
  let record: string[] = [];
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') {
      record.push(field);
      field = '';
    } else if (ch === '\n') {
      record.push(field);
      table.push(record);
      record = [];
      field = '';
    } else if (ch !== '\r') field += ch;
  }
  if (field !== '' || record.length > 0) {
    record.push(field);
    table.push(record);
  }
  const [head, ...body] = table;
  return body.map((values) => Object.fromEntries(head!.map((name, index) => [name, values[index] ?? ''])));
}

// --- Step 1: workbook -> CSVs -----------------------------------------------------------------
/** "Institutional owner: BCC. Working seed…" -> ["BCC", "Working seed…"]. "to confirm" names nobody. */
export function splitInstitution(comment: string): { institution: string; rest: string } {
  const match = /^Institutional owner:\s*([^.]+)\.\s*(.*)$/is.exec(comment.trim()) ?? /^Institutional owner:\s*([^.]+)$/is.exec(comment.trim());
  if (!match) return { institution: '', rest: comment.trim() };
  return { institution: match[1]!.trim(), rest: (match[2] ?? '').trim() };
}

function readSheets(file: string): Record<string, Row[]> {
  const book = XLSX.read(readFileSync(file), { cellDates: true });
  const out: Record<string, Row[]> = {};
  for (const name of book.SheetNames) {
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(book.Sheets[name]!, { defval: '', raw: true });
    out[name] = rows
      .map((row) =>
        Object.fromEntries(
          Object.entries(row).map(([key, value]) => [
            key,
            value instanceof Date ? new Date(value.getTime() + 12 * 3600 * 1000).toISOString().slice(0, 10) : String(value ?? '').trim(),
          ]),
        ),
      )
      .filter((row) => Object.values(row).some((value) => value !== ''));
  }
  return out;
}

const pad = (n: number, width: number) => String(n).padStart(width, '0');
const list = (value: string) => value.split(';').map((part) => part.trim()).filter(Boolean);

export function importWorkbook(file: string): { files: Record<string, { columns: string[]; rows: Row[] }>; log: Log[] } {
  const sheets = readSheets(file);
  const log: Log[] = [];
  const note = (table: string, record: string, action: string, detail: string) => log.push({ table, record, action, detail });
  const ids = new Map<string, string>();
  const rename = (table: string, from: string, to: string) => {
    ids.set(from, to);
    if (from !== to) note(table, from, 'renumbered', `Provisional ID ${from} -> ${to} (the system's ID format)`);
  };
  const perReform = new Map<string, number>();
  const next = (key: string) => (perReform.set(key, (perReform.get(key) ?? 0) + 1), perReform.get(key)!);

  // Workstreams, then deliverables and activities numbered within their reform, in source order.
  const reformOfWorkstream = new Map<string, string>();
  for (const w of sheets['Workstreams'] ?? []) {
    reformOfWorkstream.set(w['workstream_id']!, w['reform_id']!);
    rename('workstreams', w['workstream_id']!, `WS-${w['reform_id']}-${pad(next(`ws:${w['reform_id']}`), 2)}`);
  }
  const reformOfDeliverable = new Map<string, string>();
  for (const d of sheets['Deliverables'] ?? []) {
    const reform = reformOfWorkstream.get(d['workstream_id']!)!;
    reformOfDeliverable.set(d['deliverable_id']!, reform);
    rename('deliverables', d['deliverable_id']!, `DL-${reform}-${pad(next(`dl:${reform}`), 3)}`);
  }
  for (const a of sheets['Activities'] ?? []) {
    const reform = reformOfDeliverable.get(a['deliverable_id']!)!;
    rename('activities', a['activity_id']!, `AC-${reform}-${pad(next(`ac:${reform}`), 4)}`);
  }
  (sheets['Actions'] ?? []).forEach((a, index) => rename('actions', a['action_id']!, `AN-${pad(index + 1, 4)}`));
  // One stage record per reform and stage, in pathway order, as the pages expect.
  const reforms = [...new Set((sheets['Stage_Updates'] ?? []).map((s) => s['reform_id']!))].sort();
  const stageId = (reform: string, stage: string) => `PT-${pad(reforms.indexOf(reform) * STAGES.length + STAGES.indexOf(stage) + 1, 3)}`;
  for (const s of sheets['Stage_Updates'] ?? []) rename('reform_stages', s['stage_record_id']!, stageId(s['reform_id']!, s['stage']!));
  const id = (value: string) => ids.get(value) ?? value;

  const institution = (table: string, record: string, comment: string) => {
    const { institution: found, rest } = splitInstitution(comment);
    if (!found) return { owner_institution: '', comments: comment };
    if (/\bto confirm\b/i.test(found) && !/\//.test(found)) {
      note(table, record, 'kept', `Comment "${comment}" names no institution yet; owner_institution left empty`);
      return { owner_institution: '', comments: comment };
    }
    note(table, record, 'moved', `"Institutional owner: ${found}" moved from comments to owner_institution`);
    return { owner_institution: found, comments: rest };
  };

  // Evidence links: from each record's evidence_ids and from the register's linked_objects.
  const links = new Map<string, Row>();
  const typeOf = (object: string) =>
    /^RA\d$/.test(object) ? 'reform' : object.startsWith('WS-') ? 'workstream' : object.startsWith('DL-') ? 'deliverable' : object.startsWith('AC-') ? 'activity' : object.startsWith('MS-') ? 'milestone' : object.startsWith('PT-') ? 'reform_stage' : object.startsWith('DC-') ? 'decision' : object.startsWith('RK-') ? 'risk' : '';
  const link = (evidence: string, object: string): void => {
    const type = typeOf(object);
    if (!type) {
      note('evidence_links', `${evidence} -> ${object}`, 'dropped', 'Not a known kind of record');
      return;
    }
    links.set(`${evidence}|${type}|${object}`, { evidence_id: evidence, object_type: type, object_id: object });
  };
  const linkAll = (evidenceIds: string, object: string) => list(evidenceIds).forEach((evidence) => link(evidence, object));

  // A workstream also links to the institutions list (seed/stakeholders.csv), but only where the
  // name the source gives is one of them exactly. Anything else is logged, never matched by guess.
  const listed = new Set(fromCsv(readFileSync(join(ROOT, 'seed', 'stakeholders.csv'), 'utf8')).map((row) => row['institution']!));
  const workstreams = (sheets['Workstreams'] ?? []).map((w) => {
    const record = id(w['workstream_id']!);
    const owner = institution('workstreams', record, w['comments'] ?? '');
    const linked = listed.has(owner.owner_institution);
    if (owner.owner_institution && !linked) note('workstreams', record, 'flagged', `"${owner.owner_institution}" is not a name in the institutions list, so the workstream has no lead institution link; owner_institution keeps the text`);
    return { ...w, workstream_id: record, ...owner, lead_institution: linked ? owner.owner_institution : '' };
  });
  const deliverables = (sheets['Deliverables'] ?? []).map((d) => {
    const record = id(d['deliverable_id']!);
    linkAll(d['evidence_ids'] ?? '', record);
    return { ...d, deliverable_id: record, workstream_id: id(d['workstream_id']!), depends_on: list(d['depends_on'] ?? '').map(id).join(';'), ...institution('deliverables', record, d['comments'] ?? '') };
  });
  const activities = (sheets['Activities'] ?? []).map((a) => {
    const record = id(a['activity_id']!);
    if (a['status'] === 'complete' && !a['actual_date']) note('activities', record, 'flagged', 'Complete with no actual date in the source; left empty');
    return { ...a, activity_id: record, deliverable_id: id(a['deliverable_id']!), depends_on: list(a['depends_on'] ?? '').map(id).join(';'), ...institution('activities', record, a['comments'] ?? '') };
  });
  const milestones: Row[] = (sheets['Milestones'] ?? []).map((m) => {
    linkAll(m['evidence_ids'] ?? '', m['milestone_id']!);
    return { ...m, deliverable_id: id(m['deliverable_id'] ?? ''), ...institution('milestones', m['milestone_id']!, m['comments'] ?? '') };
  });
  const given = new Map((sheets['Stage_Updates'] ?? []).map((s) => [`${s['reform_id']}|${s['stage']}`, s]));
  const stages: Row[] = [];
  for (const reform of reforms) {
    for (const stage of STAGES) {
      const record = stageId(reform, stage);
      const source = given.get(`${reform}|${stage}`);
      if (source) linkAll(source['evidence_ids'] ?? '', record);
      else note('reform_stages', record, 'added', `No row for ${reform} ${stage} in the source; added as not_started with no dates so each reform has all eight stages`);
      stages.push(source ? { ...source, stage_record_id: record } : { stage_record_id: record, reform_id: reform, stage, status: 'not_started', validation_status: 'pending' });
    }
    const order = STAGES.map((stage) => given.get(`${reform}|${stage}`)?.['status'] ?? 'not_started');
    const last = order.findLastIndex((status) => status !== 'not_started');
    order.slice(0, last).forEach((status, index) => {
      if (status === 'not_started') note('reform_stages', stageId(reform, STAGES[index]!), 'flagged', `${reform}: ${STAGES[index]} is not recorded although a later stage has started; to confirm with the reform lead`);
    });
  }
  const risks = sheets['Risks'] ?? [];
  const riskLinks = risks.flatMap((r) => list(r['reform_ids'] ?? '').map((reform) => ({ risk_id: r['risk_id']!, object_type: 'reform', object_id: reform })));
  const decisions = (sheets['Decisions'] ?? []).map((d) => (linkAll(d['evidence_ids'] ?? '', d['decision_id']!), d));
  const decisionLinks = decisions.flatMap((d) => list(d['reform_ids'] ?? '').map((reform) => ({ decision_id: d['decision_id']!, object_type: 'reform', object_id: reform })));
  const actions = (sheets['Actions'] ?? []).map((a) => {
    const record = id(a['action_id']!);
    return { ...a, action_id: record, source_id: id(a['source_id'] ?? ''), ...institution('actions', record, a['comments'] ?? '') };
  });
  const evidence = (sheets['Evidence_Register'] ?? []).map((e) => {
    list(e['linked_objects'] ?? '').forEach((object) => link(e['evidence_id']!, id(object)));
    if (!e['external_url']) note('evidence_items', e['evidence_id']!, 'flagged', 'No file or link in the source; loaded as pending until the document is attached');
    return e;
  });
  for (const m of milestones) if (m['status'] === 'complete' && !m['evidence_ids']) note('milestones', m['milestone_id']!, 'flagged', 'Complete with no evidence in the source');
  note('*', '*', 'flagged', 'No row names a person (owner_email, responsible_email, reported_by_email are empty); owners are institutions in this source');
  note('*', '*', 'dated', `Every record is dated ${AS_OF}, the day the workbook was issued, as its last confirmed date`);

  const pick = (columns: string[], rows: Row[]) => ({ columns, rows });
  return {
    log,
    files: {
      workstreams: pick(['workstream_id', 'reform_id', 'name', 'workstream_type', 'owner_institution', 'lead_institution', 'start_date', 'due_date', 'status', 'progress_pct', 'next_action', 'blocker', 'comments'], workstreams),
      deliverables: pick(['deliverable_id', 'workstream_id', 'name', 'description', 'owner_institution', 'start_date', 'due_date', 'forecast_date', 'actual_date', 'status', 'progress_pct', 'evidence_confidence', 'next_action', 'blocker', 'comments', 'acceptance_criteria'], deliverables),
      activities: pick(['activity_id', 'deliverable_id', 'name', 'owner_institution', 'start_date', 'due_date', 'forecast_date', 'actual_date', 'status', 'progress_pct', 'next_action', 'blocker', 'comments'], activities),
      milestones: pick(['milestone_id', 'reform_id', 'deliverable_id', 'name', 'milestone_type', 'pathway_stage', 'is_decision_gate', 'owner_institution', 'planned_date', 'forecast_date', 'actual_date', 'status', 'evidence_confidence', 'next_action', 'blocker', 'comments', 'acceptance_criteria'], milestones),
      reform_stages: pick(['stage_record_id', 'reform_id', 'stage', 'entry_date', 'exit_date', 'status', 'validation_status', 'escalation_needed', 'escalation_to', 'comments'], stages),
      risks: pick(['risk_id', 'category', 'description', 'likelihood', 'impact', 'mitigation', 'trigger', 'residual_likelihood', 'residual_impact', 'treatment', 'review_date', 'status'], risks),
      risk_links: pick(['risk_id', 'object_type', 'object_id'], riskLinks),
      decisions: pick(['decision_id', 'decision_date', 'decision_type', 'decision_body', 'decision_maker', 'summary', 'reason', 'follow_up_action', 'follow_up_due', 'status'], decisions),
      decision_links: pick(['decision_id', 'object_type', 'object_id'], decisionLinks),
      actions: pick(['action_id', 'source_type', 'source_id', 'description', 'owner_institution', 'due_date', 'status', 'comments'], actions),
      evidence_items: pick(['evidence_id', 'title', 'evidence_type', 'source_institution', 'evidence_date', 'external_url', 'comments'], evidence),
      evidence_links: pick(['evidence_id', 'object_type', 'object_id'], [...links.values()].sort((a, b) => `${a['evidence_id']}${a['object_type']}${a['object_id']}`.localeCompare(`${b['evidence_id']}${b['object_type']}${b['object_id']}`))),
    },
  };
}

// --- Step 2: CSVs -> SQL ----------------------------------------------------------------------
const q = (value: string | undefined) => (value === undefined || value === '' ? 'null' : `'${value.replaceAll("'", "''")}'`);
const n = (value: string | undefined) => (value === undefined || value === '' ? 'null' : String(Number(value)));
const b = (value: string | undefined) => (value === 'yes' || value === 'true' ? 'true' : value === 'no' || value === 'false' ? 'false' : 'null');

type Column = [name: string, render: (row: Row) => string];
const text = (name: string, from = name): Column => [name, (row) => q(row[from])];
const num = (name: string): Column => [name, (row) => n(row[name])];
const fixed = (name: string, sql: string): Column => [name, () => sql];

function inserts(table: string, columns: Column[], rows: Row[]): string[] {
  return rows.map((row) => `insert into ${table} (${columns.map(([name]) => name).join(',')}) values (${columns.map(([, render]) => render(row)).join(',')});`);
}

/** The three reforms as the revised Scope of Work names them (section 3). French names are not in the source. */
export const REFORMS: { id: string; name: string; scope: string; counterparts: string }[] = [
  { id: 'RA1', name: 'Agricultural Finance', scope: 'Agricultural credit/risk-sharing mechanisms; credit guarantees; warehouse receipt financing; agricultural financial products; green/climate-smart finance instruments; associated regulatory or institutional outputs.', counterparts: 'BCC and relevant financial-sector institutions' },
  { id: 'RA2', name: 'Agricultural Insurance', scope: 'Review/revision of micro-insurance texts; parametric insurance framework; dedicated agricultural insurance framework; related regulatory instruments; institutional arrangements for implementation.', counterparts: 'ARCA and relevant institutions' },
  { id: 'RA3', name: 'Agricultural Value Chain Professionalisation', scope: 'Separate workstreams for Fisheries & Aquaculture, Cassava, Rice and Coffee, with additional value-chain workstreams configurable later.', counterparts: 'MINAGRI, Ministry of Fisheries and Livestock and relevant sector institutions/associations' },
];

export function buildSql(read: (name: string) => Row[]): string {
  const asOf = fixed('last_confirmed_at', q(AS_OF));
  const institutionLink: Column = ['lead_institution_id', (row) => (row['lead_institution'] ? `(select institution_id from institutions where name = ${q(row['lead_institution'])})` : 'null')];
  const lines: string[] = [
    '-- Generated by scripts/seed/revised-scope.ts from seed/revised_2026_11/*.csv. Do not edit by hand:',
    '-- change the CSVs (or re-import the workbook) and run `npm run seed:revised`.',
    '--',
    '-- Revised Scope of Work of 18 Nov 2026 (decision 138). RA1 is now Agricultural Finance, RA2',
    '-- Agricultural Insurance and RA3 Agricultural Value Chain Professionalisation. The codes are',
    '-- the same but RA1 and RA2 mean something else, so the reform records loaded by 0100 are',
    '-- removed and the revised ones loaded. Institutions, indicators and their values, the',
    '-- learning log, lists and rule sets are kept.',
    'begin;',
    "set local app.actor_user_id = '';",
    '',
    '-- A database that people have already worked in is not replaced by accident: back it up, agree',
    '-- the change, then run the migration with PGOPTIONS="-c app.allow_reform_reset=yes".',
    'do $$',
    'begin',
    "  if exists (select 1 from submissions) and coalesce(current_setting('app.allow_reform_reset', true), '') <> 'yes' then",
    "    raise exception 'Seed 0120 replaces every reform record with the revised scope of 18 Nov 2026, and this database holds submitted updates. Back it up, agree the change, then run with PGOPTIONS=\"-c app.allow_reform_reset=yes\". On a development machine, run npm run db:reset instead.';",
    '  end if;',
    'end $$;',
    '',
    '-- 1. Remove the records of the earlier structure, and what points at them.',
    "update submissions set status = 'withdrawn' where status in ('draft', 'proposed', 'returned');",
    'delete from escalations;',
    'delete from notification_log where object_id is not null;',
    'delete from schedule_changes;',
    'delete from dependencies;',
    'delete from actions;',
    'delete from adaptation_links;',
    'delete from adaptations;',
    'delete from risks;',
    'delete from decisions;',
    'update reviews set minutes_evidence_id = null where minutes_evidence_id is not null;',
    'delete from evidence_items;',
    'delete from milestones;',
    'delete from activities;',
    'delete from deliverables;',
    'delete from workstreams;',
    'delete from reform_stages;',
    'delete from readiness_assessments;',
    'delete from governance_raci;',
    'delete from reform_status_snapshots;',
    '-- Indicators stay, but which reform each belongs to is no longer known: the earlier RA2 covered',
    '-- both finance and insurance. Cleared for the MERL lead to set again.',
    'delete from indicator_reform_links;',
    'update indicator_values set reform_id = null where reform_id is not null;',
    '-- Nobody keeps access to a reform code that now means a different reform.',
    'delete from user_reform_scope;',
    '',
    '-- 2. The three reforms, as section 3 of the revised scope names them.',
    ...REFORMS.map(
      (r) =>
        `update reforms set name_en = ${q(r.name)}, name_fr = null, name_tor = null, title = null, objective = null, systemic_constraint = null, hypothesis = null, priority = null, sequence_category = null, current_stage = null, rag_override = null, rag_override_reason = null, lead_institutions = ${q(r.counterparts)}, technical_focal_point = null, political_champion = null, decision_body = null, next_milestone = null, target_date = null, current_bottleneck = null, scope_note = ${q(r.scope)}, last_confirmed_at = ${q(AS_OF)} where reform_id = ${q(r.id)};`,
    ),
    '',
    '-- 3. The revised records.',
    ...inserts('workstreams', [text('workstream_id'), text('reform_id'), text('name'), text('workstream_type'), text('owner_institution'), institutionLink, text('start_date'), text('due_date'), text('status'), num('progress_pct'), text('next_action'), text('blocker'), text('comments'), asOf], read('workstreams')),
    ...inserts('deliverables', [text('deliverable_id'), text('workstream_id'), text('name'), text('description'), text('owner_institution'), text('start_date'), text('due_date'), text('forecast_date'), text('actual_date'), text('status'), num('progress_pct'), text('evidence_confidence'), text('next_action'), text('blocker'), text('comments'), text('acceptance_criteria'), asOf], read('deliverables')),
    ...inserts('activities', [text('activity_id'), text('deliverable_id'), text('name'), text('owner_institution'), text('start_date'), text('due_date'), text('forecast_date'), text('actual_date'), text('status'), num('progress_pct'), text('next_action'), text('blocker'), text('comments'), asOf], read('activities')),
    ...inserts('milestones', [text('milestone_id'), fixed('scope', "'reform'"), text('reform_id'), text('deliverable_id'), text('name'), text('milestone_type'), text('pathway_stage'), ['is_decision_gate', (row) => b(row['is_decision_gate'])], text('owner_institution'), text('planned_date'), text('forecast_date'), text('actual_date'), text('status'), text('evidence_confidence'), text('next_action'), text('blocker'), text('comments'), text('acceptance_criteria'), fixed('source', q(SOURCE_LABEL)), asOf], read('milestones')),
    ...inserts('reform_stages', [text('stage_record_id'), text('reform_id'), text('stage'), text('entry_date'), text('exit_date'), text('status'), text('validation_status'), ['escalation_needed', (row) => (b(row['escalation_needed']) === 'true' ? 'true' : 'false')], text('escalation_to'), text('comments'), asOf], read('reform_stages')),
    ...inserts('risks', [text('risk_id'), text('category'), text('description'), num('likelihood'), num('impact'), text('mitigation'), text('trigger'), num('residual_likelihood'), num('residual_impact'), text('treatment'), text('review_date'), text('status'), fixed('source', q(SOURCE_LABEL)), asOf], read('risks')),
    ...read('risk_links').map((l) => `insert into risk_links values (${q(l['risk_id'])},${q(l['object_type'])},${q(l['object_id'])});`),
    ...inserts('decisions', [text('decision_id'), text('decision_date'), text('decision_type'), text('decision_body'), text('decision_maker'), text('summary'), text('reason'), text('follow_up_action'), text('follow_up_due'), text('status')], read('decisions')),
    ...read('decision_links').map((l) => `insert into decision_links values (${q(l['decision_id'])},${q(l['object_type'])},${q(l['object_id'])});`),
    ...inserts('actions', [text('action_id'), text('source_type'), text('source_id'), text('description'), text('owner_institution'), text('due_date'), text('status'), text('comments')], read('actions')),
    "-- Evidence is pending: the source names each document but attaches none (CLAUDE.md, \"easy to get wrong\").",
    ...inserts('evidence_items', [text('evidence_id'), text('title'), text('evidence_type'), text('source_institution'), text('evidence_date'), text('external_url'), text('reference_text', 'title'), fixed('validation_status', "'pending'"), fixed('uploaded_by_text', q(SOURCE_LABEL))], read('evidence_items')),
    ...read('evidence_links').map((l) => `insert into evidence_links values (${q(l['evidence_id'])},${q(l['object_type'])},${q(l['object_id'])},null);`),
    'commit;',
    '',
  ];
  return lines.join('\n');
}

const readCsv = (name: string) => fromCsv(readFileSync(join(CSV_DIR, `${name}.csv`), 'utf8'));

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const at = process.argv.indexOf('--import');
  if (at > 0) {
    const file = process.argv[at + 1];
    if (!file) throw new Error('Give the workbook: npm run seed:revised -- --import source/<workbook>.xlsx');
    const { files, log } = importWorkbook(file);
    mkdirSync(CSV_DIR, { recursive: true });
    for (const [name, { columns, rows }] of Object.entries(files)) writeFileSync(join(CSV_DIR, `${name}.csv`), toCsv(columns, rows));
    writeFileSync(join(CSV_DIR, '_transformation_log.csv'), toCsv(['table', 'record', 'action', 'detail'], log));
    console.log(`Wrote ${Object.keys(files).length} files and ${log.length} log lines to seed/revised_2026_11.`);
  }
  writeFileSync(SQL_FILE, buildSql(readCsv));
  console.log('Wrote db/seed/0120_revised_scope_2026_11.sql.');
}
