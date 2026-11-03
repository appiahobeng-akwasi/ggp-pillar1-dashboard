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

## 4. Approvals

Nobody changes programme data directly. Every change is a submission: it passes the data quality gate, then a second person approves it. The database enforces this, not the screens. The approval screens come in a later build step; the rules below already apply.

Who may approve:

| Role | May approve |
|---|---|
| programme_admin | Any reform, and programme-wide items |
| reform_lead | Their own reforms, where their scope has "can approve" ticked. Not indicator values |
| merl_officer | Indicator values, for every reform |
| super_admin | Only through break-glass (see below) |
| contributor, viewers | Nothing |

Rules applied at the moment of approval:

- Nobody approves their own submission, or one entered on their behalf.
- The submission must have passed the gate on the current rule set. If its content changes after the gate, it must pass the gate again.
- The checks that depend on live data run again: everything referred to still exists (B03), the submitter may still change that reform (B11), and the reporting period is still open (B12).
- All rows are saved, or none are.
- Each change is written to the audit log with who made it, who it was entered for and which submission it came from. The approval itself is logged too.
- The submitter gets a notice when their submission is approved or returned.

To return a submission, the approver must say what needs fixing. Submitters can withdraw anything not yet approved.

**Break-glass.** In an emergency the super_admin can approve any submission, including their own, by choosing break-glass and giving a reason. The reason is stored on the submission and in the audit log. Review every break-glass approval at the next weekly review.

**Who sees submissions.** Submitters see their own. Reform leads see those touching their reforms. MERL officers see those with indicator values. Admins see all. Per-user data quality figures are visible only to that user and to admins.

**For developers.** The payload format and error codes are described at the top of `db/migrations/0005_approval_workflow.sql`. Functions whose comment starts with `internal:` cannot be called by signed-in users.

## 5. Tests

| Command | What it checks |
|---|---|
| `npm test` | Unit tests (no database needed) |
| `npm run test:db` | Database tests against `DATABASE_URL`: the seed, row-level security for every role, and the approval chain. Run `npm run db:reset` first. |
| `npm run typecheck` | TypeScript and Astro types (strict) |
| `npm run lint` | Code style and common mistakes |
| `npm run check:bundle` | Client JavaScript stays under 300 KB compressed. Run `npm run build` first. |

GitHub Actions runs all of these on every push and pull request, with the database tests on fresh Postgres 15 and 17.
