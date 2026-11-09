// Migration 0033: fixes from the security review of 9 Nov 2026 (decision 127, docs/09). Each
// fix has a case that passes and one that is refused.
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, databaseUrl } from '../../scripts/lib/db';
import { actAs, actAsServer, APPROVE, expectFailure, passGate, RETURN, submitDraft, withUsers } from './harness';

let client: pg.Client;
let ra1Milestone: string;
let programmeMilestone: string;
let supabase = false;

beforeAll(async () => {
  client = await connect(databaseUrl());
  const pick = async (sql: string) => (await client.query<{ id: string }>(sql)).rows[0]!.id;
  ra1Milestone = await pick("select milestone_id as id from milestones where reform_id = 'RA1' order by milestone_id limit 1");
  programmeMilestone = await pick("select milestone_id as id from milestones where scope = 'programme' order by milestone_id limit 1");
  supabase = ((await client.query("select 1 from pg_roles where rolname = 'supabase_auth_admin'")).rowCount ?? 0) > 0;
});
afterAll(async () => {
  await client?.end();
});

const myId = async () => (await client.query<{ id: string | null }>('select (me()).user_id as id')).rows[0]!.id;

describe('A1: only a session started by an emailed link counts (Supabase)', () => {
  it('a password session, or one that does not say how it started, is nobody', async (ctx) => {
    if (!supabase) ctx.skip();
    await withUsers(client, async (users) => {
      await actAs(client, users.contributor_ra1);
      expect(await myId()).toBe(users.contributor_ra1.userId);
      await actAs(client, users.programme_admin, { amr: [{ method: 'otp', timestamp: 1 }, { method: 'totp', timestamp: 2 }] });
      expect(await myId()).toBe(users.programme_admin.userId);

      await actAs(client, users.contributor_ra1, { amr: [{ method: 'password', timestamp: 1 }] });
      expect(await myId()).toBeNull();
      // Row-level security follows: such a session reads nothing.
      expect((await client.query('select 1 from milestones')).rowCount).toBe(0);
      await actAs(client, users.contributor_ra1, { amr: [] });
      expect(await myId()).toBeNull();
      await actAs(client, users.programme_admin, { amr: [{ method: 'password', timestamp: 1 }, { method: 'totp', timestamp: 2 }] });
      expect(await myId()).toBeNull();
    });
  });
});

describe('D1: a programme-wide item cannot be claimed by a reform team', () => {
  const reforms = async (row: unknown) => (await client.query<{ r: string[] }>('select payload_row_reforms($1::jsonb) as r', [JSON.stringify(row)])).rows[0]!.r;

  it('naming a reform in the update does not bring it into that reform', async () => {
    await withUsers(client, async (users) => {
      await actAsServer(client);
      const claim = { entity: 'milestone', op: 'update', id: programmeMilestone, fields: { scope: 'reform', reform_id: 'RA1', status: 'complete' } };
      expect(await reforms(claim)).toEqual([]);
      const ok = await client.query<{ submit: boolean; approve: boolean; admin: boolean }>(
        `select user_can_submit($1, 'milestone', '{}') as submit, user_can_approve_row($2, 'milestone', '{}') as approve,
                user_can_submit($3, 'milestone', '{}') as admin`,
        [users.contributor_ra1.userId, users.lead_ra1.userId, users.programme_admin.userId],
      );
      expect(ok.rows[0]).toEqual({ submit: false, approve: false, admin: true });
      // An item that has a reform, and a new item, are scoped as before.
      expect(await reforms({ entity: 'milestone', op: 'update', id: ra1Milestone, fields: {} })).toEqual(['RA1']);
      expect(await reforms({ entity: 'milestone', op: 'create', fields: { scope: 'reform', reform_id: 'RA2', name: 'x' } })).toEqual(['RA2']);
    });
  });
});

describe('D3: a RAG override needs its reason', () => {
  it('the database refuses an override with no reason and accepts one with it', async () => {
    await withUsers(client, async () => {
      await actAsServer(client);
      const blank = await expectFailure(client, "update reforms set rag_override = 'green', rag_override_reason = '  ' where reform_id = 'RA1'");
      expect(blank.message).toMatch(/reforms_rag_reason/);
      const none = await expectFailure(client, "update reforms set rag_override = 'red', rag_override_reason = null where reform_id = 'RA1'");
      expect(none.message).toMatch(/reforms_rag_reason/);
      await client.query("update reforms set rag_override = 'green', rag_override_reason = 'Minister confirmed in writing' where reform_id = 'RA1'");
      // The same rule is on workstreams and deliverables.
      const { rows } = await client.query<{ conname: string }>("select conname from pg_constraint where conname in ('workstreams_rag_reason', 'deliverables_rag_reason') order by 1");
      expect(rows.map((r) => r.conname)).toEqual(['deliverables_rag_reason', 'workstreams_rag_reason']);
    });
  });
});

describe('D4 and D8: indicator values', () => {
  it('a value cannot leave a closed period, and a programme total cannot be stored twice', async () => {
    await withUsers(client, async () => {
      await actAsServer(client);
      const { rows } = await client.query<{ value_id: string; indicator_code: string; period_end: string; snapshot_type: string | null }>(
        'select value_id, indicator_code, period_end::text, snapshot_type from indicator_values where reform_id is null limit 1',
      );
      const value = rows[0]!;
      // The same indicator, period and snapshot with no reform: refused.
      const duplicate = await expectFailure(
        client,
        'insert into indicator_values (indicator_code, period_end, snapshot_type, value) values ($1, $2::date, $3, 1)',
        [value.indicator_code, value.period_end, value.snapshot_type],
      );
      expect(duplicate.message).toMatch(/indicator_values_one_per_key|duplicate key/);

      await client.query(
        `insert into reporting_periods (period_end, frequency, is_locked) values ($1::date, 'monthly', true)
         on conflict (period_end) do update set is_locked = true`,
        [value.period_end],
      );
      const moved = await expectFailure(client, "update indicator_values set period_end = period_end + interval '1 month' where value_id = $1", [value.value_id]);
      expect(moved.message).toMatch(/^B12/);
      // Other changes are for the approval chain to judge; the trigger only stops the move.
      await client.query('update indicator_values set comment = comment where value_id = $1', [value.value_id]);
    });
  });
});

describe('D5: ID numbers never wrap', () => {
  it('pads within the range and stops with a clear message past it', async () => {
    await actAsServer(client);
    expect((await client.query("select padded_id_number('MS-', 7, 3) as id")).rows[0]).toEqual({ id: 'MS-007' });
    expect((await client.query("select padded_id_number('AN-', 9999, 4) as id")).rows[0]).toEqual({ id: 'AN-9999' });
    await client.query('begin');
    const error = await expectFailure(client, "select padded_id_number('MS-', 1000, 3)");
    await client.query('rollback');
    expect(error.message).toMatch(/^B01: no MS- numbers are left/);
  });
});

describe('D6 and D13: audit and search paths, from the catalogue', () => {
  it('every table a super administrator can write has an audit trigger', async () => {
    await actAsServer(client);
    const { rows } = await client.query<{ tablename: string }>(
      `select distinct p.tablename from pg_policies p
        where p.schemaname = 'public' and p.cmd in ('ALL', 'INSERT', 'UPDATE', 'DELETE')
          and p.tablename not in ('submissions', 'audit_log')
          and not exists (select 1 from pg_trigger t join pg_proc f on f.oid = t.tgfoid
                           where t.tgrelid = ('public.' || p.tablename)::regclass and f.proname = 'audit_row')
        order by 1`,
    );
    expect(rows.map((r) => r.tablename)).toEqual([]);
  });

  it('every security-definer function has a fixed search path that puts temporary objects last', async () => {
    await actAsServer(client);
    const { rows } = await client.query<{ name: string }>(
      `select p.oid::regprocedure::text as name from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and p.prosecdef
          and not coalesce(p.proconfig, '{}') @> array['search_path=public, pg_temp']
        order by 1`,
    );
    expect(rows.map((r) => r.name)).toEqual([]);
  });
});

describe('D9: what a sender may set on their own submission', () => {
  it('the date is always now, the form token is unique per sender, and bulk rows cannot be rewritten', async () => {
    await withUsers(client, async (users) => {
      await actAs(client, users.contributor_ra1);
      const row = JSON.stringify({ rows: [{ entity: 'milestone', op: 'update', id: ra1Milestone, fields: {} }] });
      const made = await client.query<{ submission_id: string; fresh: boolean }>(
        `insert into submissions (route, submitted_by, entity, payload, created_at, client_token)
         values ('web_form', $1, 'milestone', $2, '2020-01-01', 'token-0123456789abcdef')
         returning submission_id, created_at > now() - interval '1 minute' as fresh`,
        [users.contributor_ra1.userId, row],
      );
      expect(made.rows[0]!.fresh).toBe(true);
      const again = await expectFailure(
        client,
        "insert into submissions (route, submitted_by, entity, payload, client_token) values ('web_form', $1, 'milestone', $2, 'token-0123456789abcdef')",
        [users.contributor_ra1.userId, row],
      );
      expect(again.message).toMatch(/submissions_one_per_form/);
      const forOther = await expectFailure(
        client,
        "insert into submissions (route, submitted_by, entity, payload, on_behalf_of_person_id) values ('web_form', $1, 'milestone', $2, $3)",
        [users.contributor_ra1.userId, row, users.lead_ra1.personId],
      );
      expect(forOther.message).toMatch(/submissions_on_behalf_route|row-level security/);

      // A bulk upload (recorded by the server) cannot have its rows changed by its uploader.
      await actAsServer(client);
      const batch = await client.query<{ batch_id: string }>(
        "insert into upload_batches (file_name, file_path, file_sha256, file_bytes, uploaded_by) values ('a.xlsx', 'x/a.xlsx', repeat('a', 64), 10, $1) returning batch_id",
        [users.lead_ra1.userId],
      );
      const bulk = await client.query<{ submission_id: string }>(
        "insert into submissions (route, batch_id, submitted_by, payload) values ('bulk_upload', $1, $2, $3) returning submission_id",
        [batch.rows[0]!.batch_id, users.lead_ra1.userId, row],
      );
      await actAs(client, users.lead_ra1);
      const rewrite = await expectFailure(client, "update submissions set payload = '{\"rows\": []}' where submission_id = $1", [bulk.rows[0]!.submission_id]);
      expect(rewrite.message).toMatch(/^W09/);
    });
  });
});

describe('I1 and D10: a decision is tied to what the reviewer read', () => {
  it('approving or returning against an older gate run is refused; the current one works', async () => {
    await withUsers(client, async (users) => {
      const id = await submitDraft(client, users.contributor_ra1, [{ entity: 'milestone', op: 'update', id: ra1Milestone, fields: { next_action: 'Send the decree' } }]);
      const run = await passGate(client, id, users.contributor_ra1);
      await actAs(client, users.lead_ra1);
      const stale = '00000000-0000-4000-8000-000000000000';
      expect((await expectFailure(client, 'select approve_submission($1, null, false, $2)', [id, stale])).message).toMatch(/^W02/);
      expect((await expectFailure(client, 'select return_submission($1, $2, $3)', [id, 'Fix it', stale])).message).toMatch(/^W02/);
      const approved = await client.query<{ status: string }>('select * from approve_submission($1, null, false, $2)', [id, run]);
      expect(approved.rows[0]!.status).toBe('applied');
    });
  });

  it('a submission with no rows can be returned by nobody', async () => {
    await withUsers(client, async (users) => {
      const id = await submitDraft(client, users.contributor_ra1, []);
      await passGate(client, id, users.contributor_ra1);
      for (const key of ['viewer', 'counterpart_ra1', 'lead_ra1', 'programme_admin'] as const) {
        await actAs(client, users[key]);
        expect((await expectFailure(client, RETURN, [id, 'Nothing here'])).message, key).toMatch(/^W05/);
      }
      // The three-argument approval still works for callers that do not pass a run.
      await actAs(client, users.programme_admin);
      expect((await expectFailure(client, APPROVE, [id, null, false])).message).toMatch(/^W07/);
    });
  });
});

describe('D11: replaced evidence must be validated again', () => {
  it('a new file clears the validation; other changes keep it', async () => {
    await withUsers(client, async (users) => {
      await actAsServer(client);
      const { rows } = await client.query<{ evidence_id: string }>('select evidence_id from evidence_items order by evidence_id limit 1');
      const id = rows[0]!.evidence_id;
      await client.query("update evidence_items set validation_status = 'validated', validated_by = $2, validated_at = now() where evidence_id = $1", [id, users.merl.userId]);
      await client.query("update evidence_items set title = title || ' (final)' where evidence_id = $1", [id]);
      expect((await client.query('select validation_status from evidence_items where evidence_id = $1', [id])).rows[0]).toEqual({ validation_status: 'validated' });
      await client.query("update evidence_items set external_url = 'https://example.org/new.pdf' where evidence_id = $1", [id]);
      expect((await client.query('select validation_status, validated_by, validated_at from evidence_items where evidence_id = $1', [id])).rows[0]).toEqual({
        validation_status: 'pending',
        validated_by: null,
        validated_at: null,
      });
    });
  });
});

describe('I8: a date change keeps its reason when the words repeat', () => {
  it('logs the reason for each change', async () => {
    await withUsers(client, async () => {
      await actAsServer(client);
      const reasons = async () =>
        (await client.query<{ reason: string | null }>("select reason from schedule_changes where object_type = 'milestone' and object_id = $1 order by changed_at, to_date", [ra1Milestone])).rows.map((r) => r.reason);
      const before = (await reasons()).length;
      await client.query("update milestones set planned_date = planned_date + 10, date_change_reason = 'Minister unavailable' where milestone_id = $1", [ra1Milestone]);
      await client.query("update milestones set planned_date = planned_date + 10, date_change_reason = 'Minister unavailable' where milestone_id = $1", [ra1Milestone]);
      expect((await reasons()).slice(before)).toEqual(['Minister unavailable', 'Minister unavailable']);
    });
  });
});
