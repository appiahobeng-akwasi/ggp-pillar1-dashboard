// Reform instruments and institutional owners (migration 0036; decisions 142 and 143): the kind
// of instrument, the stage worked out from an instrument's milestones, the institution each
// delivery item shows, who may read v_instruments, and the two new fields changed only through a
// submission and approval. Every test adds its own records and is rolled back.
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, databaseUrl } from '../../scripts/lib/db';
import { actAs, actAsServer, addActivity, addDeliverable, addMilestone, addWorkstream, APPROVE, count, expectFailure, inRollback, propose, type UserKey, withUsers } from './harness';
import { INSTRUMENT_TYPES } from '../dq/instrument-fields.test';

let client: pg.Client;

beforeAll(async () => {
  client = await connect(databaseUrl());
});

afterAll(async () => {
  await client?.end();
});

const STAGES = ['problem_identified', 'reform_agreed', 'technical_design', 'consultation', 'validation', 'approval', 'implementation', 'institutionalised'];
const WS = 'WS-RA1-80';
const DL = 'DL-RA1-800';

type InstrumentRow = {
  stage_states: string[];
  stage: string | null;
  stage_state: string | null;
  stage_number: number | null;
  milestones_total: number;
  milestones_complete: number;
  next_milestone_id: string | null;
  next_milestone_name: string | null;
  next_milestone_date: string | null;
  next_milestone_stage: string | null;
};

/** A test workstream and instrument in RA1, with nothing under them. */
async function addInstrument(fields: Record<string, unknown> = {}, workstream: Record<string, unknown> = {}): Promise<void> {
  await addWorkstream(client, WS, 'RA1', workstream);
  await addDeliverable(client, DL, WS, fields);
}

/** Milestones MS-800 upwards on the test instrument, as [stage, status] or [stage, status, fields]. */
async function addStageMilestones(...milestones: [string | null, string, Record<string, unknown>?][]): Promise<void> {
  for (const [i, [stage, status, fields]] of milestones.entries()) {
    await addMilestone(client, `MS-${800 + i}`, 'RA1', {
      deliverable_id: DL,
      pathway_stage: stage,
      status,
      planned_date: '2027-01-31',
      ...(status === 'complete' ? { actual_date: '2026-10-01' } : {}),
      ...fields,
    });
  }
}

async function instrument(id = DL): Promise<InstrumentRow> {
  const { rows } = await client.query<InstrumentRow>(
    `select stage_states, stage, stage_state, stage_number, milestones_total, milestones_complete,
            next_milestone_id, next_milestone_name, next_milestone_date::text, next_milestone_stage
       from v_instruments where deliverable_id = $1`,
    [id],
  );
  expect(rows).toHaveLength(1);
  return rows[0]!;
}

/** The state of one stage of the test instrument. */
const stateOf = (row: InstrumentRow, stage: string) => row.stage_states[STAGES.indexOf(stage)];

describe('the kind of instrument', () => {
  it('the list holds the twelve kinds in order, in English and French, and matches the CHECK on deliverables', async () => {
    const { rows } = await client.query<{ code: string; label_en: string; label_fr: string }>(
      "select code, label_en, label_fr from lookup_values where list_name = 'instrument_type' and is_active order by sort_order",
    );
    expect(rows.map((r) => r.code)).toEqual(INSTRUMENT_TYPES);
    expect(rows.find((r) => r.code === 'ministerial_order')).toEqual({ code: 'ministerial_order', label_en: 'Ministerial order', label_fr: 'Arrêté ministériel' });
    expect(rows.find((r) => r.code === 'mou')).toEqual({ code: 'mou', label_en: 'Memorandum of understanding', label_fr: "Protocole d'accord" });
    expect(rows.every((r) => r.label_en.trim() !== '' && r.label_fr.trim() !== '')).toBe(true);
    const check = await client.query<{ def: string }>(
      "select pg_get_constraintdef(oid) as def from pg_constraint where conrelid = 'deliverables'::regclass and conname = 'deliverables_instrument_type_check'",
    );
    expect([...check.rows[0]!.def.matchAll(/'([^']+)'/g)].map((m) => m[1]).sort()).toEqual([...INSTRUMENT_TYPES].sort());
  });

  it('the seed names no kind of instrument: the source gives none (CLAUDE.md rule 11)', async () => {
    expect(await count(client, 'select 1 from deliverables where not is_sample and deliverable_id !~ $1 and instrument_type is not null', ['^DL-RA[0-9]-[89]'])).toBe(0);
  });
});

describe('the state of one stage (decision 142)', () => {
  const state = async (total: number | null, complete: number, started: number) =>
    (await client.query<{ s: string }>('select instrument_stage_state($1, $2, $3) as s', [total, complete, started])).rows[0]!.s;

  it('none, planned, current, done', async () => {
    expect(await state(0, 0, 0)).toBe('none');
    expect(await state(null, 0, 0)).toBe('none');
    expect(await state(2, 0, 0)).toBe('planned');
    expect(await state(2, 0, 1)).toBe('current');
    expect(await state(2, 1, 1)).toBe('current');
    expect(await state(2, 2, 2)).toBe('done');
    expect(await state(1, 1, 1)).toBe('done');
  });
});

describe("an instrument's stage, from its own milestones", () => {
  it('no milestone: every stage is none, there is no headline stage and no next milestone', async () => {
    await inRollback(client, async () => {
      await addInstrument();
      const row = await instrument();
      expect(row.stage_states).toEqual(Array.from({ length: 8 }, () => 'none'));
      expect(row).toMatchObject({ stage: null, stage_state: null, stage_number: null, milestones_total: 0, milestones_complete: 0, next_milestone_id: null, next_milestone_date: null });
    });
  });

  it('planned: milestones at the stage, none complete and all not started', async () => {
    await inRollback(client, async () => {
      await addInstrument();
      await addStageMilestones(['consultation', 'not_started'], ['consultation', 'not_started']);
      const row = await instrument();
      expect(stateOf(row, 'consultation')).toBe('planned');
      expect(row.stage_states.filter((s) => s !== 'none')).toEqual(['planned']);
      // Planned work is not a stage reached: the instrument has not started.
      expect(row).toMatchObject({ stage: null, stage_state: null, stage_number: null });
    });
  });

  it.each(['on_track', 'at_risk', 'delayed', 'blocked'])('current: a milestone at the stage is %s', async (status) => {
    await inRollback(client, async () => {
      await addInstrument();
      await addStageMilestones(['technical_design', status], ['technical_design', 'not_started']);
      const row = await instrument();
      expect(stateOf(row, 'technical_design')).toBe('current');
      expect(row).toMatchObject({ stage: 'technical_design', stage_state: 'current', stage_number: 3 });
    });
  });

  it('current: one milestone at the stage is complete and another has not started', async () => {
    await inRollback(client, async () => {
      await addInstrument();
      await addStageMilestones(['validation', 'complete'], ['validation', 'not_started']);
      const row = await instrument();
      expect(stateOf(row, 'validation')).toBe('current');
      expect(row).toMatchObject({ stage: 'validation', stage_state: 'current', stage_number: 5 });
    });
  });

  it('done: every milestone at the stage is complete', async () => {
    await inRollback(client, async () => {
      await addInstrument();
      await addStageMilestones(['reform_agreed', 'complete'], ['reform_agreed', 'complete']);
      const row = await instrument();
      expect(stateOf(row, 'reform_agreed')).toBe('done');
      expect(row).toMatchObject({ stage: 'reform_agreed', stage_state: 'reached', stage_number: 2, milestones_total: 2, milestones_complete: 2 });
    });
  });

  it('cancelled and archived milestones are ignored, in the stage and in the counts', async () => {
    await inRollback(client, async () => {
      await addInstrument();
      await addStageMilestones(
        ['consultation', 'cancelled'],
        ['validation', 'complete'],
        ['validation', 'cancelled'],
        ['approval', 'on_track', { archived_at: '2026-11-01T00:00:00Z' }],
      );
      const row = await instrument();
      // A cancelled milestone alone leaves the stage with none; beside a complete one the stage is done.
      expect(stateOf(row, 'consultation')).toBe('none');
      expect(stateOf(row, 'validation')).toBe('done');
      expect(stateOf(row, 'approval')).toBe('none');
      expect(row).toMatchObject({ stage: 'validation', stage_state: 'reached', milestones_total: 1, milestones_complete: 1, next_milestone_id: null });
    });
  });

  it('a milestone with no pathway stage counts as a milestone but belongs to no stage', async () => {
    await inRollback(client, async () => {
      await addInstrument();
      await addStageMilestones([null, 'on_track']);
      const row = await instrument();
      expect(row.stage_states).toEqual(Array.from({ length: 8 }, () => 'none'));
      expect(row).toMatchObject({ stage: null, milestones_total: 1, milestones_complete: 0, next_milestone_id: 'MS-800', next_milestone_stage: null });
    });
  });

  it('the eight states come in pathway order', async () => {
    await inRollback(client, async () => {
      await addInstrument();
      await addStageMilestones(['institutionalised', 'not_started'], ['problem_identified', 'complete'], ['technical_design', 'on_track']);
      expect((await instrument()).stage_states).toEqual(['done', 'none', 'current', 'none', 'none', 'none', 'none', 'planned']);
      const order = await client.query<{ code: string }>('select code from pathway_stages order by sort_order');
      expect(order.rows.map((r) => r.code)).toEqual(STAGES);
    });
  });

  it('headline: a stage under way beats a stage that is done, even a later one', async () => {
    await inRollback(client, async () => {
      await addInstrument();
      await addStageMilestones(['approval', 'complete'], ['consultation', 'delayed']);
      expect(await instrument()).toMatchObject({ stage: 'consultation', stage_state: 'current', stage_number: 4 });
    });
  });

  it('headline: of two stages under way, the furthest', async () => {
    await inRollback(client, async () => {
      await addInstrument();
      await addStageMilestones(['technical_design', 'on_track'], ['validation', 'at_risk'], ['implementation', 'not_started']);
      expect(await instrument()).toMatchObject({ stage: 'validation', stage_state: 'current', stage_number: 5 });
    });
  });

  it('headline: with no stage under way, the furthest stage that is done', async () => {
    await inRollback(client, async () => {
      await addInstrument();
      await addStageMilestones(['problem_identified', 'complete'], ['reform_agreed', 'complete'], ['validation', 'not_started']);
      expect(await instrument()).toMatchObject({ stage: 'reform_agreed', stage_state: 'reached', stage_number: 2 });
    });
  });

  it('the next milestone is the open one planned soonest; undated ones come last, then by ID', async () => {
    await inRollback(client, async () => {
      await addInstrument();
      await addStageMilestones(
        ['technical_design', 'on_track', { planned_date: null }],
        ['reform_agreed', 'complete', { planned_date: '2026-08-31' }],
        ['validation', 'not_started', { planned_date: '2027-02-28' }],
        ['consultation', 'not_started', { planned_date: '2027-01-15', name: 'Consultation held' }],
        ['consultation', 'cancelled', { planned_date: '2026-12-01' }],
        ['consultation', 'not_started', { planned_date: '2027-01-15' }],
      );
      expect(await instrument()).toMatchObject({ next_milestone_id: 'MS-803', next_milestone_name: 'Consultation held', next_milestone_date: '2027-01-15', next_milestone_stage: 'consultation' });
      // With only an undated milestone left open, that one is next, with no date.
      await client.query("update milestones set status = 'complete', actual_date = '2026-11-01' where milestone_id in ('MS-802', 'MS-803', 'MS-805')");
      expect(await instrument()).toMatchObject({ next_milestone_id: 'MS-800', next_milestone_date: null, next_milestone_stage: 'technical_design' });
    });
  });

  it('an archived instrument is not listed; another instrument\'s milestones do not count', async () => {
    await inRollback(client, async () => {
      await addInstrument();
      await addDeliverable(client, 'DL-RA1-801', WS);
      await addStageMilestones(['consultation', 'on_track']);
      expect((await instrument('DL-RA1-801')).stage_states).toEqual(Array.from({ length: 8 }, () => 'none'));
      await client.query('update deliverables set archived_at = now() where deliverable_id = $1', [DL]);
      expect(await count(client, 'select 1 from v_instruments where deliverable_id = $1', [DL])).toBe(0);
    });
  });

  it('the figures can be reproduced from the records: every instrument of the programme agrees with a count of its milestones', async () => {
    const { rows } = await client.query<{ deliverable_id: string; stage_states: string[]; milestones_total: number; milestones_complete: number }>(
      'select deliverable_id, stage_states, milestones_total, milestones_complete from v_instruments',
    );
    expect(rows.length).toBeGreaterThan(0);
    const milestones = await client.query<{ deliverable_id: string; pathway_stage: string | null; status: string }>(
      "select deliverable_id, pathway_stage, status from milestones where deliverable_id is not null and status <> 'cancelled' and archived_at is null",
    );
    for (const row of rows) {
      const own = milestones.rows.filter((m) => m.deliverable_id === row.deliverable_id);
      expect(row.milestones_total, row.deliverable_id).toBe(own.length);
      expect(row.milestones_complete, row.deliverable_id).toBe(own.filter((m) => m.status === 'complete').length);
      const expected = STAGES.map((stage) => {
        const at = own.filter((m) => m.pathway_stage === stage);
        if (at.length === 0) return 'none';
        if (at.every((m) => m.status === 'complete')) return 'done';
        return at.some((m) => m.status !== 'not_started') ? 'current' : 'planned';
      });
      expect(row.stage_states, row.deliverable_id).toEqual(expected);
    }
  });
});

describe('the institution a delivery item shows (decision 143)', () => {
  const shown = async (type: string, id: string) =>
    (await client.query<{ owner_institution: string | null; institution: string | null; institution_from: string | null }>(
      'select owner_institution, institution, institution_from from v_delivery_flags where object_type = $1 and object_id = $2',
      [type, id],
    )).rows[0];

  it('its own; else its instrument\'s; else its workstream\'s', async () => {
    await inRollback(client, async () => {
      await addWorkstream(client, WS, 'RA1', { owner_institution: 'Test ministry' });
      await addDeliverable(client, DL, WS, { owner_institution: 'Test regulator' });
      await addDeliverable(client, 'DL-RA1-801', WS);
      await addActivity(client, 'AC-RA1-8000', DL, { owner_institution: 'Test agency' });
      await addActivity(client, 'AC-RA1-8001', DL);
      await addActivity(client, 'AC-RA1-8002', 'DL-RA1-801');
      await addMilestone(client, 'MS-800', 'RA1', { deliverable_id: DL, owner_institution: 'Test bureau' });
      await addMilestone(client, 'MS-801', 'RA1', { deliverable_id: DL });
      await addMilestone(client, 'MS-802', 'RA1', { deliverable_id: 'DL-RA1-801' });

      expect(await shown('workstream', WS)).toEqual({ owner_institution: 'Test ministry', institution: 'Test ministry', institution_from: 'own' });
      expect(await shown('deliverable', DL)).toEqual({ owner_institution: 'Test regulator', institution: 'Test regulator', institution_from: 'own' });
      expect(await shown('deliverable', 'DL-RA1-801')).toEqual({ owner_institution: null, institution: 'Test ministry', institution_from: 'workstream' });
      expect(await shown('activity', 'AC-RA1-8000')).toEqual({ owner_institution: 'Test agency', institution: 'Test agency', institution_from: 'own' });
      expect(await shown('activity', 'AC-RA1-8001')).toEqual({ owner_institution: null, institution: 'Test regulator', institution_from: 'deliverable' });
      expect(await shown('activity', 'AC-RA1-8002')).toEqual({ owner_institution: null, institution: 'Test ministry', institution_from: 'workstream' });
      expect(await shown('milestone', 'MS-800')).toEqual({ owner_institution: 'Test bureau', institution: 'Test bureau', institution_from: 'own' });
      expect(await shown('milestone', 'MS-801')).toEqual({ owner_institution: null, institution: 'Test regulator', institution_from: 'deliverable' });
      expect(await shown('milestone', 'MS-802')).toEqual({ owner_institution: null, institution: 'Test ministry', institution_from: 'workstream' });

      // v_instruments says the same of the two instruments.
      const { rows } = await client.query('select deliverable_id, institution, institution_from from v_instruments where workstream_id = $1 order by deliverable_id', [WS]);
      expect(rows).toEqual([
        { deliverable_id: DL, institution: 'Test regulator', institution_from: 'own' },
        { deliverable_id: 'DL-RA1-801', institution: 'Test ministry', institution_from: 'workstream' },
      ]);
    });
  });

  it('none anywhere up the chain: no institution is shown, and none is made up', async () => {
    await inRollback(client, async () => {
      await addInstrument();
      await addActivity(client, 'AC-RA1-8000', DL);
      await addMilestone(client, 'MS-800', 'RA1', { deliverable_id: DL });
      for (const [type, id] of [['workstream', WS], ['deliverable', DL], ['activity', 'AC-RA1-8000'], ['milestone', 'MS-800']] as const) {
        expect(await shown(type, id), id).toEqual({ owner_institution: null, institution: null, institution_from: null });
      }
    });
  });

  it('a milestone under no instrument has only its own: the reform names no institution', async () => {
    await inRollback(client, async () => {
      await addWorkstream(client, WS, 'RA1', { owner_institution: 'Test ministry' });
      await addMilestone(client, 'MS-800', 'RA1');
      await addMilestone(client, 'MS-801', 'RA1', { owner_institution: 'Test bureau' });
      await addMilestone(client, 'MS-802', null, { owner_institution: 'Test secretariat' });
      expect(await shown('milestone', 'MS-800')).toEqual({ owner_institution: null, institution: null, institution_from: null });
      expect(await shown('milestone', 'MS-801')).toEqual({ owner_institution: 'Test bureau', institution: 'Test bureau', institution_from: 'own' });
      expect(await shown('milestone', 'MS-802')).toEqual({ owner_institution: 'Test secretariat', institution: 'Test secretariat', institution_from: 'own' });
    });
  });

  it('a blank institution counts as none, and spaces around a name are left out', async () => {
    await inRollback(client, async () => {
      await addWorkstream(client, WS, 'RA1', { owner_institution: '  Test ministry ' });
      await addDeliverable(client, DL, WS, { owner_institution: '   ' });
      expect(await shown('workstream', WS)).toMatchObject({ owner_institution: 'Test ministry', institution: 'Test ministry' });
      expect(await shown('deliverable', DL)).toEqual({ owner_institution: null, institution: 'Test ministry', institution_from: 'workstream' });
    });
  });

  it("the milestone's older owner text is not the institution", async () => {
    await inRollback(client, async () => {
      await addMilestone(client, 'MS-800', 'RA1', { owner_text: 'MINAGRI / TBI' });
      expect(await shown('milestone', 'MS-800')).toEqual({ owner_institution: null, institution: null, institution_from: null });
    });
  });

  it('the views still give one row per item, and the views built on them still answer', async () => {
    await inRollback(client, async () => {
      await addInstrument();
      await addMilestone(client, 'MS-800', 'RA1', { deliverable_id: DL });
      const tables = await client.query<{ n: number }>(
        `select (select count(*) from workstreams where archived_at is null)::int + (select count(*) from deliverables where archived_at is null)::int
              + (select count(*) from activities where archived_at is null)::int + (select count(*) from milestones where archived_at is null)::int as n`,
      );
      expect(await count(client, 'select 1 from v_delivery_items')).toBe(tables.rows[0]!.n);
      expect(await count(client, 'select 1 from v_delivery_flags')).toBe(tables.rows[0]!.n);
      expect(await count(client, 'select 1 from v_reform_summary')).toBe(3);
      expect(await count(client, 'select 1 from v_stage_gates')).toBeGreaterThan(0);
    });
  });
});

describe('who reads v_instruments', () => {
  const INTERNAL: UserKey[] = ['super_admin', 'programme_admin', 'lead_ra1', 'lead_ra2', 'contributor_ra1', 'merl', 'viewer'];

  it('the view runs with the reader\'s rights (security_invoker), like the delivery views', async () => {
    const { rows } = await client.query<{ relname: string; reloptions: string[] | null }>(
      "select relname, reloptions from pg_class where relname in ('v_instruments', 'v_delivery_items', 'v_delivery_flags') order by relname",
    );
    expect(rows).toHaveLength(3);
    for (const row of rows) expect(row.reloptions, row.relname).toContain('security_invoker=on');
  });

  /** One instrument in RA1 and one in RA2, each with a milestone under way at consultation. */
  async function addTwoInstruments(): Promise<void> {
    await addInstrument({ owner_institution: 'Test regulator' });
    await addStageMilestones(['consultation', 'on_track']);
    await addWorkstream(client, 'WS-RA2-80', 'RA2');
    await addDeliverable(client, 'DL-RA2-800', 'WS-RA2-80', { owner_institution: 'Test insurer' });
    await addMilestone(client, 'MS-810', 'RA2', { deliverable_id: 'DL-RA2-800', pathway_stage: 'consultation', status: 'on_track' });
  }

  it.each(INTERNAL)('%s reads every instrument, with its stage', async (key) => {
    await withUsers(client, async (users) => {
      await addTwoInstruments();
      const all = await count(client, 'select 1 from v_instruments');
      await actAs(client, users[key]);
      expect(await count(client, 'select 1 from v_instruments')).toBe(all);
      const { rows } = await client.query("select deliverable_id, institution, stage, stage_state from v_instruments where deliverable_id in ('DL-RA1-800', 'DL-RA2-800') order by deliverable_id");
      expect(rows).toEqual([
        { deliverable_id: 'DL-RA1-800', institution: 'Test regulator', stage: 'consultation', stage_state: 'current' },
        { deliverable_id: 'DL-RA2-800', institution: 'Test insurer', stage: 'consultation', stage_state: 'current' },
      ]);
    });
  });

  it('a government counterpart reads the instruments of their own reform only, and their institutions on the delivery views', async () => {
    await withUsers(client, async (users) => {
      await addTwoInstruments();
      const ra1 = await count(client, "select 1 from deliverables d join workstreams w using (workstream_id) where w.reform_id = 'RA1' and d.archived_at is null");
      // As an account that was invited and has signed in, which every real account is. The policy
      // that lets a counterpart read the stage names (ps_read_all, "me() is not null") is true only
      // when every column of their account row is filled; see open question 55 in docs/07.
      await client.query('update app_users set invited_at = now(), last_sign_in_at = now() where user_id = $1', [users.counterpart_ra1.userId]);
      await actAs(client, users.counterpart_ra1);
      const { rows } = await client.query<{ deliverable_id: string; reform_id: string; stage: string | null }>('select deliverable_id, reform_id, stage from v_instruments');
      expect(rows).toHaveLength(ra1);
      expect(rows.every((r) => r.reform_id === 'RA1')).toBe(true);
      expect(rows.find((r) => r.deliverable_id === 'DL-RA1-800')?.stage).toBe('consultation');
      expect(rows.some((r) => r.deliverable_id === 'DL-RA2-800')).toBe(false);
      expect(await count(client, "select 1 from v_delivery_flags where object_id in ('DL-RA2-800', 'MS-810', 'WS-RA2-80')")).toBe(0);
      const own = await client.query("select institution from v_delivery_flags where object_type = 'milestone' and object_id = 'MS-800'");
      expect(own.rows).toEqual([{ institution: 'Test regulator' }]);
    });
  });

  it('a signed-in person with no account reads nothing', async () => {
    await withUsers(client, async () => {
      await addTwoInstruments();
      await actAs(client, '00000000-0000-4000-8000-000000000000');
      expect(await count(client, 'select 1 from v_instruments')).toBe(0);
    });
  });
});

describe('changing the institution and the kind of instrument', () => {
  it('submission_entities lets a submission change them, and nothing else new', async () => {
    const { rows } = await client.query<{ entity: string; institution: boolean; kind: boolean }>(
      "select entity, 'owner_institution' = any (writable_columns) as institution, 'instrument_type' = any (writable_columns) as kind from submission_entities order by entity",
    );
    expect(rows.filter((r) => r.institution).map((r) => r.entity)).toEqual(['activity', 'deliverable', 'milestone', 'workstream']);
    expect(rows.filter((r) => r.kind).map((r) => r.entity)).toEqual(['deliverable']);
  });

  it('approval writes the institution on all four kinds of item and the kind of instrument, with an audit row', async () => {
    await withUsers(client, async (users) => {
      await addInstrument();
      await addActivity(client, 'AC-RA1-8000', DL);
      await addMilestone(client, 'MS-800', 'RA1', { deliverable_id: DL });
      const id = await propose(client, users.contributor_ra1, [
        { entity: 'workstream', op: 'update', id: WS, fields: { owner_institution: 'Test ministry' } },
        { entity: 'deliverable', op: 'update', id: DL, fields: { owner_institution: 'Test regulator', instrument_type: 'decree' } },
        { entity: 'activity', op: 'update', id: 'AC-RA1-8000', fields: { owner_institution: 'Test agency' } },
        { entity: 'milestone', op: 'update', id: 'MS-800', fields: { owner_institution: 'Test bureau' } },
      ]);
      // Nothing changes until someone else approves.
      await actAsServer(client);
      expect(await count(client, 'select 1 from deliverables where deliverable_id = $1 and (owner_institution is not null or instrument_type is not null)', [DL])).toBe(0);
      await actAs(client, users.lead_ra1);
      const approved = await client.query<{ status: string }>(APPROVE, [id, null, false]);
      expect(approved.rows[0]!.status).toBe('applied');

      await actAsServer(client);
      const live = await client.query(
        `select (select owner_institution from workstreams where workstream_id = $1) as ws,
                (select owner_institution from deliverables where deliverable_id = $2) as dl,
                (select instrument_type from deliverables where deliverable_id = $2) as kind,
                (select owner_institution from activities where activity_id = 'AC-RA1-8000') as ac,
                (select owner_institution from milestones where milestone_id = 'MS-800') as ms`,
        [WS, DL],
      );
      expect(live.rows[0]).toEqual({ ws: 'Test ministry', dl: 'Test regulator', kind: 'decree', ac: 'Test agency', ms: 'Test bureau' });
      expect((await client.query('select instrument_type, institution from v_instruments where deliverable_id = $1', [DL])).rows[0]).toEqual({ instrument_type: 'decree', institution: 'Test regulator' });
      const audit = await client.query<{ kind: string | null; submission_id: string; actor_user_id: string }>(
        "select after ->> 'instrument_type' as kind, submission_id, actor_user_id from audit_log where table_name = 'deliverables' and record_id = $1 and action = 'update'",
        [DL],
      );
      expect(audit.rows).toEqual([{ kind: 'decree', submission_id: id, actor_user_id: users.contributor_ra1.userId }]);
    });
  });

  it('the submitter cannot approve their own change', async () => {
    await withUsers(client, async (users) => {
      await addInstrument();
      const id = await propose(client, users.lead_ra1, [{ entity: 'deliverable', op: 'update', id: DL, fields: { instrument_type: 'law' } }]);
      await actAs(client, users.lead_ra1);
      await expectFailure(client, APPROVE, [id, null, false]);
      await actAsServer(client);
      expect(await count(client, 'select 1 from deliverables where deliverable_id = $1 and instrument_type is not null', [DL])).toBe(0);
    });
  });

  it('approval refuses a kind of instrument that is not on the list, and writes nothing', async () => {
    await withUsers(client, async (users) => {
      await addInstrument();
      const id = await propose(client, users.contributor_ra1, [
        { entity: 'deliverable', op: 'update', id: DL, fields: { owner_institution: 'Test regulator', instrument_type: 'edict' } },
      ]);
      await actAs(client, users.lead_ra1);
      const error = await expectFailure(client, APPROVE, [id, null, false]);
      expect(error.code).toBe('23514');
      expect(error.message).toContain('deliverables_instrument_type_check');
      await actAsServer(client);
      expect(await count(client, 'select 1 from deliverables where deliverable_id = $1 and (owner_institution is not null or instrument_type is not null)', [DL])).toBe(0);
      expect((await client.query('select status from submissions where submission_id = $1', [id])).rows[0]).toEqual({ status: 'proposed' });
    });
  });

  it('approval refuses a kind of instrument on anything but a deliverable (W07)', async () => {
    await withUsers(client, async (users) => {
      await addInstrument();
      await addMilestone(client, 'MS-800', 'RA1', { deliverable_id: DL });
      const id = await propose(client, users.contributor_ra1, [{ entity: 'milestone', op: 'update', id: 'MS-800', fields: { instrument_type: 'law' } }]);
      await actAs(client, users.lead_ra1);
      expect((await expectFailure(client, APPROVE, [id, null, false])).message).toMatch(/^W07/);
    });
  });

  it.each(['programme_admin', 'lead_ra1', 'contributor_ra1', 'merl', 'viewer', 'counterpart_ra1'] as const)('%s cannot write either field directly', async (key) => {
    await withUsers(client, async (users) => {
      await addInstrument();
      await addMilestone(client, 'MS-800', 'RA1', { deliverable_id: DL });
      await actAs(client, users[key]);
      await client.query("update deliverables set owner_institution = 'Direct write', instrument_type = 'law' where deliverable_id = $1", [DL]);
      await client.query("update workstreams set owner_institution = 'Direct write' where workstream_id = $1", [WS]);
      await client.query("update milestones set owner_institution = 'Direct write' where milestone_id = 'MS-800'");
      await actAsServer(client);
      expect(
        await count(
          client,
          `select 1 from deliverables where deliverable_id = $1 and (owner_institution is not null or instrument_type is not null)
           union all select 1 from workstreams where workstream_id = $2 and owner_institution is not null
           union all select 1 from milestones where milestone_id = 'MS-800' and owner_institution is not null`,
          [DL, WS],
        ),
      ).toBe(0);
    });
  });
});
