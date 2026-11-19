// The revised seed of 18 Nov 2026 (decision 138): the checked-in SQL is exactly what the cleaned
// CSVs generate, the IDs are in the system's format, and nothing points at a record that is not
// there.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { RULE_SET_V1 } from '../../src/lib/gate';
import { buildSql, CSV_DIR, fromCsv, REFORMS, splitInstitution, SQL_FILE, STAGES, toCsv } from '../../scripts/seed/revised-scope';

const read = (name: string) => fromCsv(readFileSync(join(CSV_DIR, `${name}.csv`), 'utf8'));

describe('the institution named in a comment', () => {
  it('is taken out of the comment, and the rest of the comment kept', () => {
    expect(splitInstitution('Institutional owner: BCC.')).toEqual({ institution: 'BCC', rest: '' });
    expect(splitInstitution('Institutional owner: MINAGRI / relevant fisheries services. Fisheries is the first mover.')).toEqual({
      institution: 'MINAGRI / relevant fisheries services',
      rest: 'Fisheries is the first mover.',
    });
  });

  it('is not guessed from a comment that names none', () => {
    expect(splitInstitution('Institutional owner to confirm with MINAGRI. Scope not yet evidenced.')).toEqual({
      institution: '',
      rest: 'Institutional owner to confirm with MINAGRI. Scope not yet evidenced.',
    });
    expect(splitInstitution('')).toEqual({ institution: '', rest: '' });
  });
});

describe('the CSV reader and writer', () => {
  it('round-trips commas, quotes and line breaks', () => {
    const rows = [{ a: 'plain', b: 'with, comma' }, { a: 'say "hello"', b: 'two\nlines' }, { a: '', b: '' }];
    expect(fromCsv(toCsv(['a', 'b'], rows))).toEqual(rows);
  });
});

describe('the revised seed', () => {
  it('is generated: the SQL in db/seed is what the CSVs produce', () => {
    expect(buildSql(read)).toBe(readFileSync(SQL_FILE, 'utf8'));
  });

  it('names the three reforms of the revised scope and the four RA3 workstreams', () => {
    expect(REFORMS.map((r) => `${r.id} ${r.name}`)).toEqual(['RA1 Agricultural Finance', 'RA2 Agricultural Insurance', 'RA3 Agricultural Value Chain Professionalisation']);
    expect(read('workstreams').filter((w) => w['reform_id'] === 'RA3').map((w) => w['name'])).toEqual([
      'Fisheries & Aquaculture Professionalisation',
      'Cassava Professionalisation',
      'Rice Professionalisation',
      'Coffee Professionalisation',
    ]);
  });

  it('uses IDs in the format the rule set expects', () => {
    const patterns = RULE_SET_V1.idPatterns;
    const check = (file: string, column: string, entity: string) => {
      for (const row of read(file)) expect(row[column], `${file} ${row[column]}`).toMatch(new RegExp(patterns[entity]!));
    };
    check('workstreams', 'workstream_id', 'workstream');
    check('deliverables', 'deliverable_id', 'deliverable');
    check('activities', 'activity_id', 'activity');
    check('milestones', 'milestone_id', 'milestone');
    check('reform_stages', 'stage_record_id', 'reform_stage');
    check('risks', 'risk_id', 'risk');
    check('decisions', 'decision_id', 'decision');
    check('actions', 'action_id', 'action');
    check('evidence_items', 'evidence_id', 'evidence_item');
  });

  it('has every stage once for each reform', () => {
    for (const reform of REFORMS) {
      expect(read('reform_stages').filter((s) => s['reform_id'] === reform.id).map((s) => s['stage'])).toEqual(STAGES);
    }
  });

  it('points only at records that are there', () => {
    const ids = (file: string, column: string) => new Set(read(file).map((row) => row[column]!));
    const known: Record<string, Set<string>> = {
      reform: new Set(REFORMS.map((r) => r.id)),
      workstream: ids('workstreams', 'workstream_id'),
      deliverable: ids('deliverables', 'deliverable_id'),
      activity: ids('activities', 'activity_id'),
      milestone: ids('milestones', 'milestone_id'),
      reform_stage: ids('reform_stages', 'stage_record_id'),
      risk: ids('risks', 'risk_id'),
      decision: ids('decisions', 'decision_id'),
    };
    const evidence = ids('evidence_items', 'evidence_id');
    for (const d of read('deliverables')) expect(known['workstream']!.has(d['workstream_id']!), d['deliverable_id']).toBe(true);
    for (const a of read('activities')) expect(known['deliverable']!.has(a['deliverable_id']!), a['activity_id']).toBe(true);
    for (const m of read('milestones')) {
      expect(known['deliverable']!.has(m['deliverable_id']!), m['milestone_id']).toBe(true);
      expect(known['reform']!.has(m['reform_id']!), m['milestone_id']).toBe(true);
    }
    for (const link of [...read('risk_links'), ...read('decision_links'), ...read('evidence_links')]) {
      expect(known[link['object_type']!]?.has(link['object_id']!), `${link['object_type']} ${link['object_id']}`).toBe(true);
    }
    for (const link of read('evidence_links')) expect(evidence.has(link['evidence_id']!), link['evidence_id']).toBe(true);
    for (const action of read('actions')) {
      const target = action['source_id']!;
      expect([...Object.values(known)].some((set) => set.has(target)), `${action['action_id']} -> ${target}`).toBe(true);
    }
  });

  it('links a workstream to an institution only where the name is in the institutions list', () => {
    const listed = new Set(fromCsv(readFileSync(join(CSV_DIR, '..', 'stakeholders.csv'), 'utf8')).map((row) => row['institution']));
    const workstreams = read('workstreams');
    for (const w of workstreams) if (w['lead_institution']) expect(listed.has(w['lead_institution']), w['workstream_id']).toBe(true);
    expect(workstreams.filter((w) => w['lead_institution']).map((w) => `${w['workstream_id']} ${w['lead_institution']}`)).toEqual(['WS-RA1-01 BCC', 'WS-RA2-01 ARCA']);
    // A name that is not in the list is kept as text and logged, and no lookup is written for it.
    const log = read('_transformation_log');
    expect(log.some((line) => line['record'] === 'WS-RA3-01' && line['action'] === 'flagged' && line['detail']!.includes('not a name in the institutions list'))).toBe(true);
    const sql = readFileSync(SQL_FILE, 'utf8');
    expect(sql).not.toContain('where name = null');
    expect(sql).not.toContain("where name = 'MINAGRI / relevant fisheries services'");
  });

  it('invents no person: no row names an owner by email', () => {
    for (const file of ['workstreams', 'deliverables', 'activities', 'milestones', 'actions']) {
      for (const row of read(file)) expect(Object.keys(row)).not.toContain('owner_email');
    }
  });
});
