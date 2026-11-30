// The pathway has seven stages (decision 184, migration 0047 and seed 0130): stage 8
// (institutionalised) is folded into stage 7, which is renamed "Implementation and
// institutionalisation". Each test puts an eighth stage back inside a rollback and merges it again.
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, databaseUrl } from '../../scripts/lib/db';
import { actAs, actAsServer, addDecision, addMilestone, count, inRollback, withUsers } from './harness';

let client: pg.Client;
beforeAll(async () => {
  client = await connect(databaseUrl());
});
afterAll(async () => {
  await client.end();
});

type Stage = { stage_record_id: string; stage: string; status: string; entry_date: string | null; exit_date: string | null; comments: string | null; validation_status: string };

const stageRecord = async (id: string) =>
  (
    await client.query<Stage>(
      'select stage_record_id, stage, status, entry_date::text, exit_date::text, comments, validation_status from reform_stages where stage_record_id = $1',
      [id],
    )
  ).rows[0];

// The eighth stage as it was before 0047, so a test can merge it again.
async function restoreEighthStage(): Promise<void> {
  await client.query("insert into pathway_stages (code, label_en, label_fr, sort_order) values ('institutionalised', 'Institutionalised', 'Institutionnalisée', 8)");
  await client.query("insert into lookup_values (list_name, code, label_en, label_fr, sort_order) values ('pathway_stage', 'institutionalised', 'Institutionalised', 'Institutionnalisée', 8)");
}

const merge = async () => (await client.query<{ n: number }>('select merge_institutionalised_stage() as n')).rows[0]!.n;

describe('the seven-stage pathway (decision 184)', () => {
  it('has seven stages after the seed, the seventh named in both languages, and seven records per reform', async () => {
    const { rows: stages } = await client.query<{ code: string; label_en: string; label_fr: string }>('select code, label_en, label_fr from pathway_stages order by sort_order');
    expect(stages.map((s) => s.code)).toEqual(['problem_identified', 'reform_agreed', 'technical_design', 'consultation', 'validation', 'approval', 'implementation']);
    expect(stages.at(-1)).toMatchObject({ label_en: 'Implementation and institutionalisation', label_fr: 'Mise en œuvre et institutionnalisation' });
    const { rows: lookup } = await client.query<{ code: string; label_fr: string }>("select code, label_fr from lookup_values where list_name = 'pathway_stage' order by sort_order");
    expect(lookup.map((l) => l.code)).toEqual(stages.map((s) => s.code));
    expect(lookup.at(-1)?.label_fr).toBe('Mise en œuvre et institutionnalisation');
    const { rows: perReform } = await client.query<{ reform_id: string; n: number }>('select reform_id, count(*)::int as n from reform_stages group by 1 order by 1');
    expect(perReform).toEqual([
      { reform_id: 'RA1', n: 7 },
      { reform_id: 'RA2', n: 7 },
      { reform_id: 'RA3', n: 7 },
    ]);
    // The seed's eighth records held nothing, so each was removed and recorded.
    const { rows: merges } = await client.query('select reform_id, kept_record_id, merged_record_id, how from stage_merges order by merge_id');
    expect(merges).toEqual([
      { reform_id: 'RA1', kept_record_id: 'PT-007', merged_record_id: 'PT-008', how: 'removed_untouched' },
      { reform_id: 'RA2', kept_record_id: 'PT-015', merged_record_id: 'PT-016', how: 'removed_untouched' },
      { reform_id: 'RA3', kept_record_id: 'PT-023', merged_record_id: 'PT-024', how: 'removed_untouched' },
    ]);
    expect(await count(client, "select 1 from milestones where pathway_stage = 'institutionalised'")).toBe(0);
  });

  it('keeps the earliest start, the latest completion, both notes and every link, and records what it merged', async () => {
    await inRollback(client, async () => {
      await actAsServer(client);
      await restoreEighthStage();

      // RA1: implementation finished, institutionalisation under way with a note, evidence, a decision and a milestone.
      await client.query("update reform_stages set status = 'complete', entry_date = '2026-08-01', exit_date = '2026-09-30', comments = 'Decree signed.' where stage_record_id = 'PT-007'");
      await client.query(
        "insert into reform_stages (stage_record_id, reform_id, stage, entry_date, status, comments) values ('PT-008', 'RA1', 'institutionalised', '2026-07-15', 'in_progress', 'Procedures drafted.')",
      );
      await client.query("insert into evidence_items (evidence_id, title, evidence_type) values ('EV-9911', 'Procedures manual', 'meeting_minutes')");
      await client.query("insert into evidence_links (evidence_id, object_type, object_id) values ('EV-9911', 'reform_stage', 'PT-008')");
      await addDecision(client, 'DC-991', ['RA1']);
      await client.query("insert into decision_links (decision_id, object_type, object_id) values ('DC-991', 'reform_stage', 'PT-008')");
      await addMilestone(client, 'MS-991', 'RA1', { pathway_stage: 'institutionalised' });

      // RA2: both finished: the merged stage is complete, ending at the later date.
      await client.query("update reform_stages set status = 'complete', entry_date = '2026-08-01', exit_date = '2026-09-30', validation_status = 'validated' where stage_record_id = 'PT-015'");
      await client.query(
        "insert into reform_stages (stage_record_id, reform_id, stage, entry_date, exit_date, status, validation_status) values ('PT-016', 'RA2', 'institutionalised', '2026-10-01', '2026-11-15', 'complete', 'validated')",
      );

      // RA3: no implementation record at all: the eighth is renamed.
      await client.query("delete from reform_stages where stage_record_id = 'PT-023'");
      await client.query("insert into reform_stages (stage_record_id, reform_id, stage, status) values ('PT-024', 'RA3', 'institutionalised', 'not_started')");

      expect(await merge()).toBe(3);

      const ra1 = await stageRecord('PT-007');
      expect(ra1).toMatchObject({ stage: 'implementation', status: 'in_progress', entry_date: '2026-07-15', exit_date: null });
      expect(ra1!.comments).toContain('Decree signed.');
      expect(ra1!.comments).toContain('Institutionalised (PT-008');
      expect(ra1!.comments).toContain('Procedures drafted.');
      expect(await stageRecord('PT-008')).toBeUndefined();
      expect(await count(client, "select 1 from evidence_links where evidence_id = 'EV-9911' and object_type = 'reform_stage' and object_id = 'PT-007'")).toBe(1);
      expect(await count(client, "select 1 from decision_links where decision_id = 'DC-991' and object_type = 'reform_stage' and object_id = 'PT-007'")).toBe(1);
      expect(await count(client, "select 1 from evidence_links where object_id = 'PT-008'")).toBe(0);
      expect((await client.query("select pathway_stage from milestones where milestone_id = 'MS-991'")).rows[0]?.pathway_stage).toBe('implementation');

      expect(await stageRecord('PT-015')).toMatchObject({ status: 'complete', entry_date: '2026-08-01', exit_date: '2026-11-15', validation_status: 'validated' });
      expect(await stageRecord('PT-024')).toMatchObject({ stage: 'implementation', status: 'not_started' });

      const { rows: log } = await client.query<{ reform_id: string; how: string; links_moved: number; merged_before: Stage; kept_before: Stage | null }>(
        "select reform_id, how, links_moved, merged_before, kept_before from stage_merges where merged_at = now() order by merge_id",
      );
      expect(log.map((l) => [l.reform_id, l.how, l.links_moved])).toEqual([
        ['RA1', 'combined', 2],
        ['RA2', 'combined', 0],
        ['RA3', 'renamed', 0],
      ]);
      expect(log[0]!.merged_before).toMatchObject({ stage_record_id: 'PT-008', entry_date: '2026-07-15', comments: 'Procedures drafted.' });
      expect(log[0]!.kept_before).toMatchObject({ stage_record_id: 'PT-007', exit_date: '2026-09-30' });
      expect(log[2]!.kept_before).toBeNull();

      // The eighth stage is gone from the lists, and a second run has nothing to do.
      expect(await count(client, "select 1 from pathway_stages where code = 'institutionalised'")).toBe(0);
      expect(await count(client, "select 1 from lookup_values where list_name = 'pathway_stage' and code = 'institutionalised'")).toBe(0);
      expect(await merge()).toBe(0);
    });
  });

  it('gives an untouched implementation record the content of the eighth', async () => {
    await inRollback(client, async () => {
      await actAsServer(client);
      await restoreEighthStage();
      await client.query(
        "insert into reform_stages (stage_record_id, reform_id, stage, entry_date, status, escalation_needed, escalation_to, comments) values ('PT-024', 'RA3', 'institutionalised', '2026-10-05', 'blocked', true, 'Minister', 'Waiting for the order.')",
      );
      expect(await merge()).toBe(1);
      expect(await stageRecord('PT-023')).toMatchObject({ stage: 'implementation', status: 'blocked', entry_date: '2026-10-05', comments: 'Waiting for the order.' });
      expect((await client.query("select escalation_needed, escalation_to from reform_stages where stage_record_id = 'PT-023'")).rows[0]).toEqual({ escalation_needed: true, escalation_to: 'Minister' });
      expect((await client.query("select how from stage_merges where merged_at = now()")).rows).toEqual([{ how: 'took_content' }]);
    });
  });

  it('shows the record of merges to administrators only', async () => {
    await withUsers(client, async (users) => {
      for (const key of ['super_admin', 'programme_admin'] as const) {
        await actAs(client, users[key]);
        expect(await count(client, 'select 1 from stage_merges'), key).toBe(3);
      }
      for (const key of ['lead_ra1', 'contributor_ra1', 'merl', 'viewer', 'counterpart_ra1'] as const) {
        await actAs(client, users[key]);
        expect(await count(client, 'select 1 from stage_merges'), key).toBe(0);
      }
      // Nobody writes to it, and nobody signed in can run the merge.
      await actAs(client, users.super_admin);
      await client.query('savepoint w');
      await expect(client.query("insert into stage_merges (reform_id, kept_record_id, merged_record_id, how, merged_before, kept_after) values ('RA1', 'PT-001', 'PT-002', 'renamed', '{}', '{}')")).rejects.toThrow();
      await client.query('rollback to savepoint w');
      await expect(client.query('select merge_institutionalised_stage()')).rejects.toThrow(/permission denied/);
      await client.query('rollback to savepoint w');
    });
  });
});
