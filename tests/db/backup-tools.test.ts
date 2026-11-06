// The backup tools pick pg_dump / pg_restore by the server's major version. A wrong column name
// once made it NaN, so installed tools were never used and hosted backups failed (Quality Gate
// issue QG-ISS-06).
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { serverMajorVersion } from '../../scripts/lib/backup';
import { connect, databaseUrl } from '../../scripts/lib/db';

let client: pg.Client;
beforeAll(async () => {
  client = await connect(databaseUrl());
});
afterAll(async () => {
  await client.end();
});

describe('backup tools', () => {
  it('reads the server major version as a number', async () => {
    const major = await serverMajorVersion(client);
    expect(Number.isInteger(major)).toBe(true);
    expect(major).toBeGreaterThanOrEqual(15);
  });
});

describe('sign-in after a restore', () => {
  it('the platform step lets the sign-in service reach the schema, even when a restore dropped the default grant', async (ctx) => {
    // Supabase only: plain Postgres (CI's fresh-database job) has no sign-in service role.
    const role = await client.query("select 1 from pg_roles where rolname = 'supabase_auth_admin'");
    if (role.rowCount === 0) ctx.skip();
    const { readFileSync } = await import('node:fs');
    await client.query('begin');
    try {
      // What pg_restore --no-privileges leaves: no usage for everyone, none for the sign-in service.
      await client.query('revoke usage on schema public from public');
      await client.query('revoke usage on schema public from supabase_auth_admin');
      const before = await client.query<{ ok: boolean }>("select has_schema_privilege('supabase_auth_admin', 'public', 'usage') as ok");
      expect(before.rows[0]!.ok).toBe(false);
      await client.query(readFileSync('db/platform/supabase_auth_hook.sql', 'utf8'));
      const after = await client.query<{ ok: boolean }>("select has_schema_privilege('supabase_auth_admin', 'public', 'usage') as ok");
      expect(after.rows[0]!.ok).toBe(true);
    } finally {
      await client.query('rollback');
    }
  });
});
