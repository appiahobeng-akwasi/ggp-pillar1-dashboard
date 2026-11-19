// What each reform delivers and needs (decision 112): outcome indicators with the latest approved
// value (the reform's own, else the programme total), constraint and stakeholder risks, and the
// stakeholders recorded for the reform. Read as a programme admin, so row-level security applies.
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, databaseUrl } from '../../scripts/lib/db';
import { loadOutlook } from '../../src/lib/outlook';
import { actAs, actAsServer, addRisk, withUsers } from './harness';

let client: pg.Client;
beforeAll(async () => {
  client = await connect(databaseUrl());
});
afterAll(async () => {
  await client.end();
});

describe('reform outlook (decision 112)', () => {
  it('benefits, constraints and stakeholders come from the records', async () => {
    await withUsers(client, async (users) => {
      await actAsServer(client);
      // The records this test reads are its own: an outcome linked to RA1 and RA3 with a programme
      // total, the risks of the three kinds that count, RA1's lead institutions and who is consulted.
      const code = (await client.query<{ code: string }>("select indicator_code as code from indicators where result_level = 'outcome' and is_active order by 1 limit 1")).rows[0]!.code;
      await client.query('delete from indicator_values where indicator_code = $1', [code]);
      await client.query('delete from indicator_reform_links where indicator_code = $1', [code]);
      await client.query('update indicators set target_y1 = 2 where indicator_code = $1', [code]);
      await client.query("insert into indicator_reform_links (indicator_code, reform_id) values ($1, 'RA1'), ($1, 'RA3')", [code]);
      await client.query("insert into indicator_values (indicator_code, reform_id, period_end, snapshot_type, value, approval_status) values ($1, null, '2026-06-30', 'quarterly', 4, 'approved')", [code]);
      // A value for RA1 itself wins over the programme total; other reforms keep the programme total.
      await client.query("insert into indicator_values (indicator_code, reform_id, period_end, snapshot_type, value, approval_status) values ($1, 'RA1', '2026-09-30', 'quarterly', 1, 'approved')", [code]);

      await client.query("update risks set status = 'closed' where category in ('financial', 'delivery_capacity', 'stakeholder')");
      await addRisk(client, 'RK-801', ['RA1'], { category: 'delivery_capacity' });
      await addRisk(client, 'RK-802', ['RA1'], { category: 'institutional' });
      await addRisk(client, 'RK-803', ['RA3'], { category: 'stakeholder' });
      await addRisk(client, 'RK-804', ['RA3'], { category: 'stakeholder', status: 'closed' });

      await client.query("update reforms set lead_institutions = 'ANAT / MINAGRI / Ministry of Land Affairs' where reform_id = 'RA1'");
      await client.query('delete from governance_raci');
      await client.query(
        `insert into governance_raci (raci_id, reform_id, activity, consulted) values
           ('T-1', 'RA1', 'Test activity one', 'TBI / FCDO'), ('T-2', 'RA1', 'Test activity two', 'FCDO')`,
      );

      await actAs(client, users.programme_admin);
      const [ra1, , ra3] = await loadOutlook(client, ['RA1', 'RA2', 'RA3']);
      expect(ra1!.reformId).toBe('RA1');
      expect(ra1!.benefits.find((b) => b.code === code)).toMatchObject({ value: 1, periodEnd: '2026-09-30', scope: 'reform', targetY1: 2 });
      expect(ra3!.benefits.find((b) => b.code === code)).toMatchObject({ value: 4, scope: 'programme' });
      expect(ra1!.benefits.every((b) => b.code.startsWith('O'))).toBe(true);

      // Only financial and delivery-capacity risks constrain; an institutional risk does not.
      expect(ra1!.constraints.map((k) => k.riskId)).toEqual(['RK-801']);
      expect(ra3!.constraints).toEqual([]);
      // Closed risks drop out.
      expect(ra3!.stakeholders.risks.map((k) => k.riskId)).toEqual(['RK-803']);
      expect(ra1!.stakeholders.leadInstitutions).toEqual(expect.arrayContaining(['ANAT', 'MINAGRI']));
      expect(ra1!.stakeholders.consulted).toContain('FCDO');
      expect(new Set(ra1!.stakeholders.consulted).size).toBe(ra1!.stakeholders.consulted.length);
    });
  });
});
