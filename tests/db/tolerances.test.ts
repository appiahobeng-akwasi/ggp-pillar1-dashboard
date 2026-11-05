// Tolerances (decision 108, migration 0026): the slip of an item past its baseline, and the band
// that says who decides. The database bands must match src/lib/tolerance.ts.
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, databaseUrl } from '../../scripts/lib/db';
import { TOLERANCE_DAYS, toleranceOf } from '../../src/lib/tolerance';
import { actAsServer, inRollback } from './harness';

let client: pg.Client;
beforeAll(async () => {
  client = await connect(databaseUrl());
});
afterAll(async () => {
  await client.end();
});

describe('tolerances (decision 108)', () => {
  it('the database bands match the ones shown on screen', async () => {
    for (const days of [0, 1, TOLERANCE_DAYS.owner, TOLERANCE_DAYS.owner + 1, TOLERANCE_DAYS.lead, TOLERANCE_DAYS.lead + 1, 400]) {
      const { rows } = await client.query<{ band: string }>('select delivery_tolerance($1) as band', [days]);
      expect(rows[0]!.band, `${days} days`).toBe(toleranceOf(days));
    }
    expect((await client.query('select delivery_tolerance(null) as band')).rows[0].band).toBeNull();
  });

  it('slip is the expected finish past the baseline: forecast, else plan, never before today; done items by their actual date', async () => {
    await inRollback(client, async () => {
      await actAsServer(client);
      // A new milestone takes its first planned date as its baseline; the baseline never moves.
      const ms = 'MS-950';
      await client.query("insert into milestones (milestone_id, scope, reform_id, name, status, planned_date) values ($1, 'reform', 'RA1', 'Tolerance test', 'on_track', current_date + 30)", [ms]);
      const slip = async () => (await client.query<{ slip_days: number; tolerance: string }>('select slip_days, tolerance from v_delivery_flags where object_id = $1', [ms])).rows[0]!;
      expect(await slip()).toEqual({ slip_days: 0, tolerance: 'within' });

      await client.query('update milestones set forecast_date = current_date + 40, baseline_date = current_date where milestone_id = $1', [ms]);
      expect(await slip()).toEqual({ slip_days: 10, tolerance: 'within' });

      await client.query('update milestones set planned_date = current_date + 50, forecast_date = null where milestone_id = $1', [ms]);
      expect(await slip()).toEqual({ slip_days: 20, tolerance: 'lead' });

      await client.query('update milestones set planned_date = current_date + 75 where milestone_id = $1', [ms]);
      expect(await slip()).toEqual({ slip_days: 45, tolerance: 'director' });

      await client.query("update milestones set status = 'complete', actual_date = current_date + 35 where milestone_id = $1", [ms]);
      expect(await slip()).toEqual({ slip_days: 5, tolerance: 'within' });
    });
  });
});
