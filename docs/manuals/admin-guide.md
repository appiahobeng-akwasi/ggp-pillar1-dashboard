# Administrator and developer guide

Status: draft, updated with every feature. Prototype stage.

## 1. Local set-up on a Mac

You need: Homebrew, Node 26 (the version in `.nvmrc`; 22.23.4 is the oldest that works), Git, Colima, the Docker command-line tools and the Supabase CLI.

```bash
brew install colima docker supabase/tap/supabase
colima start --cpu 2 --memory 4 --vm-type vz --mount-type virtiofs
```

Colima runs Docker containers without Docker Desktop (which needs a paid licence for an organisation of TBI's size). After the Mac restarts, start it again with `colima start`.

Then, in the project folder:

```bash
npm ci
cp .env.example .env
supabase start
npm run db:reset
npm run dev
```

The app runs at http://localhost:4321. Supabase Studio (a database browser) runs at http://localhost:54323.

## 2. Database commands

| Command | What it does | Where it may run |
|---|---|---|
| `npm run db:reset` | Deletes everything, applies `db/migrations` in order, then loads `db/seed` | Only a database on this machine. It refuses any other host. |
| `npm run db:migrate` | Applies only the migration and seed files not applied yet. Safe to run again. | Any database, including a hosted one |

Both read `DATABASE_URL` from `.env` (or the environment).

Rules:

- Every schema change is a new numbered file in `db/migrations` (0004, 0005 ...). Never edit a file that has been applied: `db:migrate` stops with an error if an applied file has changed.
- Never change the schema in a hosted console.
- Do not use `supabase db reset`. It reads `supabase/migrations`, which this project does not use, and would leave an empty database.
- The runner records what it applied in `app_meta.schema_files` (file name, checksum, time).
- On Supabase, the runner also applies `db/platform/supabase_grants.sql`, which lets the API roles reach the tables. Row-level security still decides what each user sees. Signed-out visitors get no table access.

## 3. Moving the database to another host

The schema is plain Postgres 15+. To point the app at a hosted or self-hosted database:

1. Create an empty Postgres 15+ database on the new host.
2. Set `DATABASE_URL` to its connection string (in `.env` locally, or in the host's environment settings).
3. Run `npm run db:migrate`. It applies all migrations and the seed.
4. To move existing data, use `pg_dump` from the old host and `pg_restore` into the new one instead of step 3. A full backup and restore procedure will be added before go-live (D6, D9).

No code changes are needed. Supabase-specific code (sign-in and file storage, from step 3) stays in `src/lib/platform/`.

## 4. Tests

| Command | What it checks |
|---|---|
| `npm test` | Unit tests (no database needed) |
| `npm run test:db` | Database tests against `DATABASE_URL`. Run `npm run db:reset` first. |
| `npm run typecheck` | TypeScript and Astro types (strict) |
| `npm run lint` | Code style and common mistakes |
| `npm run check:bundle` | Client JavaScript stays under 300 KB compressed. Run `npm run build` first. |

GitHub Actions runs all of these on every push and pull request, with the database tests on fresh Postgres 15 and 17.
