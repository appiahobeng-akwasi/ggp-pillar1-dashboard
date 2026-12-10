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
| `npm run seed:revised` | Rebuilds the revised seed (`db/seed/0120…`) from `seed/revised_2026_11`. With `-- --import <workbook.xlsx>` it first re-reads the revised workbook and rewrites those files and their transformation log | Files only; no database |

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

**Replacing the reform records (decision 138).** Seed `0120` removes the earlier reform records and loads the revised structure. On a database where people have already submitted updates it stops with a message and changes nothing. To let it run: back the database up (`npm run backup`), agree the change with the Project Lead, tell the users, then run the migration once with `PGOPTIONS="-c app.allow_reform_reset=yes"`. Updates still waiting for approval are withdrawn, open escalations and reminders are cleared, and every user's reform scope is removed, because RA1 and RA2 now mean different reforms: set the scopes again afterwards.

Two more things before that run. First, merge the revised seed to the main branch only when the reset of the hosted database has been agreed: until the reset has run, every `npm run db:migrate` against that database applies the newer migrations and then stops on seed `0120` with an error, which blocks the usual release routine. Second, the reset removes the evidence records but not their files. List the files in evidence storage with the backup, and decide for each whether it is removed or kept for the record; a file left behind has nothing pointing at it, and some are Restricted.
4. To move existing data, run `npm run backup` against the old host and `npm run restore -- <folder> --to <new database>` instead of step 3 (section 14, and the SOP [Backup and restore](sops/backup-and-restore.md)).

No code changes are needed. Supabase-specific code (sign-in, and file storage later) stays in `src/lib/platform/`.

Known gap before a move away from Supabase: the app reads data as the database role `authenticated`, which Supabase creates. Another host needs that role created first. A script for this will be added with the hosting decision.

## 4. Signing in

People sign in with a one-time link sent to their email address. Any email service works (Gmail, Yahoo, Outlook, a work address). There are no passwords.

- **Only listed people can sign in.** The list is the `app_users` table. Someone not on it sees the same "check your email" message as everyone else, so the form cannot be used to find out who is registered, but no email is sent. Supabase itself also refuses to create a sign-in for an unlisted email (the sign-in hook).
- **The link works once and expires after one hour.** It can be opened on a different device from the one that asked for it (decision 18). Opening it shows a "Sign in" button; the link is only used when the button is pressed, so email security scanners cannot use it up first.
- **Asking twice too quickly is refused.** Supabase allows one link per address per second locally and per 60 seconds on a hosted project. The person sees "Wait a minute, then try again".
- **MFA for admins.** super_admin and programme_admin must set up an authenticator app on first sign-in and enter a code at every sign-in. Until they do, the database gives them no access at all (decision 17), not just a blocked page. A super administrator resets a lost app on the users page (section 5).
- **Language.** The EN | FR choice of a signed-in person is saved to their profile and follows them to any device.
- **Sessions** are kept in secure cookies that page scripts cannot read. The browser never talks to Supabase directly.
- **Only an emailed link signs anyone in** (decision 127). Supabase's own address would also accept a password for a listed email; the app and the database ignore any session not started by a link.
- **Sessions close when unused**: after 14 days for everyone, after 24 hours for administrators (`SESSION_IDLE_DAYS`, `ADMIN_SESSION_IDLE_HOURS`). Signing out, or **Reset authenticator app** on an administrator, closes their sessions at once on every device.
- **Limits** (per 15 minutes unless said): 5 sign-in links per email address per hour, 20 per network address; 60 links opened per network address; 10 authenticator codes per account.

The sign-in email is sent by Supabase in both languages. Its text comes from `src/i18n`; after changing an `email.*` string, run `npm run build:email-templates` and restart Supabase. On the hosted project, run `npm run hosted:email-template` in a terminal once the change is live: it asks for a Supabase access token (Account, Access tokens, one day expiry, with Auth config set to Read and write; delete it afterwards) and uploads the email for both **Magic link** and **Confirm signup**, without touching anything else. You can also paste the file's contents into the Supabase dashboard under Authentication, Emails, for both. Until then the hosted sign-in email keeps its old look. Every email shows the programme's logo on a white letterhead at its top (decisions 186 and 201).

**How emails look (decisions 171 and 201).** Every email the dashboard sends uses one layout, `src/lib/email/brand.ts`: the user guides' green page; a white letterhead with the programme's logo and the GGP Component 1 pill; a deep green band with a capitalised kicker and the title; the message on a lighter green card with white buttons, pale sage rows and a highlighted key line; and a footer under the card. It is tables and inline styles only (email clients ignore style sheets), with no web fonts; the one image is the logo, linked from the dashboard, so each email stays small. Build any new email with it. The review pack uses the same colours in `src/styles/pack.css`.

**Emails when someone is named (decision 171).** Notices that name a person (made owner, chosen approver, update approved or returned, update entered for them, training suggested) are emailed by `src/lib/notices/tagged-send.ts`. After any form a signed-in person sends, sending starts for the newest notices of up to five people; the response does not wait for it, so a slow mail server never holds up a form. The hourly tick is the durable route: it sends everything else, including any send the host cut off (its claim lapses after 15 minutes). One email per person, at most once per notice, tried again up to three times if the mail server refuses it. Only notices from the last 24 hours are sent, and only to active accounts. Owner notices come from triggers added in migration 0042; changes with no actor (seed files, scripts) and people naming themselves give none.

For a hosted Supabase project, set its Site URL to the app's address, add `<app address>/auth/confirm` to the allowed redirect URLs, upload `supabase/templates/sign_in.html` as the magic link and confirm signup templates, enable TOTP MFA, point the "before user created" hook at `public.hook_before_user_created`, and set up an email provider (SMTP). Supabase's built-in email service is for testing only.

## 5. Users and access

**Users** in the menu (programme and super administrators). Use the SOP [Onboarding a new user](sops/onboarding-a-new-user.md).

- **Add a user** opens a panel on the right, over the list. Enter the email, name, institution and language, choose the **Kind of user** (programme staff, institution, Monitoring & Evaluation officer or administrator), then choose what they can do on each reform: *No access*, *View only*, *Edit* or *Edit and approve*. For one reform only, choose *Edit* on that reform and leave the rest. The line under the grid says which role the choices are saved as. **Send invitation** saves the account and emails the person.
- **The invitation** (decision 157). The email says who added them, their role, where to sign in and by when. It holds no link that signs anyone in. The person has 48 hours to sign in for the first time; after that the invitation lapses and the address counts as not registered until you select **Send the invitation again** on their page. The **Status** column reads *Invited, until* a date, *Invitation lapsed*, *Active*, *Turned off*, or *Not signed in yet* (an account with no time limit: added before invitations or from the command line). An account that has signed in once never lapses. The email goes through the mail server in `SMTP_HOST`; with none set, the page says so and you tell the person yourself. To change the 48 hours, change `INVITE_HOURS` in `src/lib/admin/invitation.ts`.
- **How the choices are saved.** The access rules have not changed: the form picks one of the seven roles below and the reforms that go with it (`src/lib/admin/access-choice.ts`). Programme staff who edit nowhere are saved as Viewer (internal); who edit somewhere, as Contributor for those reforms; who approve somewhere, as Reform lead, approving only where *Edit and approve* was chosen. An institution is saved as Viewer (government counterpart) for the reforms set to *View only*. Programme staff read every reform, so *No access* is offered to institutions only; an institution given *Edit* is refused with a message.
- **A reform lead who approves for no reform** has no matching choice. Their page warns that saving the form makes them a contributor.
- **Institution:** the organisation the person belongs to, chosen from the list of institutions. The list of users shows it. It is a label only: the role and the reforms ticked decide what someone reads and changes, never the institution. Only a super administrator can add an institution to the list, and there is no page for that yet.
- **What each role may do:** the form lists it under the role, in the words of the matrix below.
- **Edit:** open the person from the list. Changing the email unlinks the old address, so only the new one can sign in.
- **Turn off an account** when someone leaves. They are signed out at their next click. Nothing they did is deleted, and you can turn the account on again.
- **Reset an authenticator app** (super administrators only): when an administrator loses their phone. They set up a new app at their next sign-in.
- **Changes to this account** at the bottom lists every change, who made it and when (from the audit log).

The database refuses, whatever page or tool is used (decision 42):

| Code | Refusal |
|---|---|
| U01 | Changing your own role or turning off your own account. Ask another administrator. |
| U02 | A programme administrator creating or changing a super administrator. |
| U03 | Setting the sign-in link by hand. It is set when the person signs in. |
| U04 | Deleting an account. Turn it off instead. |
| U05 | Leaving no active super administrator. Add another one first. |

The authenticator column and resets need `SUPABASE_SECRET_KEY` on the server (see `.env.example`). Without it, they show as unknown and resets are refused with a clear message.

### Roles and what each may do (the role and access matrix)

This is the user-role matrix of the Revised Scope of Work (deliverable D6). It was worked out from the access rules in the database (the policies and functions in `db/migrations`), which decide who reads and changes what. The pages only hide what the database would refuse. `tests/db/role-matrix.test.ts` proves each row for each role; if a rule changes, change the test and this table together (decision 151).

The scope names five roles. The system has seven role codes:

| Role in the Revised Scope | Role on screen | Code |
|---|---|---|
| System Administrator | Super administrator | `super_admin` |
| Reform Validator / Approver | Programme administrator (any reform); Reform lead (their reforms, where *Approves for* is ticked) | `programme_admin`, `reform_lead` |
| Reform Data Contributor | Contributor | `contributor` |
| Management User | Viewer (internal) | `viewer_internal` |
| External / Institutional Viewer | Viewer (government counterpart) | `viewer_counterpart` |
| (not in the scope) | Monitoring & Evaluation officer: indicator values and evidence | `merl_officer` |

A programme administrator also manages users, which the scope gives to the System Administrator. Only a super administrator changes rule sets and list values.

**What each role reads.** "All" means every reform. "Own" means the reforms ticked for that person.

| Reads | Super administrator | Programme administrator | Reform lead | Contributor | Monitoring & Evaluation officer | Viewer (internal) | Viewer (government counterpart) |
|---|---|---|---|---|---|---|---|
| Reforms, workstreams, instruments, activities, milestones, stages, date changes | All | All | All | All | All | All | Own reforms, and programme-wide milestones |
| Risks, decisions and actions | All | All | All | All | All | All | Own reforms, without any person's name or internal note (proposed, decision 149) |
| Evidence register | All | All | All | All | All | All | Public: all. External, on own reforms: entry and file. Restricted, on own reforms: the entry only (proposed). Internal or rejected: none |
| Adaptations, readiness, who does what, review calendar and packs, Programme Director's list, dependencies, indicators and their values, learning log, monthly snapshots | All | All | All | All | All | All | None |
| People and institutions | All | All | All | All | All | All | None |
| List labels, stage names, rule sets | All | All | All | All | All | All | All |
| Updates sent (submissions) | All | All | Own; and those sent for approval in own reforms | Own | Own; and indicator values sent for approval | None | None |
| Data quality runs and findings | All | All | Own | Own | Own | None | None |
| Notices | All | All | Own | Own | Own | Own | Own |
| Accounts and the reforms ticked for each | All | All | Own | Own | Own | Own | Own |
| Audit log, access log (Activity), error log, scheduled tasks | Yes | Yes | No | No | No | No | No |
| File inventory (Files) | All kinds | All kinds | No | No | Approved evidence only (decision 222) | No | No |

**What each role changes.** Nobody but a super administrator changes a record directly. Everyone else sends an update, which passes the data quality gate and is approved by someone else.

| Changes | Super administrator | Programme administrator | Reform lead | Contributor | Monitoring & Evaluation officer | Viewer (internal) | Viewer (government counterpart) |
|---|---|---|---|---|---|---|---|
| Send an update | Any | Any | Own reforms | Own reforms | Indicator values and evidence | No | No |
| Enter an update for someone else | Yes | Yes | No | No | No | No | No |
| Bulk upload (the server checks the role, then the gate checks each row) | Yes | Yes | Own reforms | No | Indicator values and evidence | No | No |
| Approve an update (never their own) | Break-glass only, with a reason, logged | Any reform | Own reforms where *Approves for* is ticked; not indicator values | No | Indicator values only | No | No |
| Change a record directly, without an update | Yes, logged | No | No | No | No | No | No |
| Add or change users, the reforms ticked for them, and people without accounts | Yes | Yes, but not a super administrator | No | No | No | No | No |
| Prepare a review pack | Yes | Yes | No | No | No | No | No |
| Rule sets, list values and log retention | Yes | No | No | No | No | No | No |
| Second sign-in step (authenticator app) | Required | Required | No | No | No | No | No |

**Giving a counterpart their reforms.** A counterpart sees only the reforms chosen for them. On **Users and access**, open the person (or **Add a user**), choose the kind **Institution (government counterpart)**, set *View only* on each of their reforms and save. From the command line: `npm run users:add -- --email name@example.org --name "Full Name" --role viewer_counterpart --scope RA1`. The revised reform structure of 18 Nov 2026 cleared every tick, because RA1 and RA2 changed meaning (decision 138). Tick the reforms again for every reform lead, contributor and counterpart. A counterpart with no reform ticked sees no reform, risk, decision or action.

**What a counterpart reads is a proposal.** Risks, decisions, actions and evidence entries for counterparts (migration 0038, decision 149) wait for the Project Lead's confirmation (open question 51). The tables themselves stay closed to them: they read the shared columns through `v_risk_register`, `v_decision_log`, `v_action_list` and `v_evidence_register`. To add a field a counterpart may read, add it to the matching `counterpart_...()` function and view in a new migration, with a test. Never give counterparts a read policy on `risks`, `decisions`, `actions` or `evidence_items`: a policy hands over the whole row, with names, comments and file paths.

The command line still works, for example to add the first super administrator on a new database:

```bash
npm run users:add -- --email name@gmail.com --name "Full Name" --role reform_lead --scope RA1:approve
```

**People without accounts** (owners who will not sign in, decision 24): **Users**, then **People without accounts**. Add them with a name, and an email if bulk uploads will name them. Untick *Active* when they leave: they stay on the items they owned. **Give access** on their page turns them into a user. `npm run people:add` does the same from the command line. Every open item needs an owner who is a person (rule B08), so add the owners named in the seed before the data refresh.

## 6. Approvals

Nobody changes programme data directly. Every change is a submission: it passes the data quality gate, then a second person approves it. The database enforces this, not the screens. The approval screens come in a later build step; the rules below already apply.

Who may approve:

| Role | May approve |
|---|---|
| programme_admin | Any reform, and programme-wide items |
| reform_lead | Their own reforms, where their scope has "can approve" ticked. Not indicator values |
| merl_officer | Indicator values, for every reform |
| super_admin | Any reform, and programme-wide items, as a programme administrator (decision 188); break-glass for what the usual rules refuse (see below) |
| contributor, viewers | Nothing |

Rules applied at the moment of approval:

- Nobody approves their own submission, or one entered on their behalf.
- The submission must have passed the gate on the current rule set. If its content changes after the gate, it must pass the gate again.
- The checks that depend on live data run again: everything referred to still exists (B03), the submitter may still change that reform (B11), and the reporting period is still open (B12). If one fails, nothing is applied and the update goes straight back to the sender with the reason (decision 190): the approver does not have to return it by hand.
- All rows are saved, or none are.
- Each change is written to the audit log with who made it, who it was entered for and which submission it came from. The approval itself is logged too.
- The submitter gets a notice when their submission is approved or returned.

To return a submission, the approver must say what needs fixing. Submitters can withdraw anything not yet approved.

**The sender chooses the approver** (decision 168, migration 0041). Every form that sends for approval has a **Send to** list of the people who may approve that update (`approver_candidates()`), never the sender or the person it was entered for. The choice is stored in `submissions.assigned_approver`. Only that person is told (`notify_approvers()`), sees it in **Approvals** and may approve or return it; a programme administrator may act as the backup, and a super administrator's break-glass approval is unchanged. Anyone else is refused with W11. The choice can be made only while the update is a draft. An update with no choice (a bulk upload, the one-click **Nothing changed** in the My items panel, or one sent before this) goes to every eligible approver, as before.

**Installing as an app** (decision 169). `public/manifest.webmanifest`, `public/offline.html`, `public/sw.js` and the icons in `public/icons/` are generated by `npm run build:app-files` from the i18n catalogues and the leaf; a unit test fails if they are out of date. The service worker registers on HTTPS only. It stores only the offline page and answers only page loads that fail, so nothing signed-in is kept on a device. The security policy allows `manifest-src` and `worker-src` from the site itself.

**Break-glass.** A super_admin approves everyday updates like a programme administrator (decision 188). In an emergency they can also approve what the usual rules refuse, their own submission included, by choosing break-glass and giving a reason. The reason is stored on the submission and in the audit log. Review every break-glass approval at the next weekly review.

**Who sees submissions.** Submitters see their own. Reform leads see those touching their reforms. Monitoring & Evaluation officers see those with indicator values. Admins see all. Per-user data quality figures are visible only to that user and to admins.

**The approvals screen** (`/approvals`) lists what each person may approve, worked out by the same database rules as approval (`approvable_submissions()`, `can_i_approve()`). Approvers see the quality score and points of the submission they are approving (decision 34) and can open its files through 60-second links (decision 35); per-user data quality stays private. "Nothing changed" confirmations can be approved together (decision 37). When a submission passes the gate, everyone who may approve it gets an in-app notice (decision 36).

**Single records sent from a screen (decisions 152 to 156).** Approvers now also receive single records added on screen (a workstream, reform instrument, activity or milestone) and, from the update card, changes to a record's name, type or start date. Their duties do not change: read what is proposed, approve or return. Two things to look for. A new record shows **New item** and has no current values: check where it belongs first (the workstream, instrument or reform is shown by ID and name), because that decides which reform it counts under and what ID it gets. A renamed record keeps its ID and its history: return a rename that is really a different piece of work, and ask for a new record instead. A reform's own details (names, lead institutions, scope note) can be proposed from **Edit reform details** on the reform's Pathway view; a reform lead with the right to approve, or an administrator, approves them like anything else. The form is offered only while the rule set in force checks a reform's details, which draft rule set 1.4.0 does (docs/03 section 9; docs/07 open questions 67 and 72): if an earlier rule set is made current, the form closes and says so. A submission can never add a reform or change a reform's code, stage or rating: the database refuses (W07).

**For developers.** The payload format and error codes are described at the top of `db/migrations/0005_approval_workflow.sql`. Functions whose comment starts with `internal:` cannot be called by signed-in users.

## 7. The data quality gate

Every submission goes through the gate before anyone can approve it (docs/03). The rules, their weights, messages and the pass mark live in `rules/dq_rules.v1.json` and, once loaded, in the `dq_rulesets` table. The checks themselves are in `src/lib/gate/` (one function per rule ID); the server run is in `src/lib/gate-server/`.

- **Pass** = no file or blocking failures, and a quality score of at least the threshold (80). The score is rounded half up to one decimal, so 79.95 passes.
- **Order:** file rules (uploads only; any failure stops the run), auto-fixes (spaces, letter case), blocking rules, scored rules.
- **Every attempt is logged,** pass or reject: `dq_runs` (score, threshold, rule set version, attempt number, link to the previous attempt) and `dq_findings` (each gap, in English and French). A rejected submission keeps its rows so the person can fix and retry.
- **Auto-fixes are saved** into the submission, so approval applies exactly what passed.
- **The database rule set is authoritative.** The server refuses to run if the current rule set has a rule the code does not implement. A rule the code implements but an earlier rule set does not name is not run, so the code can go live before the database publishes a new rule set (decision 191).
- **Stages in order (B18 and B19, rule set 1.5.0, decision 191):** a stage starts only when the stages before it are complete, and is completed only when its stage gate is met with a go decision. The database checks again at approval; a stage no longer ready goes back to the sender. Records already stored are not changed, and a maintenance script run as the server (which applies no update) is not bound. When rule set 1.5.0 is made current, updates already waiting for approval go back to their senders to be sent again (W03).
- **Locked cells of the pre-filled template (B20, rule set 1.6.0, decision 205, approved by the Project Lead on 4 Dec 2026):** a row of an item listed in a pre-filled file must keep the reform, parent and name the file had when it was downloaded (its hidden Baseline sheet). This catches a lock lifted outside Excel. New rows, the blank template, CSV files and the update card are not checked: people rename an item on its update card and move it with the blank template. What is locked is the rule's `locked_columns` setting; if the template ever locks other columns, change both together (`tests/dq/ruleset-1-6-0.test.ts` checks that they match). When rule set 1.6.0 is made current, updates already waiting for approval go back to their senders to be sent again (W03).
- **B09 says what is missing (rule set 1.6.1, decision 211, approved by the Project Lead on 4 Dec 2026):** an item marked complete is told whether it lacks its evidence, its completion date, or both, where 1.6.0 said "no evidence or completion date" in every case. Only the messages change. A rule can carry messages for particular failures (`message_variants` in the rules file, each in English and French); a run under a rule set without them gets the rule's own message. Seed `0110_rule_set_1_6_1.sql` makes it current; until a database has loaded it, the update card's check uses the new messages and the gate the old one. Loading it sends updates waiting for approval back to their senders (W03).
- **Staleness (Q23)** does not count at the gate (decision 20).
- **Owners (B08, rule set 1.4.0, decision 147):** an open item needs an owner. For a workstream, instrument, activity or milestone that is an institution or a named person; the institution may be the item's own, or the one of its instrument, then of its workstream. A risk or an action needs a named person. A named person must be in the system: add owners on the users page; people who will not sign in go under **People without accounts** (section 5). The **Exceptions** tab on My items still lists open items with no named person, even where an institution owns them, because someone has to send the update.
- **Institutional owner and kind of instrument (decision 143).** `owner_institution` (workstreams, deliverables, activities, milestones) is free text, checked by B14; `instrument_type` (deliverables) is a choice from the `instrument_type` list in `lookup_values`, checked by B04. Neither needed a new rule. From rule set 1.4.0 an institution's name is at most 200 characters. Both are listed in `submission_entities.writable_columns` (migration 0036) and in `src/lib/gate/entities.ts`; a database test checks the two agree. To add a kind of instrument, add it to the list and to the CHECK on `deliverables.instrument_type` in one migration, with English and French labels. Bulk uploads carry both fields in template 1.2.0, not in 1.1.0 (section 9).

Changing a rule means a new rule set version, tested and approved by the Project Lead (docs/03 section 9). Every rule has a passing and a failing example in `tests/dq/fixtures/`; add or update them with any change. A new rule also needs a short name in `src/i18n/en.json` and `fr.json` under `rules` (a test checks this). To publish a new version: raise `ruleset_version` and update `checksum_sha256_of_rules` in the rules file, run `npm run build:ruleset-seed` (it writes `db/seed/0110_rule_set_<version>.sql`, a new file per version), then `npm run db:migrate` locally and on the hosted database. Updates waiting for approval must be sent through the gate again on the new version before they can be approved. Rule set 1.1.0 added B17 (a new planned date needs a reason, decision 107). Rule set 1.2.0 added Q25 (acceptance criteria on deliverables and decision-gate milestones, decision 110; web routes only until the bulk template has the column) and Q26 (a stage gate decision gives its reason, decision 109). Rule set 1.3.0 lets Q25 run on bulk uploads too, now that template 1.1.0 has the column (decision 114). Rule set 1.4.0 lets an institution stand as the owner of an open item (B08) and limits an institution's name to 200 characters (B14); it is a draft until the Project Lead approves it (decision 147; docs/03 section 9 has the table of what changed).

A rule set can give a rule a setting, in `params` on the rule in the rules file: `owner` on B08 and `max_length` on B14 are the two the checks read. A setting the checks do not know stops the rule set from loading, so do not add one without the code that reads it. Controlled lists are not in the rule set: they are the active rows of `lookup_values`, and a new value there is accepted by the gate at once.

### The data quality page

**Data quality** in the menu (programme and super administrators). Filter by period (Kinshasa months), how the update was sent, reform and person.

The page opens with four tiles (average score against the pass mark, first-time pass rate, attempts and rejected attempts), then the trend beside **Needs attention**: a numbered to-do list, most pressing first (decision 163). Each item says what is wrong and what to do, with the button that does it: the score under the pass mark (**See which checks stop updates**), a person to help (**Send a training notice**, **See their attempts**, **Read the check**), a check that stops updates often (**Read the check**, **See examples**, and for B08 *No owner*, **Find items with no owner**) and items not confirmed for 30 days (**See who owns them**). A check that stops more than 30% of the people sending updates comes first and is marked as possibly unclear: review it before training anyone. The detail sits in five tabs: **By person**, **Checks**, **Time to fix**, **Stale items** and **All attempts** (decision 90). The filters keep the tab you are on.

- **Trend:** the last 12 months of average score (solid) and first-time pass rate (dashed).
- **Training suggested:** people whose last five submissions passed first time less than 60% of the time, with the three checks that failed most. **Send a training notice** puts an in-app notice in their Notices naming those checks (once a day at most). Talk to them as well: the notice is a prompt, not the training.
- **By person:** listed by name, never ranked. Do not share these figures beyond the person and the administrators (docs/03 section 8).
- **Checks that fail most, by month:** with an example message. A check marked *Review this check first* failed for more than 30% of the people who sent updates that month: fix the wording, the template or the form before training anyone, and log the decision.
- **Time to fix:** updates checked, fixed after a rejection, not passed yet, the median hours to fix and the average attempts.
- **Stale items by owner:** open items not confirmed for over 30 days. The owner's name opens the Pathway view showing that person's items. This link is the only way to list one person's items there: the filter on Pathway itself is by institutional owner (decision 146).
- **All attempts:** every gate attempt, passed or not. Bulk upload attempts open the upload.

Everyone else sees only their own figures, under **My data quality**.

## 8. Evidence files

Evidence files are kept in S3-compatible storage: Supabase Storage today, any S3 store (MinIO, AWS) later, by changing the `S3_*` settings only. The bucket is private.

- Files arrive by resumable upload (the tus protocol at `/api/uploads`) as `incoming-…` objects. The server then checks each one: its type from its own bytes, no macros, at most 10 MB. It stores the checked file as `evidence/{year}/{sha256}.{ext}` (decision 25) and records it in `evidence_uploads`. Duplicate files are caught by their fingerprint.
- A file becomes an evidence item only when the update it came with is approved.
- **Download** is a signed link that expires after 60 seconds and always saves the file. It is issued only to people whose row-level security lets them see that evidence.
- **Previews (decision 214).** A reader sees a file in the page on the approval page, the Evidence validation page and the evidence item's own page (`/evidence/{id}/view`), only after asking for it. Every preview request looks the file up as the reader first, so it is refused (404) wherever the download is.
  - A photo or PDF is sent through the app (`?inline=1` on the file's address), never from the file store's own address, with `private, no-store`. It is sent only if its first bytes match its name; otherwise the reader gets the download. A PDF is the one response sent with `X-Frame-Options: SAMEORIGIN` and `frame-ancestors 'self'`, so this site can frame it; every page keeps `DENY`.
  - An Excel workbook is read on the server and shown as a table: 100 rows, 20 columns and 20 sheets at most, one sheet a request, saved values only. A Word document is shown as text only: 300 blocks or 40,000 characters at most. The limits are `SHEET_LIMITS` and `DOCUMENT_LIMITS` in `src/lib/evidence/preview.ts`. Nothing from either file reaches the browser except escaped text.
  - Reading a workbook or Word file for a preview holds up to 10 MB in the server's memory for that request. Photos and PDFs are streamed.
  - No file is sent to a third-party viewer.
- `S3_PUBLIC_ENDPOINT` is the address browsers use for those links, if it differs from the address the server uses.
- Uploads never attached or approved are left as `incoming-…` objects. There is no clean-up of them yet (open question 36); they are small in number on a trial, and they are included in each backup.
- **Hosting note:** with more than one app server, resumable uploads need a shared lock and cache (for example Redis). One server is fine for the prototype.

## 9. Bulk upload

- Every uploaded file is kept, unchanged, in private storage as `uploads/{year}/{sha256}.{ext}`, and recorded in `upload_batches` (file name, fingerprint, size, template version, sheets, uploader, reported_by emails). Every attempt is logged, including files that fail the file rules.
- Files are opened safely: a workbook is inspected before it is unpacked, and refused if it would unpack to more than 50 MB or 1,000 parts. Formulas are noted, never calculated. At most 2,001 rows per sheet are read.
- Excel is read with SheetJS 0.20.3, installed from cdn.sheetjs.com and pinned by checksum (decision 26). To upgrade, install the new version from the same place and run every test.
- Mapping from template columns to the database is in `src/lib/bulk/map.ts`; a test fails if a template column has no mapping. Indicator values are matched on indicator, reform and period; new ones are stored as Monthly values.
- **The pre-filled template (decision 177)** is built on each download by `src/pages/uploads/template.xlsx.ts` from the offered template file (`src/lib/bulk/personal-template.ts`, data from `personal-template-data.ts`). It edits the template's own XML, so drop-downs and notes stay; it adds the README mark (`README!A4` = "Pre-filled for") and the New_IDs sheet. Since decision 203 it also locks the file down, without macros. Cells people fill in are yellow (`FFF2CC`) and unlocked; the item's ID, reform, parent and name are grey (`D9D9D9`) and locked. Every data sheet is coloured, and each column's default style is open, so the empty rows below the data take new items. Every sheet is protected (people may still format, sort and filter, but not insert or delete rows) and the workbook's structure is locked. The protection uses a SHA-512 hash of a random password that was thrown away, so nobody holds a password: to change what is locked, change the code and let people download again. Each drop-down or date check explains itself in the person's language when the cell is selected and when a value is refused (`bulk.workbook.*` in the i18n files). The parent columns (Deliverables.workstream_id, Activities.deliverable_id, Milestones.deliverable_id) offer the person's own items and the ID columns suggest free IDs. Both only warn, because a parent may be added further up the same file and an ID may be typed; B03 and B11 check them on upload. These lists are written to the Lists sheet after the template's own, under defined names `L_my_*` and `L_free_*`. The lock is Excel's: some other apps ignore it, so the upload checks and the approval are still what protect the data. Changes to locked columns are refused by rule B20 (rule set 1.6.0, decision 205). `bulk/read.ts` reads the mark; `bulk/process.ts` then leaves out rows that change nothing (`unchangedRow`). The template files are bundled into the server as bytes (`assetsInclude: ['**/*.xlsx']` in `astro.config.mjs` and `vitest.config.ts`). When a new template version is offered, nothing here changes: it builds from whatever `offered_version` names.
- The template and its manifest change together with the rule set (docs/03 section 9). Template 1.1.0 was built from 1.0.0 by `python3 scripts/templates/build_1_1_0.py`, and 1.2.0 from 1.1.0 by `python3 scripts/templates/build_1_2_0.py`. Both keep the drop-down lists, frozen headings and styles. Follow the same pattern for a later version: add columns only at the end of a sheet and never rename or move a heading (the Revised Scope of Work, section 16), so a column keeps its letter in every version.
- **Two template versions are accepted: 1.1.0 and 1.2.0** (decision 148). 1.2.0 adds `owner_institution` at the end of Workstreams, Deliverables, Activities and Milestones, `instrument_type` at the end of Deliverables with a drop-down, and six more workstream types in the list. A file must have the headings of the version on its README sheet. A 1.1.0 file works as before; the preview shows only the columns the file has.
- **`templates/template_manifest.v1.json` is the one description of the template.** `sheets` and `lists` describe the newest version; `columns_added` says which columns each version added, so an earlier version is the newest one without them; `accepted_versions` are the versions uploads accept. Tests check that each template file has exactly the headings the manifest gives its version.
- **Which template people download** is one setting: `offered_version` in the manifest. It is `"1.1.0"` until the Project Lead agrees to the new columns (open question 45). To offer 1.2.0, change that one value to `"1.2.0"`, run the tests (two say which version is offered: one in `tests/unit/bulk.test.ts`, one in `tests/e2e/bulk-upload.spec.ts`; change them with it), and deploy. The upload page and the **New** menu both follow it. Then update the user guide and tell uploaders; 1.1.0 files are still accepted afterwards.
- To stop accepting an old version, take it out of `accepted_versions` and delete its test cases. Do this only once nobody still holds a file in that version.

Administrators can run `npm run workplan:convert -- "work plan.xlsx"` to get the same bulk upload file as **Convert a work plan**. Add `--deliverable DL-RA3-001` to set the deliverable for empty **Livrable** cells, `--lang fr` for a French check sheet (English by default), or `--out upload.xlsx` to choose the output path. The command reads the database set in `.env` in a read-only transaction. Set `ENV_FILE=.env.hosted` before the command to use the database in that file. It saves the upload file beside the work plan by default and prints the check sheet summary. Ask partners to put deliverable IDs in **Livrable** and email addresses in **Responsable** where they can. Follow the [work plan procedure](sops/converting-a-partner-work-plan.md) to check and upload the file.

## 10. Entering for someone else

- Only programme admins (and super_admin) can enter updates for someone else (decision 30). The database enforces this: other roles cannot create on-behalf submissions, and approval refuses per-row reporters in their uploads.
- Each on-behalf entry records the person, how and when it was received, an optional note and an optional file showing the instruction (decisions 31 and 32). The audit log records the person for every change.
- In bulk uploads by the Secretariat, each row's reported_by_email becomes that row's person (decision 33): the audit log, the scope check (B11) and four-eyes all work per row.
- The person is sent a notice (`entered_on_behalf`) when the entry passes the gate. It shows on their Notices page and is emailed to them.
- Items show "Last updated …, entered by A for B" from the audit log, through `item_last_update()`, for internal users only.
- An item's Activity tab (sent, approved, returned, by whom, with the approver's note) comes from `item_activity()` (migration 0020). It returns rows only to the item's owner, the leads of its reform and administrators (decision 81); the tests in `tests/db/activity.test.ts` check each role.

## 11. Views and sample data

- All eight views (Executive, Portfolio, Pathway, Gantt chart, Connections, Risks, Monitoring & Evaluation, Governance) read the same tables and database views (`v_reform_summary`, `v_delivery_flags`, `v_instruments`, `v_readiness`) through row-level security, so numbers match everywhere.
- **Reform instruments (decisions 142 and 143).** `v_instruments` (migration 0036) gives one row per deliverable with its institution, its stage on the pathway and its next milestone. The stage is worked out from the instrument's own milestones by `instrument_stage_state()`; docs/02 section 5 has the rule. Nothing is stored, so there is nothing to refresh: approve a milestone update and the stage follows. `v_delivery_items` and `v_delivery_flags` carry the institution each item shows (`institution`) and where it comes from (`institution_from`). All three views run with the reader's rights, so a counterpart sees the instruments of their own reforms only. To change the rule, replace the function in a new migration and update `tests/db/instruments.test.ts` and docs/02.
- **Seven stages (decision 184).** The pathway has seven stages; the last is Implementation (code `implementation`; decision 186 put back this short name after 0047 had called it Implementation and institutionalisation; migration 0048). Migration 0047 merged the former stage 8, Institutionalised, into it. To see what was merged for each reform (both stage records as they were and the result), read `stage_merges`; only administrators can. Stage record IDs skip PT-008, PT-016 and PT-024. The bulk upload template files still list eight stages; the template people download leaves Institutionalised out, and an upload that names it is refused with the list of allowed stages.
- **Pathway and page weight (decision 144).** With all reforms shown, Pathway sends each reform's first five activities and milestones and a link to the reform's own view; the reform's own view sends everything. The Slow 3G test measures both, on a page the test fills first. The 150 KB counts what a phone downloads with text compressed, as the hosted site sends it (decision 212); the test prints the uncompressed figure beside it. If the all-reforms page grows heavy again (each instrument adds about 1 KB uncompressed), shorten the instruments section the same way; do not raise the budget. They are rendered on the server with no page JavaScript; an automated test checks each loads within 8 seconds and under 150 KB on a phone over Slow 3G (decision 41).
- **Gantt chart (decision 204).** `/gantt` reads `v_delivery_items` with the reader's rights and draws it with `src/lib/gantt.ts` (pure functions, tested in `tests/unit/gantt.test.ts`). It stores nothing and needs no migration. Dates come from each item's start, due, forecast and actual dates, and colour from `computed_rag`; to change what the chart shows, change those records through the usual update and approval. Cancelled items are left out. A chart longer than 72 months starts two years before today.
- **Changing dates on the Gantt chart (decision 206).** Who may edit follows `user_can_submit()` for activities and milestones: programme administrators everywhere, reform leads and contributors on reforms in their scope, the programme-wide chart for administrators only (`mayEditChart` in `src/lib/gantt-server.ts`; the gate checks again with B11 when the change is sent). Only editors get the page script (`src/components/GanttEditor.astro`, `src/scripts/gantt-edit.ts`). `POST /api/gantt` takes JSON only, counts against the limit for sending updates, and has two actions: `review` (what the change affects, from `ganttImpact` in `src/lib/gantt-edit.ts`, and who may approve it) and `send`, which builds one update with a row per item and sends it with `sendUpdate`, so it goes through the gate and approval like any other. Nothing is written until the update is approved. No migration and no new rule. Tests: `tests/unit/gantt-edit.test.ts` and `tests/e2e/gantt.spec.ts`.
- **Connections (decision 213).** `/connections` runs one query (`src/lib/link-graph-sql.ts`) with the reader's rights and builds the drawing with `src/lib/link-graph.ts` (pure functions, tested in `tests/unit/link-graph.test.ts`). It stores nothing and needs no migration. A counterpart gets their own reforms' records, without indicators, dependencies or gaps (`tests/db/link-graph.test.ts` checks every role). Gaps come from `src/lib/link-gaps.ts`; they point at rules B09 and B16 but do not run them, so a change to a rule's wording needs no change here. A drawing holds at most 80 dots (`MAX_DOTS`), because each dot costs about 0.4 KB and the page must stay under 150 KB on Slow 3G: do not raise the number without measuring (`tests/e2e/connections.spec.ts` measures the worst case). To change what links are drawn, change the query and its test together.
- The readiness score on Portfolio comes from `readiness_score_v1()` (migration 0017), the proposed method, labelled as not yet agreed (decision 58). When Mike agrees a method, change the function in a new migration and the label in the language files.
- Portfolio and Monitoring & Evaluation are for programme staff only (decisions 59 and 103). Risks and Governance are open to government counterparts for their own reforms, read-only and without people's names (proposed, decision 149; see section 5). Those two pages and Executive read `v_risk_register`, `v_decision_log` and `v_action_list`, not the tables, so each reader gets what the database allows them.
- **Admin** in the menu opens a hub with Data quality, Users and access, People without accounts, Institutions, Controlled lists, Reporting periods, Rule set and threshold, Scheduled tasks, Activity, Files and Errors (decisions 60, 217 and 218).
- The quality trend (`quality_trend()`) is an average across everyone, never per person.
- **Sample RA1 structure (decisions 39 and 139).** To show a demo with placeholder records beside the real ones:

  ```bash
  npm run sample:load
  ```

  loads two sample workstreams with deliverables, activities and milestones in RA1, owned by three sample people, all flagged `is_sample` and shown as "Sample" on every screen. Their IDs are in the range kept for sample data (WS-RA1-91 and 92, DL-RA1-901 to 904, AC-RA1-9001 to 9008, MS-901 to 904), which the system never gives a real record, so the sample sits beside the real structure without touching it. It refuses to run if any of its IDs is already used: remove an earlier sample first; if a real record was given one of these IDs by hand in an upload, the message names it. Remove the sample, and everything linked to it, after the demo:

  ```bash
  npm run sample:remove
  ```

### The programme's logo

The sign-in pages, Executive, the executive report and its slides, review packs, every email, the
user guides and the tour videos show the programme's logo, Croissance Verte | RDC (decision 186). It
is never recoloured: on a green background it sits on a white card. To replace it, put the new
artwork in `src/lib/brand/croissance-verte-source.jpg` (on a plain light background) and run
`npm run build:logo`, which writes the files the pages and emails load and the copies carried inside
the report file, the review pack file, the slides and the guides. Emails load the logo from
`<app address>/brand/croissance-verte.png`, so keep that file when moving host.

The left menu shows the logo on every page, so it must not add to a page's weight on a phone
(decision 41). Two things see to that; keep both. The menu's logo loads lazily: on a phone the
menu is closed, so the logo is not fetched until the menu opens. And the round mark, which the
menu shows when it is narrowed to icons, is a file (`/brand/croissance-verte-mark.webp`), not data
inside the page. Without them every page is 7.6 KB heavier on a phone, which put Pathway over its
150 KB (`tests/e2e/programme-logo.spec.ts` checks both).

## 12. Scheduled tasks and email

Four tasks keep reminders, escalations and snapshots going (spec 01 section 10, decisions 47 to 52). **Tasks** in the menu shows each task's state, when it runs, its next and last run, what it did and any failure, with **Run now**.

**Setting when tasks run (decision 119).** Each task has its own controls on the Tasks page:

- **Change schedule:** how often and at what hour (Kinshasa time). Nightly checks: every day, every 12 hours or every 6 hours. Daily reminders: every day or Monday to Friday. Weekly summary: every week or every 2 weeks, on any day. Month-end snapshot: always the 1st; only the hour changes.
- **Pause:** for 24 hours, 3 days or 7 days, with a reason. It starts again on its own. Scheduled times inside the pause are skipped, not made up later.
- **Stop:** off until someone presses **Resume**, with a reason. The super administrators get an email. Stopping the month-end snapshot leaves that month without a frozen snapshot for reporting.
- **Resume:** back on its schedule at once.
- **Run now** works whatever the state.

A banner at the top says when any task is paused or stopped. Every change is in the audit log with who made it and why.

The defaults, as before:

| Task | When (Kinshasa) | What it does |
|---|---|---|
| `nightly` | Every night, 02:00 | Stale reminders (over 30 days, then weekly); flags pathway stages that have not moved for two monthly reviews (60 days while none is recorded); resolves escalations whose item is done or re-planned; removes abandoned unattached uploads; purges expired `access_events` rows when a retention period is configured (never `audit_log`) |
| `daily` | Every day, 07:00 | Due in 3 days; escalations at 1, 7 and 14 days overdue (the owner and one step up hear at each step); risk reviews overdue; the follow-up list of reminders for owners without an account; then one email per person |
| `weekly` | Mondays, 07:00 | A summary for each owner (their open items, overdue and stale first) and for admins (each reform, new escalations, updates waiting, training suggested) |
| `month_end` | The 1st, 01:00 | Freezes one snapshot per reform for the month just ended. Never overwritten |

Running a task twice in a day sends nothing twice, and two copies never run together. A failed run keeps nothing it did and records the error.

**Recent runs (decision 179).** Every run is kept; the list under the tasks shows the newest first, 50 to a page, with **Older runs** and **Newer runs** to move between pages. To find a run, choose a **Task**, and under **Show** choose **Runs that did something** (it sent or raised something, failed or was skipped) or **Failed or skipped runs**, then **Apply**. Most runs do nothing, so these filters keep the list short. Each task's **Last run** is shown on its block whatever the list shows, so a monthly task keeps its last run however many daily runs came after it.

If some emails could not be sent, the run ends as **Partial**: everything else it did is kept, the Tasks page says how many emails failed, and the command and the GitHub run end in failure so someone looks. The daily task tries each failed email again on the next two days, up to three attempts in all, and the Tasks page counts the retries. An email that was sent is never sent again (decision 92).

**Starting them on a server.** The scheduler only needs to call the app once an hour; the app starts what is due on the schedules above. A tick up to 3 hours late still starts a task that was due; later than that, it waits for the next time. Hosting is not decided, so any of these works anywhere:

1. System cron (this runs whatever is due):

   ```
   2 * * * *  cd /srv/dashboard && npm run jobs -- tick
   ```

   The command exits with 1 if a task failed or was partial, so cron can alert.
2. A hosting platform's scheduler: `POST /api/jobs/tick` every hour with the header `Authorization: Bearer <JOBS_SECRET>`. It answers 500 if a job failed. Without `JOBS_SECRET` set, the address is closed. `POST /api/jobs/<nightly|daily|weekly|month_end>` still runs one job at once.
3. On the hosted trial (decision 88), GitHub Actions does this for you: the **Scheduled jobs** workflow calls the tick every hour. To run one job by hand or catch up a day, open the repository's **Actions** tab, choose **Scheduled jobs**, then **Run workflow**. A failed run turns red and GitHub emails the repository owner. GitHub may start a run up to about 30 minutes late.

To catch up a missed day: `npm run jobs -- daily --date 2026-11-03`, or `?date=2026-11-03` on the address.

**Email.** Set `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` and `EMAIL_FROM` (see `.env.example`). Locally these point at Mailpit, which catches every email at http://127.0.0.1:54324; nothing is really sent. On the hosted trial the provider is Resend, sending as `dashboard@ggpdashboard.org` (decision 93), set by `npm run hosted:email` together with the sign-in emails. If emails stop, check the domain still shows as verified in Resend and that its DNS records are still on Vercel (Domains > ggpdashboard.org), then run the command again. Without `SMTP_HOST`, everything appears in Notices only and the Tasks page says email is off. Each person can turn off the daily email under **My account**.

Owners without an account cannot read notices, so their reminders go on the Secretariat's daily follow-up list (decision 49). If a task fails, follow the SOP [When a scheduled task fails](sops/when-a-scheduled-task-fails.md).

## 13. Review packs

**Reviews** in the menu. A pack is what the Secretariat gives the monthly Component 1 review or the Quarterly Strategy Review (spec 01 section 8, decisions 53 to 57). Follow the SOP [Preparing a monthly review](sops/preparing-a-monthly-review.md).

- **Prepare:** choose the review and its date, then **Prepare the pack**. The pack is built from the dashboard at that moment and saved as version 1. Preparing again (after late updates, say) saves version 2; version 1 stays as it was. Nobody can change or delete a pack.
- **The four parts:** Prepare (each reform, programme-wide milestones, data as of, data quality); Review (escalations, overdue items, risk changes, high risks, indicator movements); Decide (open decisions with their tier and follow-up, and blank rows for the meeting); Track (decisions implemented and follow-up actions).
- **Since the last review** means since the previous pack of the same type, or else one month (monthly) or three months (QSR) before the review date. The pack says which date it counted from.
- **What counts as a change:** only changes made through the app (risk scores, decisions marked implemented) and approved indicator values. The original data load never shows as a change.
- **Sharing:** **Print or save as PDF** opens an A4 layout; use the browser's Print and choose Save as PDF. **Download the file** gives one HTML file that opens offline in any browser and can be emailed. Both are in the reader's language: switch to FR first for a French copy.
- **Who sees packs:** every internal user. Government counterparts do not, because packs hold risks and decisions.
- **After the meeting:** enter the decisions taken and their follow-up actions through **Bulk upload** (the Decisions and Actions sheets). They go through the checks and approval like any other update, and the next pack tracks them.

## 14. Security and operations

- **Headers and content policy** (decision 62): every response carries them. If a page breaks after a change because the browser refused something, the browser console says "Content Security Policy"; the automated tests check the main pages for this.
- **Rate limits** (decision 63): too many tries in a short while get a "Too many tries" page in the person's language, and a line in the server log. Reading pages is never limited. Behind a proxy or load balancer set `TRUST_PROXY=true`, or everyone shares one limit.
- **Errors** (decision 64): **Admin**, then **Errors**. A person who saw "Something went wrong" can quote the reference (E-7K2Q9X); search for it. Super administrators get a notice and an email when a job fails or errors pile up, at most once an hour.
- **Activity** (decisions 215 to 217, 219 and 220): **Admin**, then **Activity** (`/admin/activity`), or click **See all activity for this person** on any account page (`/admin/users/{id}`). Available to super administrators and programme administrators with MFA (`aal2`); every other role receives 403 and zero rows from the database.
  - **Last 30 days summary:** plain linked counts at the top of the page (sign-ins and distinct people, refused sign-ins, failed authenticator checks, files opened, and exports) plus automatic flags for unusual patterns (more than 50 file opens or previews by one person in one hour, more than 10 refused sign-ins for the same unlisted email hash in one Kinshasa day, or any export over 1,000 rows; thresholds in `src/lib/admin/review-flags.ts`). Follow the SOP [Monthly log review](sops/monthly-log-review.md) on the first working day of each month.
  - **Three tabs:** **Changes** (who created, changed or deleted programme records, with before and after field diffs and links to the record and its approval), **Sign-ins** (sign-ins, refused sign-ins without exposing unlisted email addresses, authenticator checks and sign-outs, with shortened `/24` or `/48` network prefixes and browser families) and **Files and exports** (file downloads, inline and server-rendered previews, external web link opens and CSV exports). Filter by person, record type, record ID, action, event type, reform and Kinshasa dates, share the URL with another administrator, page with **Newest** and **Older** (50 rows per page), or click **Export CSV** (`/admin/activity.csv`, up to 10,000 rows, UTF-8 with BOM for Excel accents, formula-injection safe; each export is itself recorded under Files and exports).
  - **Tamper protection, failure handling and retention (decisions 216, 219, 221 and 223):** both `audit_log` and `access_events` are append-only and protected against modification or deletion by database triggers (error `L01`). If access logging fails, restricted and internal file opens/previews, unapproved uploads, bulk batches, publications and admin CSV exports fail closed (HTTP 503) so protected records are never served without an audit entry; authentication events and public/external files fail open and record the error in `error_log`. The **Log retention** card at the bottom of `/admin/activity` stores `access_events_keep_months` in `log_retention`, defaulting to **24 months** (two FCDO Annual Review cycles online, meeting UK GDPR Art. 5(1)(e) storage limitation and UK NCSC / PCI-DSS 4.0 standards). Only super administrators can change it (1 to 120 months, or blank to keep indefinitely; enforced by RLS and logged in `audit_log`). The nightly task removes older `access_events` rows in bounded batches through `purge_expired_access_events()`. `audit_log` is never deleted while live and, together with programme files, follows a **life-of-programme plus 7-year post-programme archival schedule** (FCDO PrOF / UK Limitation Act 1980).
  - **Self-service sign-in history:** every signed-in person can inspect their own last 10 sign-ins, MFA checks and sign-outs on **My account** (`/account`) via `my_sign_in_history(10)`, strictly scoped to their own account in Postgres. The Help page (`/help`) and user guide include a plain-language "What we record and why" notice in English and French.
- **Files** (decisions 218 and 222): **Admin**, then **Files** (`/admin/files`), or **Search all evidence files** on `/evidence`. Super administrators and programme administrators with MFA (`aal2`) see every stored file and evidence web link across the platform (approved evidence, uploads not yet approved including on-behalf instruction files, original bulk upload workbooks and stored publications). Monitoring & Evaluation officers (`merl_officer`) have read-only, Postgres-enforced access to **approved evidence items only** (never unapproved uploads, bulk batches or publications, and batch/publication download routes remain strictly admin-only). Every other role receives 403 and zero rows from the database. Includes totals by kind above the table, shareable GET filters (text, kind for admins, reform, file type, uploader via `admin_files_uploaders()`, Kinshasa date range, validation status and access level), linked records, shortened SHA-256 fingerprints (full hash on hover) and keyset paging at 50 rows. Every file opens through an access-checked route (`/evidence/{id}`, `/evidence/uploads/{id}`, `/admin/files/batch/{batchId}` or `/admin/files/publication/{publicationId}`) and records a `file_open` event. **Export CSV** (`/admin/files.csv`) exports metadata only (never file contents or storage keys), scoped identically in Postgres, and logs an `export` event. Bulk zip downloads are out of scope (`npm run backup` already copies the full database and files), and abandoned uploads are removed by the nightly clean-up job.
- **Health** (decision 66): `/healthz` answers `{"status":"ok"}` when the database and file storage answer, and 503 when either is down. Point the host's uptime check at it. Each part is tried twice before it counts as down, so a slow first check on a freshly started server does not raise an alarm (decision 128). An answer can take up to about 6 seconds when something is down; give the uptime check a timeout of 10 seconds or more.
- **Backups** (decision 65): `npm run backup` (add `--out <folder>` for a second place) and `npm run restore -- <folder> --to <database url>`. They use `pg_dump` and `pg_restore` at the database's version; on a laptop with the local stack they use the ones inside its database container. Backups hold real data: keep them private, never in the repository. Follow the SOP [Backup and restore](sops/backup-and-restore.md).
- **Load test** (decision 67): `npm run load-test -- --url <address>` against a test system (it adds load-test accounts). It plays 50 people each opening a page every 10 seconds, and passes when 95% of requests are served within 1.5 seconds and under 1% fail. `--think 0` removes the reading time, to find how many requests a second the server can take. Run it on the chosen host before go-live.
- **Writing new access rules** (decision 68): in a policy, always write `(select is_internal())`, `(select is_admin())`, `(select my_role())` and `((select me())).user_id`, never the bare call, or Postgres repeats it for every row and pages slow down as data grows. `tests/db/rls-performance.test.ts` fails if a policy gets this wrong. To ask whether someone is signed in, write `(select me()).user_id is not null`, never `(select me()) is not null`: a whole row counts as "not null" only when every column has a value, so an account with an empty column would be shut out (decision 150).
- **Settings**: `DATABASE_POOL_SIZE`, `TRUST_PROXY`, `TRUST_PROXY_HOPS`, `SESSION_IDLE_DAYS`, `ADMIN_SESSION_IDLE_HOURS`, `RATE_LIMIT_IP_EXEMPT` (leave empty on a real server), and never `ENABLE_TEST_ROUTES` outside tests. See `.env.example`.
- **Scripts that change data** (`sample:load`, `sample:remove`, `restore --replace`, `load-test`) stop on any database that is not on this machine unless you add `--yes-hosted`; they say which database first (decision 127). The load test turns its test accounts off when it ends.
- **Releasing** a change: SOP "Releasing a change" (back up, migrate from a clean copy, deploy, check). The full list of what the security review of 9 Nov 2026 found and fixed is in `docs/09_SECURITY_REVIEW_2026-11-09.md`.

## 15. Tests

| Command | What it checks |
|---|---|
| `npm test` | Unit tests, including every data quality rule's passing and failing example (no database needed) |
| `npm run test:db` | Database tests against `DATABASE_URL`: the seed, row-level security for every role (the role and access matrix of section 5 is `tests/db/role-matrix.test.ts`), the approval chain, ID numbers, the account guards and the data quality figures. Run `npm run db:reset` first. Each test adds the records it needs inside a transaction that is rolled back (decision 141). |
| `npm run typecheck` | TypeScript and Astro types (strict) |
| `npm run lint` | Code style and common mistakes |
| `npm run check:bundle` | Client JavaScript stays under 300 KB compressed. Run `npm run build` first. |
| `npm run test:e2e` | A real browser signs in, sets up MFA, switches language, updates items, keeps drafts, uploads evidence, uses the card without JavaScript, runs bulk uploads, enters updates for someone else, approves, checks the views on Slow 3G, adds and turns off users, resets an authenticator app and reads the data quality pages, runs the daily job to send a reminder email, prepares, reads, prints and downloads a review pack, checks the security headers and content policy, the error page, the sign-in limit and the health check. CI also runs a backup and restore round trip, a 15-second load test and a dependency audit. The tests build and start their own server on port 4329, so a running `npm run dev` does not interfere. Needs `supabase start`, `npm run db:reset` and `npm run storage:setup` first. The first time, run `npx playwright install chromium`. These tests change the local data, so run `npm run db:reset` before `npm run test:db` afterwards. |

The browser tests add the records they need (milestones MS-700 to MS-899 and the like; workstreams 80 to 89, instruments 800 to 899 and activities 8000 to 8999 in each reform) and remove them after each test, so they do not depend on what the programme's data holds (decision 141). A run that is stopped half-way can leave such records behind: `npm run db:reset` clears them, and the next run removes them before adding them again.

GitHub Actions runs all of these on every push and pull request: the database tests on fresh Postgres 15 and 17, and the database and end-to-end tests again on a local Supabase stack.
