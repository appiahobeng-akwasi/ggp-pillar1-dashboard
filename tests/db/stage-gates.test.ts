// Stage gates (decision 109, migration 0027): the five checks for each stage record, and the
// latest go, hold or stop decision linked to it. Each check is turned from open to met in turn.
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, databaseUrl } from '../../scripts/lib/db';
import { actAsServer, inRollback } from './harness';

let client: pg.Client;
beforeAll(async () => {
  client = await connect(databaseUrl());
});
afterAll(async () => {
  await client.end();
});

type Gate = {
  check_evidence: boolean;
  check_risks: boolean;
  check_owners: boolean;
  check_next: boolean;
  check_decision: boolean;
  gate_decision_id: string | null;
  gate_decision_type: string | null;
};

describe('stage gates (decision 109)', () => {
  it('each check reads the records: evidence validated, risks reviewed, owners named, next stage named, decision recorded', async () => {
    await inRollback(client, async () => {
      await actAsServer(client);
      const stage = 'PT-019'; // RA3, technical design
      const gate = async () =>
        (
          await client.query<Gate>(
            'select check_evidence, check_risks, check_owners, check_next, check_decision, gate_decision_id, gate_decision_type from v_stage_gates where stage_record_id = $1',
            [stage],
          )
        ).rows[0]!;
      // A person of its own: a fresh database has none until users are added.
      const person = (await client.query<{ person_id: string }>("insert into people (full_name) values ('Gate test person') returning person_id")).rows[0]!.person_id;

      // Start from a known state: nothing linked, risks not reviewed, an owner missing, the next stage unnamed.
      await client.query("delete from evidence_links where object_type = 'reform_stage' and object_id = $1", [stage]);
      await client.query("update risks set review_date = null where risk_id in (select risk_id from risk_links where object_type = 'reform' and object_id = 'RA3')");
      await client.query("update milestones set owner_person_id = null where reform_id = 'RA3' and status not in ('complete', 'cancelled')");
      const next = (
        await client.query<{ id: string }>(
          `select s.stage_record_id as id from reform_stages s join pathway_stages ps on ps.code = s.stage
            where s.reform_id = 'RA3' and ps.sort_order > (select ps2.sort_order from reform_stages s2 join pathway_stages ps2 on ps2.code = s2.stage where s2.stage_record_id = $1)
            order by ps.sort_order limit 1`,
          [stage],
        )
      ).rows[0]!.id;
      await client.query('update reform_stages set responsible_person_id = null where stage_record_id = $1', [next]);
      expect(await gate()).toMatchObject({ check_evidence: false, check_risks: false, check_owners: false, check_next: false, check_decision: false });

      // Evidence: linked but pending is not enough; validated is.
      await client.query("insert into evidence_items (evidence_id, title, evidence_type) values ('EV-9901', 'Gate test minutes', 'meeting_minutes')");
      await client.query("insert into evidence_links (evidence_id, object_type, object_id) values ('EV-9901', 'reform_stage', $1)", [stage]);
      expect((await gate()).check_evidence).toBe(false);
      await client.query("update evidence_items set validation_status = 'validated' where evidence_id = 'EV-9901'");
      expect((await gate()).check_evidence).toBe(true);

      // Risks: every open risk on the reform has a review date still to come.
      await client.query(
        "update risks set review_date = current_date + 30 where risk_id in (select risk_id from risk_links where object_type = 'reform' and object_id = 'RA3')",
      );
      expect((await gate()).check_risks).toBe(true);

      // Owners: every open delivery item in the reform has a named person.
      for (const [table, where] of [
        ['workstreams', "reform_id = 'RA3'"],
        ['deliverables', "workstream_id in (select workstream_id from workstreams where reform_id = 'RA3')"],
        ['activities', "deliverable_id in (select deliverable_id from deliverables join workstreams using (workstream_id) where reform_id = 'RA3')"],
        ['milestones', "reform_id = 'RA3'"],
      ] as const) {
        await client.query(`update ${table} set owner_person_id = $1 where ${where}`, [person]);
      }
      expect((await gate()).check_owners).toBe(true);

      // The next stage has a responsible person.
      await client.query('update reform_stages set responsible_person_id = $1 where stage_record_id = $2', [person, next]);
      expect((await gate()).check_next).toBe(true);

      // Decision: an "adapt" decision is not a gate decision; hold, then go, and the latest counts.
      const decide = async (id: string, type: string, date: string) => {
        await client.query("insert into decisions (decision_id, decision_date, decision_type, summary) values ($1, $2, $3, 'Gate test decision')", [id, date, type]);
        await client.query("insert into decision_links (decision_id, object_type, object_id) values ($1, 'reform_stage', $2)", [id, stage]);
      };
      await decide('DC-991', 'adapt', '2026-10-01');
      expect((await gate()).check_decision).toBe(false);
      await decide('DC-992', 'pause', '2026-10-02');
      await decide('DC-993', 'continue', '2026-10-03');
      expect(await gate()).toMatchObject({ check_decision: true, gate_decision_id: 'DC-993', gate_decision_type: 'continue' });
      await client.query("update decisions set status = 'cancelled' where decision_id = 'DC-993'");
      expect(await gate()).toMatchObject({ gate_decision_id: 'DC-992', gate_decision_type: 'pause' });
    });
  });

  it('the last stage has no next stage to name', async () => {
    const { rows } = await client.query<{ check_next: boolean; next_stage_record_id: string | null }>(
      `select g.check_next, g.next_stage_record_id from v_stage_gates g join pathway_stages ps on ps.code = g.stage
        where ps.sort_order = (select max(sort_order) from pathway_stages)`,
    );
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) expect(row).toEqual({ check_next: true, next_stage_record_id: null });
  });
});
