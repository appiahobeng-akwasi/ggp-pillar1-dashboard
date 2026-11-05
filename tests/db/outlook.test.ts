// What each reform delivers and needs (decision 112): outcome indicators with the latest approved
// value (the reform's own, else the programme total), constraint and stakeholder risks, and the
// stakeholders recorded for the reform. Read as a programme admin, so row-level security applies.
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, databaseUrl } from '../../scripts/lib/db';
import { loadOutlook } from '../../src/lib/outlook';
import { actAs, actAsServer, withUsers } from './harness';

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
      // A value for RA1 itself wins over the programme total; other reforms keep the programme total.
      await client.query(
        "insert into indicator_values (indicator_code, reform_id, period_end, snapshot_type, value, approval_status) values ('O1.2', 'RA1', '2026-09-30', 'quarterly', 1, 'approved')",
      );
      await client.query("update risks set status = 'closed' where risk_id = 'RK-105'");

      await actAs(client, users.programme_admin);
      const [ra1, , ra3] = await loadOutlook(client, ['RA1', 'RA2', 'RA3']);
      expect(ra1!.reformId).toBe('RA1');
      expect(ra1!.benefits.find((b) => b.code === 'O1.2')).toMatchObject({ value: 1, periodEnd: '2026-09-30', scope: 'reform', targetY1: 2 });
      expect(ra3!.benefits.find((b) => b.code === 'O1.2')).toMatchObject({ scope: 'programme' });
      expect(ra1!.benefits.every((b) => b.code.startsWith('O'))).toBe(true);

      expect(ra1!.constraints.map((k) => k.riskId)).toEqual(['RK-102']);
      expect(ra3!.constraints).toEqual([]);
      // Closed risks drop out.
      expect(ra3!.stakeholders.risks.map((k) => k.riskId)).toEqual(['RK-004']);
      expect(ra1!.stakeholders.leadInstitutions).toEqual(expect.arrayContaining(['ANAT', 'MINAGRI']));
      expect(ra1!.stakeholders.consulted).toContain('FCDO');
      expect(new Set(ra1!.stakeholders.consulted).size).toBe(ra1!.stakeholders.consulted.length);
    });
  });
});
