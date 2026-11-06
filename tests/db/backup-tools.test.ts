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
