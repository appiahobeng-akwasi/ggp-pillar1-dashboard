// Smoke test: after `npm run db:reset`, the schema and seed are loaded as
// documented in docs/06_SOURCE_DATA_REVIEW.md section 3.
// Connects as the database owner, so row-level security does not apply here;
// RLS is tested per role in tests/rls (step 2).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { applyPending, connect, databaseUrl, ROOT, sqlFiles } from '../../scripts/lib/db';

let client: pg.Client;

beforeAll(async () => {
  client = await connect(databaseUrl());
});

afterAll(async () => {
  await client?.end();
});

async function count(sql: string): Promise<number> {
  const { rows } = await client.query<{ n: string }>(sql);
  return Number(rows[0]?.n);
}

describe('seed', () => {
  it('v_reform_summary returns RA1, RA2 and RA3', async () => {
    const { rows } = await client.query<{ reform_id: string }>('select reform_id from v_reform_summary order by reform_id');
    expect(rows.map((r) => r.reform_id)).toEqual(['RA1', 'RA2', 'RA3']);
  });

  // Reference data from docs/06 section 3 (seed 0100), and the reform records of the revised
  // scope of 18 Nov 2026 (seed 0120, decision 138), which replace the earlier ones: the files
  // in seed/revised_2026_11 hold the same rows. The revised scope has no adaptation, readiness
  // assessment, who-does-what row or month-end snapshot yet.
  it.each([
    ['reforms', 3],
    ['workstreams', 6],
    ['deliverables', 11],
    ['activities', 14],
    ['reform_stages', 21], // seven stages per reform (decision 184)
    ['milestones', 14],
    ['risks', 5],
    ['risk_links', 5],
    ['decisions', 3],
    ['decision_links', 3],
    ['actions', 7],
    ['adaptations', 0],
    ['adaptation_links', 0],
    ['evidence_items', 9],
    ['evidence_links', 54],
    ['indicators', 21],
    ['indicator_values', 13],
    ['indicator_reform_links', 0],
    ['disaggregation_facts', 37],
    ['readiness_assessments', 0],
    ['governance_raci', 0],
    ['institutions', 19],
    ['learning_log', 7],
    ['reform_status_snapshots', 0],
    ['publications', 1],
    ['dq_rulesets', 8],
    ['reporting_periods', 1],
  ])('%s has %i rows', async (table, expected) => {
    expect(await count(`select count(*) as n from ${table}`)).toBe(expected);
  });

  it('gives every reform its chain: workstreams, deliverables under them, activities and milestones under those', async () => {
    const { rows } = await client.query<{ reform_id: string; workstreams: number; deliverables: number; activities: number; milestones: number }>(
      `select r.reform_id,
              (select count(*)::int from workstreams w where w.reform_id = r.reform_id) as workstreams,
              (select count(*)::int from deliverables d join workstreams w using (workstream_id) where w.reform_id = r.reform_id) as deliverables,
              (select count(*)::int from activities a join deliverables d using (deliverable_id) join workstreams w using (workstream_id) where w.reform_id = r.reform_id) as activities,
              (select count(*)::int from milestones m where m.reform_id = r.reform_id) as milestones
         from reforms r order by r.reform_id`,
    );
    expect(rows).toEqual([
      { reform_id: 'RA1', workstreams: 1, deliverables: 3, activities: 4, milestones: 4 },
      { reform_id: 'RA2', workstreams: 1, deliverables: 3, activities: 4, milestones: 4 },
      { reform_id: 'RA3', workstreams: 4, deliverables: 5, activities: 6, milestones: 6 },
    ]);
    // Every milestone sits under a deliverable of its own reform.
    expect(
      await count(
        `select count(*) as n from milestones m left join deliverables d using (deliverable_id) left join workstreams w using (workstream_id)
          where w.reform_id is distinct from m.reform_id`,
      ),
    ).toBe(0);
  });

  it('has no programme-wide milestone in the revised scope, and none filed under a reform by mistake', async () => {
    expect(await count("select count(*) as n from milestones where scope = 'programme'")).toBe(0);
    expect(await count("select count(*) as n from milestones where scope = 'reform' and reform_id is null")).toBe(0);
  });

  it('names no person as owner: the revised workbook gives institutions only (open question 48)', async () => {
    for (const table of ['workstreams', 'deliverables', 'activities', 'milestones']) {
      expect(await count(`select count(*) as n from ${table} where owner_person_id is not null`), table).toBe(0);
    }
    expect(await count('select count(*) as n from workstreams where owner_institution is not null')).toBe(3);
  });

  it('loads all evidence as pending, because no files exist yet', async () => {
    expect(await count("select count(*) as n from evidence_items where validation_status <> 'pending'")).toBe(0);
  });

  it('dates every revised record 18 Nov 2026, the day the workbook was issued, so it goes stale 30 days later (correct, not a bug)', async () => {
    for (const table of ['workstreams', 'deliverables', 'activities', 'milestones', 'reform_stages', 'risks']) {
      expect(await count(`select count(*) as n from ${table} where (last_confirmed_at at time zone 'UTC')::date is distinct from date '2026-11-18'`), table).toBe(0);
    }
  });

  it('has the one reporting period locked', async () => {
    expect(await count('select count(*) as n from reporting_periods where is_locked')).toBe(1);
  });

  it('stores the rule set in rules/dq_rules.v1.json (1.6.1) as current, after 1.0.0 to 1.6.0', async () => {
    const { rows } = await client.query<{ ruleset_version: string; rules: unknown }>(
      'select ruleset_version, rules from dq_rulesets where is_current',
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]?.ruleset_version).toBe('1.6.1');
    const fromFile: unknown = JSON.parse(readFileSync(join(ROOT, 'rules/dq_rules.v1.json'), 'utf8'));
    expect(rows[0]?.rules).toEqual(fromFile);
    // Every earlier version is kept, so a run made under one can still be read against its rules.
    const all = await client.query<{ ruleset_version: string }>('select ruleset_version from dq_rulesets order by ruleset_version');
    expect(all.rows.map((r) => r.ruleset_version)).toEqual(['1.0.0', '1.1.0', '1.2.0', '1.3.0', '1.4.0', '1.5.0', '1.6.0', '1.6.1']);
  });
});

describe('schema', () => {
  it('has row-level security on every table in public (CLAUDE.md rule 1)', async () => {
    const { rows } = await client.query<{ table_name: string }>(`
      select c.relname as table_name
        from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity
       order by 1`);
    expect(rows.map((r) => r.table_name)).toEqual([]);
  });

  it('recorded every migration and seed file with its checksum', async () => {
    const { rows } = await client.query<{ file_name: string; checksum_sha256: string }>(
      'select file_name, checksum_sha256 from app_meta.schema_files order by file_name',
    );
    const expected = sqlFiles()
      .map((f) => ({ file_name: f.name, checksum_sha256: f.checksum }))
      .sort((a, b) => a.file_name.localeCompare(b.file_name));
    expect(rows).toEqual(expected);
  });
});

describe('db:migrate', () => {
  it('has nothing to apply on a freshly reset database', async () => {
    expect(await applyPending(client)).toEqual([]);
  });

  it('refuses to run when an applied file has been edited (forward-only)', async () => {
    await client.query('begin');
    try {
      await client.query("update app_meta.schema_files set checksum_sha256 = 'edited' where file_name like '0001_%'");
      await expect(applyPending(client)).rejects.toThrow(/changed after they were applied: 0001_core_schema\.sql/);
    } finally {
      await client.query('rollback');
    }
  });
});
