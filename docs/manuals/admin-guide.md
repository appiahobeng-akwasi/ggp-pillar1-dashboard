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
```

Run `supabase status` and copy into `.env`: the "Publishable key" into `SUPABASE_PUBLISHABLE_KEY`, and the "S3 Access Key" and "S3 Secret Key" into `S3_ACCESS_KEY_ID` and `S3_SECRET_ACCESS_KEY`. Create the file storage bucket once with `npm run storage:setup`. Then add yourself (see section 5) and start the app:

```bash
npm run users:add -- --email you@example.org --name "Your Name" --role super_admin
npm run dev
```

The app runs at http://localhost:4321. Sign-in emails do not leave your Mac: open the local mail catcher at http://localhost:54324 to find them. Supabase Studio (a database browser) runs at http://localhost:54323.

`npm run db:reset` deletes every account, so add yourself again after a reset. After changing `supabase/config.toml` or the email template, restart Supabase with `supabase stop` then `supabase start`.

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
- On Supabase, it also applies `db/platform/supabase_auth_hook.sql`, which stops Supabase creating a sign-in identity for any email not on the list.

## 3. Moving the database to another host

The schema is plain Postgres 15+. To point the app at a hosted or self-hosted database:

1. Create an empty Postgres 15+ database on the new host.
2. Set `DATABASE_URL` to its connection string (in `.env` locally, or in the host's environment settings).
3. Run `npm run db:migrate`. It applies all migrations and the seed.
4. To move existing data, use `pg_dump` from the old host and `pg_restore` into the new one instead of step 3. A full backup and restore procedure will be added before go-live (D6, D9).

No code changes are needed. Supabase-specific code (sign-in, and file storage later) stays in `src/lib/platform/`.

Known gap before a move away from Supabase: the app reads data as the database role `authenticated`, which Supabase creates. Another host needs that role created first. A script for this will be added with the hosting decision.

## 4. Signing in

People sign in with a one-time link sent to their email address. Any email service works (Gmail, Yahoo, Outlook, a work address). There are no passwords.

- **Only listed people can sign in.** The list is the `app_users` table. Someone not on it sees the same "check your email" message as everyone else, so the form cannot be used to find out who is registered, but no email is sent. Supabase itself also refuses to create a sign-in for an unlisted email (the sign-in hook).
- **The link works once and expires after one hour.** It can be opened on a different device from the one that asked for it (decision 18). Opening it shows a "Sign in" button; the link is only used when the button is pressed, so email security scanners cannot use it up first.
- **Asking twice too quickly is refused.** Supabase allows one link per address per second locally and per 60 seconds on a hosted project. The person sees "Wait a minute, then try again".
- **MFA for admins.** super_admin and programme_admin must set up an authenticator app on first sign-in and enter a code at every sign-in. Until they do, the database gives them no access at all (decision 17), not just a blocked page.
- **Language.** The EN | FR choice of a signed-in person is saved to their profile and follows them to any device.
- **Sessions** are kept in secure cookies that page scripts cannot read. The browser never talks to Supabase directly.

The sign-in email is sent by Supabase in both languages. Its text comes from `src/i18n`; after changing an `email.*` string, run `npm run build:email-templates` and restart Supabase.

For a hosted Supabase project, set its Site URL to the app's address, add `<app address>/auth/confirm` to the allowed redirect URLs, upload `supabase/templates/sign_in.html` as the magic link and confirm signup templates, enable TOTP MFA, point the "before user created" hook at `public.hook_before_user_created`, and set up an email provider (SMTP). Supabase's built-in email service is for testing only.

## 5. Adding people

Use the SOP [Onboarding a new user](sops/onboarding-a-new-user.md). In short:

```bash
npm run users:add -- --email name@gmail.com --name "Full Name" --role reform_lead --scope RA1:approve
```

| Option | Meaning |
|---|---|
| `--role` | super_admin, programme_admin, reform_lead, contributor, merl_officer, viewer_internal or viewer_counterpart |
| `--scope RA1` | A reform the person works on. Repeat for more than one. Add `:approve` to let a reform lead approve for it |
| `--language fr` | Their starting language (they can change it in the header) |

The command runs against whatever database `DATABASE_URL` points to, including a hosted one. A users page in the app comes in build step 11.

**Owners who will not sign in** (for example a ministry director named as owner of a milestone) are added as people only, without an account (decision 24):

```bash
npm run people:add -- --name "Full Name" --institution MINAGRI --role-title "Director of Land Affairs"
```

They can then be chosen as owner on the update card. Every open item needs an owner who is a person (rule B08), so add the owners named in the seed before the data refresh.

## 6. Approvals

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

**The approvals screen** (`/approvals`) lists what each person may approve, worked out by the same database rules as approval (`approvable_submissions()`, `can_i_approve()`). Approvers see the quality score and points of the submission they are approving (decision 34) and can open its files through 60-second links (decision 35); per-user data quality stays private. "Nothing changed" confirmations can be approved together (decision 37). When a submission passes the gate, everyone who may approve it gets an in-app notice (decision 36).

**For developers.** The payload format and error codes are described at the top of `db/migrations/0005_approval_workflow.sql`. Functions whose comment starts with `internal:` cannot be called by signed-in users.

## 7. The data quality gate

Every submission goes through the gate before anyone can approve it (docs/03). The rules, their weights, messages and the pass mark live in `rules/dq_rules.v1.json` and, once loaded, in the `dq_rulesets` table. The checks themselves are in `src/lib/gate/` (one function per rule ID); the server run is in `src/lib/gate-server/`.

- **Pass** = no file or blocking failures, and a quality score of at least the threshold (80). The score is rounded half up to one decimal, so 79.95 passes.
- **Order:** file rules (uploads only; any failure stops the run), auto-fixes (spaces, letter case), blocking rules, scored rules.
- **Every attempt is logged,** pass or reject: `dq_runs` (score, threshold, rule set version, attempt number, link to the previous attempt) and `dq_findings` (each gap, in English and French). A rejected submission keeps its rows so the person can fix and retry.
- **Auto-fixes are saved** into the submission, so approval applies exactly what passed.
- **The database rule set is authoritative.** The server refuses to run if the current rule set has a rule the code does not implement, or the other way round.
- **Staleness (Q23)** does not count at the gate (decision 20).
- **Owners (B08):** open items need an owner who is a person in the system. Add owners with the SOP for new users; people who will not sign in can be added as people without an account (a page for this comes with the users admin, build step 11).

Changing a rule means a new rule set version, tested and approved by the Project Lead (docs/03 section 9). Every rule has a passing and a failing example in `tests/dq/fixtures/`; add or update them with any change.

## 8. Evidence files

Evidence files are kept in S3-compatible storage: Supabase Storage today, any S3 store (MinIO, AWS) later, by changing the `S3_*` settings only. The bucket is private.

- Files arrive by resumable upload (the tus protocol at `/api/uploads`) as `incoming-…` objects. The server then checks each one: its type from its own bytes, no macros, at most 10 MB. It stores the checked file as `evidence/{year}/{sha256}.{ext}` (decision 25) and records it in `evidence_uploads`. Duplicate files are caught by their fingerprint.
- A file becomes an evidence item only when the update it came with is approved.
- Files open through signed links that expire after 60 seconds, issued only to people whose row-level security lets them see that evidence.
- `S3_PUBLIC_ENDPOINT` is the address browsers use for those links, if it differs from the address the server uses.
- Uploads never attached or approved are left as `incoming-…` objects; a scheduled clean-up comes in build step 12.
- **Hosting note:** with more than one app server, resumable uploads need a shared lock and cache (for example Redis). One server is fine for the prototype.

## 9. Bulk upload

- Every uploaded file is kept, unchanged, in private storage as `uploads/{year}/{sha256}.{ext}`, and recorded in `upload_batches` (file name, fingerprint, size, template version, sheets, uploader, reported_by emails). Every attempt is logged, including files that fail the file rules.
- Files are opened safely: a workbook is inspected before it is unpacked, and refused if it would unpack to more than 50 MB or 1,000 parts. Formulas are noted, never calculated. At most 2,001 rows per sheet are read.
- Excel is read with SheetJS 0.20.3, installed from cdn.sheetjs.com and pinned by checksum (decision 26). To upgrade, install the new version from the same place and run every test.
- Mapping from template columns to the database is in `src/lib/bulk/map.ts`; a test fails if a template column has no mapping. Indicator values are matched on indicator, reform and period; new ones are stored as Monthly values.
- The template and its manifest change together with the rule set (docs/03 section 9). The current template is served from the upload page.

## 10. Entering for someone else

- Only programme admins (and super_admin) can enter updates for someone else (decision 30). The database enforces this: other roles cannot create on-behalf submissions, and approval refuses per-row reporters in their uploads.
- Each on-behalf entry records the person, how and when it was received, an optional note and an optional file showing the instruction (decisions 31 and 32). The audit log records the person for every change.
- In bulk uploads by the Secretariat, each row's reported_by_email becomes that row's person (decision 33): the audit log, the scope check (B11) and four-eyes all work per row.
- The person is sent a notice (`entered_on_behalf`) when the entry passes the gate. Emails go out once the scheduled jobs exist (build step 12).
- Items show "Last updated …, entered by A for B" from the audit log, through `item_last_update()`, for internal users only.

## 11. Views and sample data

- The Executive and Pathway views read the same database views (`v_reform_summary`, `v_delivery_flags`) through row-level security, so numbers match everywhere. They are rendered on the server with no page JavaScript; an automated test checks each loads within 8 seconds and under 150 KB on a phone over Slow 3G (decision 41).
- The quality trend (`quality_trend()`) is an average across everyone, never per person.
- **Sample RA1 structure (decision 39).** If the real RA1 structure is not available for a demo:

  ```bash
  npm run sample:load
  ```

  loads two sample workstreams with deliverables, activities and milestones, owned by three sample people, all flagged `is_sample` and shown as "Sample" on every screen. It refuses to run if any of its IDs is already used. Remove it, and everything linked to it, before loading the real structure:

  ```bash
  npm run sample:remove
  ```

## 12. Tests

| Command | What it checks |
|---|---|
| `npm test` | Unit tests, including every data quality rule's passing and failing example (no database needed) |
| `npm run test:db` | Database tests against `DATABASE_URL`: the seed, row-level security for every role, and the approval chain. Run `npm run db:reset` first. |
| `npm run typecheck` | TypeScript and Astro types (strict) |
| `npm run lint` | Code style and common mistakes |
| `npm run check:bundle` | Client JavaScript stays under 300 KB compressed. Run `npm run build` first. |
| `npm run test:e2e` | A real browser signs in, sets up MFA, switches language, updates items, keeps drafts, uploads evidence, uses the card without JavaScript, runs bulk uploads, enters updates for someone else, approves, and checks the views on Slow 3G. The tests build and start their own server on port 4329, so a running `npm run dev` does not interfere. Needs `supabase start`, `npm run db:reset` and `npm run storage:setup` first. The first time, run `npx playwright install chromium`. These tests change the local data, so run `npm run db:reset` before `npm run test:db` afterwards. |

GitHub Actions runs all of these on every push and pull request: the database tests on fresh Postgres 15 and 17, and the database and end-to-end tests again on a local Supabase stack.
