// The Portfolio, Risk, MERL and Governance views (decisions 58 to 60): the proposed readiness
// score, and who can read what each view shows. Rolled back.
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, databaseUrl } from '../../scripts/lib/db';
import { actAs, actAsServer, count, inRollback, withUsers } from './harness';

let client: pg.Client;

beforeAll(async () => {
  client = await connect(databaseUrl());
});

afterAll(async () => {
  await client?.end();
});

/** Three assessments dated far ahead, so they are the latest whatever the programme holds, and an older one for RA1. */
async function addAssessments(): Promise<void> {
  await actAsServer(client);
  await client.query(
    `insert into readiness_assessments (readiness_id, reform_id, political_commitment, institutional_ownership, technical_readiness, financial_readiness,
                                        stakeholder_alignment, implementation_capacity, overall_score_source, assessment_date, assessor) values
       ('RD-800', 'RA1', 'low', 'low', 'low', 'low', 'low', 'low', 40, '2031-01-31', 'Test assessor'),
       ('RD-801', 'RA1', 'high', 'high', 'medium', 'medium', 'medium', 'medium', 72, '2031-03-31', 'Test assessor'),
       ('RD-802', 'RA2', 'high', 'high', 'medium', 'medium', 'medium', 'medium', 68, '2031-03-31', 'Test assessor'),
       ('RD-803', 'RA3', 'high', 'medium', 'medium', 'low', 'medium', 'medium', 64, '2031-03-31', 'Test assessor')`,
  );
}

const score = async (...ratings: (string | null)[]) => (await client.query<{ s: number | null }>('select readiness_score_v1(variadic $1::text[]) as s', [ratings])).rows[0]!.s;

describe('readiness score, proposed method v1 (docs/02)', () => {
  it('High 3, Medium 2, Low 1; the sum over 18, times 100, rounded', async () => {
    expect(await score('high', 'high', 'high', 'high', 'high', 'high')).toBe(100);
    expect(await score('low', 'low', 'low', 'low', 'low', 'low')).toBe(33);
    expect(await score('high', 'high', 'medium', 'medium', 'medium', 'medium')).toBe(78);
  });

  it('no score unless all six are rated with a known value', async () => {
    expect(await score('high', 'high', 'medium', 'medium', 'medium', null)).toBeNull();
    expect(await score('high', 'high', 'medium', 'medium', 'medium', 'excellent')).toBeNull();
    expect(await score('high', 'high', 'medium')).toBeNull();
  });

  it('each assessment gets a score, one latest row per reform, the source score kept apart', async () => {
    await inRollback(client, async () => {
      await addAssessments();
      const { rows } = await client.query<{ reform_id: string; readiness_id: string; score_proposed: number; overall_score_source: string }>(
        'select reform_id, readiness_id, score_proposed, overall_score_source from v_readiness where is_latest order by reform_id',
      );
      expect(rows.map((r) => r.reform_id)).toEqual(['RA1', 'RA2', 'RA3']);
      // RA1 has an older assessment too: only the later one is the latest.
      expect(rows.map((r) => r.readiness_id)).toEqual(['RD-801', 'RD-802', 'RD-803']);
      expect(rows.map((r) => r.score_proposed)).toEqual([78, 78, 67]);
      expect(rows.map((r) => r.overall_score_source)).toEqual(['72', '68', '64']);
    });
  });
});

describe('what each role reads in the four views (spec 01 section 3)', () => {
  const TABLES = ['v_readiness', 'risks', 'decisions', 'adaptations', 'governance_raci', 'indicators', 'indicator_values', 'learning_log', 'disaggregation_facts'];

  it('internal users read them all', async () => {
    await withUsers(client, async (users) => {
      // A row of the test's own in each, so "reads them" never passes or fails on what the programme holds.
      await addAssessments();
      await client.query("insert into adaptations (adaptation_id, trigger_event, change_requested) values ('AD-801', 'Test trigger', 'Test change')");
      await client.query("insert into governance_raci (raci_id, reform_id, activity) values ('T-1', 'RA1', 'Test activity')");
      for (const key of ['viewer', 'contributor_ra1', 'lead_ra1', 'merl'] as const) {
        await actAs(client, users[key]);
        for (const table of TABLES) expect(await count(client, `select 1 from ${table}`), `${key} ${table}`).toBeGreaterThan(0);
      }
    });
  });

  it('counterparts read none of them, only their reforms and stages', async () => {
    await withUsers(client, async (users) => {
      await actAs(client, users.counterpart_ra1);
      for (const table of TABLES) expect(await count(client, `select 1 from ${table}`), table).toBe(0);
      expect((await client.query<{ reform_id: string }>('select reform_id from reforms')).rows.map((r) => r.reform_id)).toEqual(['RA1']);
      expect(await count(client, "select 1 from reform_stages where reform_id <> 'RA1'")).toBe(0);
      expect(await count(client, "select 1 from reform_stages where reform_id = 'RA1'")).toBeGreaterThan(0);
    });
  });
});
