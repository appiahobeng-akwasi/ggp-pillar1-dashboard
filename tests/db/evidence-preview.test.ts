// Who may preview a file (decision 214). A preview opens a file for exactly the people who could
// already download it: the app finds the file with the three lookups below, run as the reader, so
// row-level security and review_files() decide. One case per role for each lookup, with the SQL
// the app itself runs (src/lib/evidence/access.ts). Rolled back after every test.
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, databaseUrl } from '../../scripts/lib/db';
import { EVIDENCE_FILE_SQL, REVIEW_FILE_SQL, UPLOADED_FILE_SQL } from '../../src/lib/evidence/access';
import { actAs, actAsServer, FIXTURE_USERS, propose, recordUpload, withUsers, type UserKey, type Users } from './harness';

let client: pg.Client;
let ra1Milestone: string;
let ra2Milestone: string;

beforeAll(async () => {
  client = await connect(databaseUrl());
  const pick = async (reform: string) =>
    (await client.query<{ id: string }>('select milestone_id as id from milestones where reform_id = $1 order by milestone_id limit 1', [reform])).rows[0]!.id;
  ra1Milestone = await pick('RA1');
  ra2Milestone = await pick('RA2');
});

afterAll(async () => {
  await client?.end();
});

const ROLES = Object.keys(FIXTURE_USERS) as UserKey[];
const INTERNAL: UserKey[] = ['super_admin', 'programme_admin', 'programme_admin_2', 'lead_ra1', 'lead_ra2', 'contributor_ra1', 'merl', 'viewer'];

/** The file each role gets from a lookup: its path, or null when the database shows them nothing. */
async function seenBy(users: Users, sql: string, params: unknown[]): Promise<Record<UserKey, string | null>> {
  const seen = {} as Record<UserKey, string | null>;
  for (const key of ROLES) {
    await actAs(client, users[key]);
    seen[key] = (await client.query<{ file_path: string | null }>(sql, params)).rows[0]?.file_path ?? null;
  }
  return seen;
}

const only = (keys: UserKey[], path: string) => Object.fromEntries(ROLES.map((key) => [key, keys.includes(key) ? path : null]));

describe('an evidence file, on the evidence page and in the validation queue', () => {
  async function evidence(id: string, access: string, milestone: string): Promise<string> {
    const path = `evidence/2026/${id.toLowerCase()}.pdf`;
    await actAsServer(client);
    await client.query(
      `insert into evidence_items (evidence_id, title, evidence_type, access_level, file_path, file_sha256, file_mime, file_bytes)
       values ($1, $2, 'report', $3, $4, md5($4), 'application/pdf', 10)`,
      [id, `Fixture ${id}`, access, path],
    );
    await client.query(`insert into evidence_links (evidence_id, object_type, object_id) values ($1, 'milestone', $2)`, [id, milestone]);
    return path;
  }

  it('restricted and internal evidence: programme staff, never a counterpart', async () => {
    await withUsers(client, async (users) => {
      for (const [id, access] of [['EV-9811', 'restricted'], ['EV-9812', 'internal']] as const) {
        const path = await evidence(id, access, ra1Milestone);
        expect(await seenBy(users, EVIDENCE_FILE_SQL, [id]), access).toEqual(only(INTERNAL, path));
      }
    });
  });

  it('external evidence: a counterpart too, for their own reform only', async () => {
    await withUsers(client, async (users) => {
      const own = await evidence('EV-9813', 'external', ra1Milestone);
      expect(await seenBy(users, EVIDENCE_FILE_SQL, ['EV-9813'])).toEqual(only([...INTERNAL, 'counterpart_ra1'], own));
      const other = await evidence('EV-9814', 'external', ra2Milestone);
      expect(await seenBy(users, EVIDENCE_FILE_SQL, ['EV-9814'])).toEqual(only(INTERNAL, other));
    });
  });

  it('public evidence: everyone signed in', async () => {
    await withUsers(client, async (users) => {
      const path = await evidence('EV-9815', 'public', ra2Milestone);
      expect(await seenBy(users, EVIDENCE_FILE_SQL, ['EV-9815'])).toEqual(only(ROLES, path));
    });
  });

  it('someone with no account sees nothing', async () => {
    await withUsers(client, async () => {
      await evidence('EV-9816', 'public', ra1Milestone);
      await actAs(client, '00000000-0000-4000-8000-000000000000');
      expect((await client.query(EVIDENCE_FILE_SQL, ['EV-9816'])).rows).toEqual([]);
    });
  });
});

describe("a submission's files, on the approval page", () => {
  const PATH = 'evidence/2026/preview-review.pdf';
  const evidenceRow = (milestone: string) => ({
    entity: 'evidence_item',
    op: 'create' as const,
    fields: { title: 'Signed minutes', evidence_type: 'meeting_minutes', evidence_date: '2026-12-01', access_level: 'restricted', file_path: PATH, file_sha256: 'a'.repeat(64), file_mime: 'application/pdf', file_bytes: 10 },
    links: [{ object_type: 'milestone', object_id: milestone }],
  });

  it('whoever may approve it, its sender and administrators; nobody else', async () => {
    await withUsers(client, async (users) => {
      await recordUpload(client, users.contributor_ra1, PATH);
      const id = await propose(client, users.contributor_ra1, [evidenceRow(ra1Milestone)]);
      expect(await seenBy(users, REVIEW_FILE_SQL, [id, PATH])).toEqual(only(['super_admin', 'programme_admin', 'programme_admin_2', 'lead_ra1', 'contributor_ra1'], PATH));
    });
  });

  it('a path the submission does not list is never opened, even for its approver', async () => {
    await withUsers(client, async (users) => {
      await recordUpload(client, users.contributor_ra1, PATH);
      await recordUpload(client, users.lead_ra2, 'evidence/2026/someone-elses.pdf');
      const id = await propose(client, users.contributor_ra1, [evidenceRow(ra1Milestone)]);
      expect(await seenBy(users, REVIEW_FILE_SQL, [id, 'evidence/2026/someone-elses.pdf'])).toEqual(only([], ''));
    });
  });
});

describe('a file uploaded but not yet approved', () => {
  it('its uploader and administrators only', async () => {
    await withUsers(client, async (users) => {
      const path = 'evidence/2026/preview-upload.pdf';
      const upload = await recordUpload(client, users.contributor_ra1, path);
      expect(await seenBy(users, UPLOADED_FILE_SQL, [upload])).toEqual(only(['super_admin', 'programme_admin', 'programme_admin_2', 'contributor_ra1'], path));
    });
  });
});
