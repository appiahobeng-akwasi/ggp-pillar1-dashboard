// Possible duplicates of a new risk or decision (migration 0044, decision 180): close wording is
// found whatever the case and accents, different wording is not, a record is not its own
// duplicate, and only records the person may read are suggested. Everything is rolled back.
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { findSimilar } from '../../src/lib/similar';
import { connect, databaseUrl } from '../../scripts/lib/db';
import { actAs, actAsServer, withUsers } from './harness';

let client: pg.Client;

beforeAll(async () => {
  client = await connect(databaseUrl());
});

afterAll(async () => {
  await client?.end();
});

async function addRecords(): Promise<void> {
  await actAsServer(client);
  await client.query(`insert into risks (risk_id, category, description, status) values
    ('RK-951', 'legal', 'Parliament delays the adoption of the agricultural insurance law', 'open'),
    ('RK-952', 'operational', 'The insurance regulator has too few staff to supervise new products', 'monitoring'),
    ('RK-953', 'legal', 'Retard d''adoption de la loi foncière par le Parlement', 'open')`);
  await client.query(`insert into risk_links (risk_id, object_type, object_id) values
    ('RK-951', 'reform', 'RA2'), ('RK-952', 'reform', 'RA2'), ('RK-953', 'reform', 'RA1')`);
  await client.query(`insert into decisions (decision_id, decision_date, decision_type, summary) values
    ('DC-951', '2031-03-01', 'adapt', 'Move the credit guarantee pilot to two more provinces in 2027')`);
  await client.query(`insert into decision_links (decision_id, object_type, object_id) values ('DC-951', 'reform', 'RA1')`);
}

const ids = (rows: { id: string }[]) => rows.map((r) => r.id);

describe('possible duplicates (decision 180)', () => {
  it('finds a risk worded like a new one, closest first, with its status and reforms', async () => {
    await withUsers(client, async (users) => {
      await addRecords();
      await actAs(client, users.programme_admin);
      const found = await findSimilar(client, 'risk', 'Delay by parliament in adopting the agricultural insurance law', 'en');
      expect(ids(found)[0]).toBe('RK-951');
      expect(found[0]).toMatchObject({ status: 'Open', reforms: ['RA2'], href: '/records/risk/RK-951' });
      expect(ids(found)).not.toContain('RK-952');
    });
  });

  it('sets case and accents aside, and gives the status in French to a French reader', async () => {
    await withUsers(client, async (users) => {
      await addRecords();
      await actAs(client, users.programme_admin);
      const found = await findSimilar(client, 'risk', 'RETARD ADOPTION DE LA LOI FONCIERE PAR LE PARLEMENT', 'fr');
      expect(ids(found)[0]).toBe('RK-953');
      expect(found[0]!.status).toBe('Ouvert');
    });
  });

  it('suggests nothing for different wording, for text too short to compare, or for the record itself', async () => {
    await withUsers(client, async (users) => {
      await addRecords();
      await actAs(client, users.programme_admin);
      expect(await findSimilar(client, 'risk', 'Exchange rate swings raise the cost of imported seed', 'en')).toEqual([]);
      expect(await findSimilar(client, 'risk', 'law delay', 'en')).toEqual([]);
      const self = await findSimilar(client, 'risk', 'Parliament delays the adoption of the agricultural insurance law', 'en', 'RK-951');
      expect(ids(self)).not.toContain('RK-951');
    });
  });

  it('compares a decision with decisions only', async () => {
    await withUsers(client, async (users) => {
      await addRecords();
      await actAs(client, users.lead_ra1);
      const found = await findSimilar(client, 'decision', 'Extend the credit guarantee pilot to two more provinces', 'en');
      expect(ids(found)).toEqual(['DC-951']);
      expect(found[0]!.href).toBe('/governance?tab=decisions&decision=DC-951');
      expect(ids(await findSimilar(client, 'risk', 'Extend the credit guarantee pilot to two more provinces', 'en'))).not.toContain('DC-951');
    });
  });

  it('suggests only what the person may read: a counterpart, who does not read the risk table, gets nothing', async () => {
    await withUsers(client, async (users) => {
      await addRecords();
      await actAs(client, users.counterpart_ra1);
      expect(await findSimilar(client, 'risk', 'Retard d adoption de la loi fonciere par le Parlement', 'fr')).toEqual([]);
    });
  });
});
