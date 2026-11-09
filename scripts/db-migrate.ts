// npm run db:migrate: apply only the migrations and seed files not yet applied.
// Safe to run again and again. Use this for hosted or self-hosted databases.
import { applyPending, applyPlatformGrants, connect, databaseUrl, describeDatabase, loadEnv } from './lib/db';

loadEnv();
const url = databaseUrl();
const client = await connect(url);
// One migration run at a time: a second one started by mistake waits here instead of racing.
const MIGRATION_LOCK = 4_920_331;
try {
  console.log(`Migrating ${describeDatabase(url)}`);
  await client.query('select pg_advisory_lock($1)', [MIGRATION_LOCK]);
  let applied: string[] = [];
  try {
    applied = await applyPending(client, console.log);
  } finally {
    // Also when a migration failed: the files before it are committed, and their new functions
    // and tables must get their grants and revokes (internal functions closed) all the same.
    await applyPlatformGrants(client, console.log).catch((error: unknown) => {
      console.error(`The platform grants could not be applied: ${(error as Error).message}`);
      process.exitCode = 1;
    });
  }
  console.log(applied.length === 0 ? 'Nothing to apply: the database is up to date.' : `Done: ${applied.length} files applied.`);
} catch (error) {
  console.error((error as Error).message);
  process.exitCode = 1;
} finally {
  await client.query('select pg_advisory_unlock($1)', [MIGRATION_LOCK]).catch(() => undefined);
  await client.end();
}
