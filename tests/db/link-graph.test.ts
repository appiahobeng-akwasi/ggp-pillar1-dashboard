// The Connections graph (decision 212): what its one query returns to each role. The database
// decides (CLAUDE.md non-negotiable 1); the page only draws what comes back. The test runs the
// very text the page runs (src/lib/link-graph-sql.ts), as each role, inside a transaction that is
// rolled back.
import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, databaseUrl } from '../../scripts/lib/db';
import type { GraphRows } from '../../src/lib/link-graph';
import { GRAPH_LOOKUPS, GRAPH_SQL } from '../../src/lib/link-graph-sql';
import { actAs, actAsServer, addActivity, addDecision, addDeliverable, addMilestone, addRisk, addWorkstream, type UserKey, withUsers } from './harness';

let client: pg.Client;

beforeAll(async () => {
  client = await connect(databaseUrl());
});

afterAll(async () => {
  await client?.end();
});

const INTERNAL: UserKey[] = ['super_admin', 'programme_admin', 'lead_ra1', 'contributor_ra1', 'merl', 'viewer'];

async function graph(internal: boolean): Promise<GraphRows> {
  const { rows } = await client.query<GraphRows>(GRAPH_SQL, [internal, GRAPH_LOOKUPS]);
  return rows[0]!;
}

/**
 * Records in two reforms. In RA1: a workstream, an instrument, an activity and a milestone, with a
 * risk, a decision and four pieces of evidence. In RA2: a workstream and an instrument, with a
 * risk and a decision. A programme-wide milestone, a dependency and an indicator link.
 */
async function records(): Promise<void> {
  await addWorkstream(client, 'WS-RA1-81', 'RA1', { owner_institution: '  Test ministry  ' });
  await addDeliverable(client, 'DL-RA1-810', 'WS-RA1-81');
  await addActivity(client, 'AC-RA1-8101', 'DL-RA1-810');
  await addMilestone(client, 'MS-881', 'RA1', { deliverable_id: 'DL-RA1-810' });
  await addMilestone(client, 'MS-882', null);
  await addWorkstream(client, 'WS-RA2-81', 'RA2');
  await addDeliverable(client, 'DL-RA2-810', 'WS-RA2-81');
  await addRisk(client, 'RK-881', ['RA1']);
  await addRisk(client, 'RK-882', ['RA2']);
  await addDecision(client, 'DC-881', ['RA1']);
  await addDecision(client, 'DC-882', ['RA2']);
  await actAsServer(client);
  await client.query(
    `insert into evidence_items (evidence_id, title, evidence_type, access_level, validation_status) values
       ('EV-9881', 'Shared with partners', 'report', 'external', 'pending'),
       ('EV-9882', 'For programme staff only', 'report', 'internal', 'pending'),
       ('EV-9883', 'Restricted and rejected', 'report', 'restricted', 'rejected'),
       ('EV-9884', 'Linked to nothing', 'report', 'internal', 'pending')`,
  );
  await client.query(
    `insert into evidence_links (evidence_id, object_type, object_id) values
       ('EV-9881', 'deliverable', 'DL-RA1-810'),
       ('EV-9881', 'deliverable', 'DL-RA2-810'),
       ('EV-9882', 'deliverable', 'DL-RA1-810'),
       ('EV-9883', 'deliverable', 'DL-RA1-810')`,
  );
  await client.query("insert into risk_links (risk_id, object_type, object_id) values ('RK-881', 'deliverable', 'DL-RA1-810')");
  await client.query("insert into dependencies (from_type, from_id, to_type, to_id) values ('milestone', 'MS-881', 'deliverable', 'DL-RA1-810')");
  await client.query("insert into indicator_reform_links (indicator_code, reform_id) select indicator_code, 'RA1' from indicators order by indicator_code limit 1 on conflict do nothing");
}

const ids = <T>(rows: T[], key: keyof T) => rows.map((r) => String(r[key]));
const linksTo = (g: GraphRows, id: string) => g.links.filter((l) => l.to_id === id);

describe('the Connections query', () => {
  it('gives a signed-in person with no account nothing', async () => {
    await withUsers(client, async () => {
      await records();
      await actAs(client, randomUUID());
      const g = await graph(true);
      expect([g.reforms, g.items, g.evidence, g.risks, g.decisions, g.indicators, g.links, g.stages].map((list) => list.length)).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
    });
  });

  it.each(INTERNAL)('gives %s every record and every link', async (key) => {
    await withUsers(client, async (users) => {
      await records();
      await actAs(client, users[key]);
      const g = await graph(true);
      expect(ids(g.reforms, 'reform_id')).toEqual(['RA1', 'RA2', 'RA3']);
      const items = ids(g.items, 'object_id');
      for (const id of ['WS-RA1-81', 'DL-RA1-810', 'AC-RA1-8101', 'MS-881', 'MS-882', 'WS-RA2-81', 'DL-RA2-810']) expect(items).toContain(id);
      for (const id of ['RK-881', 'RK-882']) expect(ids(g.risks, 'risk_id')).toContain(id);
      for (const id of ['DC-881', 'DC-882']) expect(ids(g.decisions, 'decision_id')).toContain(id);
      for (const id of ['EV-9881', 'EV-9882', 'EV-9883', 'EV-9884']) expect(ids(g.evidence, 'evidence_id')).toContain(id);
      expect(g.indicators.length).toBeGreaterThan(0);
      expect(linksTo(g, 'DL-RA1-810').map((l) => l.kind).sort()).toEqual(['supports', 'supports', 'supports', 'threatens', 'waits']);
      expect(g.links.some((l) => l.kind === 'measures')).toBe(true);
    });
  });

  it('shapes each record for the graph: parents, reforms, trimmed owners and counts of links', async () => {
    await withUsers(client, async (users) => {
      await records();
      await actAs(client, users.viewer);
      const g = await graph(true);
      const item = (id: string) => g.items.find((i) => i.object_id === id)!;
      expect(item('WS-RA1-81')).toMatchObject({ object_type: 'workstream', reform_id: 'RA1', parent_type: 'reform', parent_id: 'RA1', owner_institution: 'Test ministry' });
      expect(item('DL-RA1-810')).toMatchObject({ object_type: 'deliverable', reform_id: 'RA1', parent_type: 'workstream', parent_id: 'WS-RA1-81', owner_institution: null });
      expect(item('AC-RA1-8101')).toMatchObject({ object_type: 'activity', reform_id: 'RA1', parent_type: 'deliverable', parent_id: 'DL-RA1-810' });
      expect(item('MS-881')).toMatchObject({ object_type: 'milestone', reform_id: 'RA1', parent_type: 'deliverable', parent_id: 'DL-RA1-810' });
      // Programme-wide: no reform and no parent.
      expect(item('MS-882')).toMatchObject({ reform_id: null, parent_type: null, parent_id: null });
      expect(g.evidence.find((e) => e.evidence_id === 'EV-9881')).toMatchObject({ validation_status: 'pending', link_count: 2 });
      expect(g.evidence.find((e) => e.evidence_id === 'EV-9884')).toMatchObject({ link_count: 0 });
      // RK-881 is linked to its reform and to an instrument; RK-882 to its reform only.
      expect(g.risks.find((r) => r.risk_id === 'RK-881')).toMatchObject({ link_count: 2, beyond_reform: 1 });
      expect(g.risks.find((r) => r.risk_id === 'RK-882')).toMatchObject({ link_count: 1, beyond_reform: 0 });
    });
  });

  it('leaves indicators out when they are not asked for', async () => {
    await withUsers(client, async (users) => {
      await records();
      await actAs(client, users.viewer);
      const g = await graph(false);
      expect(g.indicators).toEqual([]);
      expect(g.links.some((l) => l.kind === 'measures')).toBe(false);
    });
  });

  it('gives a government counterpart their own reform, and only what is shared with them', async () => {
    await withUsers(client, async (users) => {
      await records();
      await actAs(client, users.counterpart_ra1);
      // Asked for indicators as well: the database still refuses them.
      const g = await graph(true);
      expect(ids(g.reforms, 'reform_id')).toEqual(['RA1']);
      expect(g.items.every((i) => i.reform_id === 'RA1' || i.reform_id === null)).toBe(true);
      const items = ids(g.items, 'object_id');
      for (const id of ['WS-RA1-81', 'DL-RA1-810', 'AC-RA1-8101', 'MS-881', 'MS-882']) expect(items).toContain(id);
      for (const id of ['WS-RA2-81', 'DL-RA2-810']) expect(items).not.toContain(id);
      // Their reform's risks and decisions, not another reform's.
      expect(ids(g.risks, 'risk_id')).toContain('RK-881');
      expect(ids(g.risks, 'risk_id')).not.toContain('RK-882');
      expect(ids(g.decisions, 'decision_id')).toContain('DC-881');
      expect(ids(g.decisions, 'decision_id')).not.toContain('DC-882');
      // Evidence that may be shared, never internal evidence or restricted evidence that was rejected.
      const evidence = ids(g.evidence, 'evidence_id');
      expect(evidence).toContain('EV-9881');
      for (const id of ['EV-9882', 'EV-9883', 'EV-9884']) expect(evidence).not.toContain(id);
      // No link gives away a record they may not read.
      expect(linksTo(g, 'DL-RA2-810')).toEqual([]);
      expect(g.links.some((l) => ['EV-9882', 'EV-9883', 'RK-882', 'DC-882'].includes(l.from_id))).toBe(false);
      expect(linksTo(g, 'DL-RA1-810').map((l) => l.kind).sort()).toEqual(['supports', 'threatens']);
      // Indicators and dependencies are for programme staff.
      expect(g.indicators).toEqual([]);
      expect(g.links.some((l) => l.kind === 'measures' || l.kind === 'waits')).toBe(false);
    });
  });
});
