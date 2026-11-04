# Decisions and open questions

## Decisions made

| # | Date | Decision | By | Basis |
|---|---|---|---|---|
| 1 | 2 Nov 2026 | Production does not have to run on Power BI or Microsoft 365. The PoC was built to show the idea. | Mike Nkongolo (confirmed by Akwasi) | Call, 2 Nov |
| 2 | 2 Nov 2026 | Open source preferred; users mostly on personal Gmail and similar accounts | Mike | Call, 2 Nov |
| 3 | 2 Nov 2026 | First dashboard proposal 13 Nov; weekly review with Mike; hosting first discussed 6 Nov; documentation starts now; edit access to the PoC given | Mike | Email "PRD - Inputs", 2 Nov |
| 4 | 3 Nov 2026 | Prototype = ready-made open-source back end (Supabase for the prototype) + custom front end | Akwasi | This kit |
| 5 | 3 Nov 2026 | Database designed first in plain Postgres so the back-end tool can change later | Akwasi | Portability |
| 6 | 3 Nov 2026 | Three input routes: web form, bulk upload, on behalf. All go through the same gate and approval | Akwasi | Discussion, 3 Nov |
| 7 | 3 Nov 2026 | Data quality gate: blocking rules 100%, quality score ≥ 80 to pass; every attempt logged; admin metrics for targeted training | Akwasi | Discussion, 3 Nov |
| 8 | 3 Nov 2026 | Master Data workbook is the source of record; PoC-only records imported with a source tag for verification | Akwasi | 06_SOURCE_DATA_REVIEW |
| 9 | 3 Nov 2026 | Each user can switch the interface between EN and FR; choice saved per user | Akwasi | Mixed English and French users |
| 10 | 3 Nov 2026 | Not reusing MOCTI code; reusing its patterns (RLS roles, propose then approve, audit log, digest) | Akwasi | Handover and stack fit |
| 11 | 3 Nov 2026 | Not following the MOCTI blueprint's advice to build a French-first offline Rust service hosted in DRC; offline drafts and low-bandwidth design taken from it; in-country hosting is a legal question first | Akwasi | 04 |
| 12 | 3 Nov 2026 | Build the tool now; finalise hosting with the team over time. Build stays portable so the host can change without code changes | Akwasi | Avoids blocking the build on a hosting decision |
| 13 | 3 Nov 2026 | Missing French labels for pathway stages are fixed by a new migration (0006), which copies the French labels already in the seed's pathway stage list. `seed/` stays unchanged | Akwasi | Build step 2 |
| 14 | 3 Nov 2026 | MERL officers approve indicator values for every reform | Akwasi | Build step 2 |
| 15 | 3 Nov 2026 | Reform leads see only the submissions that touch their own reforms | Akwasi | Build step 2 |
| 16 | 3 Nov 2026 | A signed-in user may change their own language preference directly (`set_my_language()`), outside submission and approval. It is a preference, not programme data | Akwasi | Build step 3 |
| 17 | 3 Nov 2026 | MFA for super_admin and programme_admin is enforced by the database as well as the app: until the session has passed MFA, the database gives the account no access | Akwasi | Build step 3 |
| 18 | 3 Nov 2026 | Magic links use a one-time token that the server checks, so a link asked for on one device can be opened on another. Not a session token in the URL, so it keeps to the intent of CLAUDE.md's "PKCE only" rule. The link opens a confirm button so email scanners cannot use it up | Akwasi | Build step 3; users read email on phones |
| 19 | 3 Nov 2026 | Sign-in is by magic link to any email service (Gmail, Yahoo, Outlook, work addresses). Google sign-in is not built for now, so no Google Cloud account is needed. This changes docs/01_SPEC.md section 3 and acceptance criterion 1 (Google sign-in) | Akwasi | Build step 3 |
| 20 | 3 Nov 2026 | Staleness (rule Q23) does not count at the gate: submitting a row brings it up to date, so penalising it would punish people for catching up. Q23 is treated as "does not apply" at the gate (no free points either) and is checked on stored records by the nightly job and the data quality page. Differs from the docs/03 worked example | Akwasi | Build step 5; seed stale since 29 Jul |
| 21 | 3 Nov 2026 | Rule B08 (open items need a named owner who is a registered person) stays blocking. Owners named in the seed as text must be added as people (no account needed) before their items can be updated | Akwasi | Build step 5 |
| 22 | 3 Nov 2026 | "Nothing changed" confirmations go through the gate and approval like any change; the approvals screen (build step 9) will approve pending confirmations in one go | Akwasi | CLAUDE.md non-negotiable 2 |
| 23 | 3 Nov 2026 | Reform leads and admins can open any item in their reforms, including items with no owner, and set the owner through a normal update (gate and approval) | Akwasi | Seed has no owners; B08 |
| 24 | 3 Nov 2026 | People who will not sign in (owners only) are added with `npm run people:add` until the users admin page (build step 11) | Akwasi | B08 |
| 25 | 3 Nov 2026 | Evidence files are stored by fingerprint, `evidence/{yyyy}/{sha256}.{ext}`, not by evidence ID (the ID is assigned at approval, after the upload). Duplicates are caught automatically; uploads never approved are cleaned up by a scheduled job | Akwasi | Build step 6; changes docs/02 section 7 |
| 26 | 3 Nov 2026 | SheetJS 0.20.3 is installed from SheetJS's own site (cdn.sheetjs.com), pinned with its checksum, because the npm package is stuck at 0.18.5 with two known security flaws | Akwasi | Build step 7 |
| 27 | 3 Nov 2026 | In a bulk upload, a blank cell in an update row leaves the stored value unchanged; values are cleared in the update card | Akwasi | Build step 7; prevents accidental wipes |
| 28 | 3 Nov 2026 | Bulk upload is for programme admins, MERL officers and reform leads; contributors use the update card | Akwasi | Spec 01 section 5.2 |
| 29 | 3 Nov 2026 | The template's reported_by_email is recorded with the upload until on-behalf entry exists (build step 8). Stage_Updates validation_status and Evidence_Register comments have no place in the schema and are ignored, with a note in the preview | Akwasi | Build step 7 |
| 30 | 3 Nov 2026 | Only programme admins (the Secretariat) enter updates for someone else | Akwasi | Spec 01 section 5.3 |
| 31 | 3 Nov 2026 | An on-behalf entry records how it was received (phone, WhatsApp, meeting, email, letter, other) and when; a short note is optional | Akwasi | Traceability if an entry is disputed |
| 32 | 3 Nov 2026 | A file showing the instruction (photo of a minute, screenshot of a message) is attached to the submission for approvers; it is not programme evidence on the item | Akwasi | It proves who said what, not that the work was done |
| 33 | 3 Nov 2026 | In bulk uploads by a programme admin, reported_by_email is applied per row: each row is attributed to its own person (audit log, scope check, four-eyes). For other uploaders it is recorded only. The person is sent a notice that an update was entered for them | Akwasi | Replaces the interim part of decision 29 |
| 34 | 3 Nov 2026 | Approvers see the quality score and amber points of the submission they are approving, nothing else; per-user data quality stays private to the user and admins (answers open question 22) | Akwasi | Build step 9 |
| 35 | 3 Nov 2026 | Approvers may open a submission's evidence files, proof of the instruction and original upload before approving, through 60-second links, only if they may approve it | Akwasi | Build step 9 |
| 36 | 3 Nov 2026 | In-app notices: a notices page with an unread count; approvers get approval_needed when a submission passes the gate, as well as the submitter notices | Akwasi | Spec 01 sections 7 and 10 |
| 37 | 3 Nov 2026 | Several submissions can be approved at once only if they are "nothing changed" confirmations; real changes are approved one by one | Akwasi | Decision 22 |
| 38 | 3 Nov 2026 | The 13 Nov demo has the Executive and Pathway views; Portfolio, Risk and bottleneck, MERL, and Governance and adaptation follow after the demo | Akwasi | Build step 10 |
| 39 | 3 Nov 2026 | A sample RA1 structure is prepared, flagged is_sample and shown as "Sample" on every screen, with placeholder names; loaded only if the real structure has not arrived by 7 Nov, and removed with one command | Akwasi | Build plan section 2; CLAUDE.md rule 11 |
| 40 | 3 Nov 2026 | Signed-in people land on the Executive view | Akwasi | Build step 10 |
| 41 | 3 Nov 2026 | Slow 3G budget, checked by an automated test on a phone-sized screen: each view at most 150 KB transferred, usable within 8 seconds, no page JavaScript | Akwasi | Spec 01 section 13.3; docs/04 section 7 |
| 42 | 4 Nov 2026 | Changes to users, roles, reforms and people are direct admin actions recorded in the audit log, not submissions through the gate. CLAUDE.md rule 2 covers delivery data; these are access and reference tables. The database enforces the guards: nobody changes their own role or turns off their own account, only a super administrator creates or changes a super administrator, accounts are turned off and never deleted, the sign-in link is never set by hand, and there is always one active super administrator | Akwasi | Build step 11; flagged as a reading of CLAUDE.md rule 2 |
| 43 | 4 Nov 2026 | Training is suggested when fewer than 60% of a person's last five submissions passed first time, naming the three checks that failed most in them. An admin can send an in-app `training_suggested` notice naming those checks, at most once a day per person. The how-to text for each check comes with D6 and D7 | Akwasi | docs/03 section 8; build step 11 |
| 44 | 4 Nov 2026 | Everyone who sends updates has a My data quality page with their own figures only; viewers do not, as they send nothing | Akwasi | Spec 01 section 3; build step 11 |
| 45 | 4 Nov 2026 | A super administrator resets a lost authenticator app from the users page, never their own, and the reset is recorded. It uses the sign-in provider's admin key (`SUPABASE_SECRET_KEY`), held on the server only; without it, resets and the authenticator column are unavailable | Akwasi | Build step 11 |
| 46 | 4 Nov 2026 | Data quality months are Kinshasa months. Each check has a short name in English and French in the language files, for the data quality pages and notices; what the check does stays in the rule set | Akwasi | Build step 11 |
| 47 | 4 Nov 2026 | Four scheduled jobs, each a database function of the day it runs for: nightly (staleness, stalled stages, resolving escalations whose item moved) at 02:00 Kinshasa; daily (reminders and escalations, then email) and the Monday digest at 07:00 Kinshasa; month-end snapshot on the 1st at 01:00 Kinshasa for the month just ended. Snapshots are never overwritten | Akwasi | Spec 01 section 10; docs/02 section 8; build step 12 |
| 48 | 4 Nov 2026 | Reminders go out at each step of the ladder, not every day: due in 3 days (once per due date); 1, 7 and 14 days overdue (owner and one step up: the workstream owner, else the reform leads, or programme admins for programme-wide items); stale after 30 days, then weekly; risk review overdue, weekly. An item already past several steps goes straight to its level. One email a day per person bundles them | Akwasi | Build step 12 |
| 49 | 4 Nov 2026 | Reminders for owners without an account go on a daily follow-up list for programme admins, who enter the updates through For someone else | Akwasi | Build step 12 |
| 50 | 4 Nov 2026 | Jobs are started by `npm run jobs` (system cron) or `POST /api/jobs/<name>` with a shared secret (a platform's cron), never by pg_cron, so they work on any host. Each run is logged in `job_runs`; a lock stops two copies running together; repeating a run sends nothing twice. Admins can run a job from the Jobs page | Akwasi | Build step 12; hosting not decided |
| 51 | 4 Nov 2026 | Email goes through an SMTP adapter (Mailpit locally, so nothing real is sent). Each person can turn off the daily email in My account; notices and the Monday digest stay. Nodemailer 10.3.1 is used: earlier versions have known security flaws | Akwasi | Build step 12 |
| 52 | 4 Nov 2026 | Trigger P (pathway stalled): a stage in progress across two recorded monthly Pillar 1 reviews, or for 60 days while no review is recorded. It raises a level 2 escalation, flagged on the Pathway view. Escalation reasons are stored as codes and shown in the reader's language | Akwasi | Spec 01 section 10; build step 12 |
| 53 | 4 Nov 2026 | A review pack is a page in the reader's language, a downloadable HTML file (styles inline, no scripts, works offline) and a print layout for the browser's Save as PDF. One renderer makes all three. No PDF library on the server | Akwasi | Spec 01 section 8; build step 13 |
| 54 | 4 Nov 2026 | Each preparation is saved as a numbered version that nobody can change or delete, with who prepared it and when, so what a meeting was given can always be shown again | Akwasi | Build step 13 |
| 55 | 4 Nov 2026 | Programme admins prepare packs; every internal user reads them, including the Programme Director and FCDO viewers. Government counterparts do not, because packs hold risks and decisions | Akwasi | Spec 01 section 3; build step 13 |
| 56 | 4 Nov 2026 | "Since the last review" means since the previous pack of the same type was prepared, or else one month (monthly review) or three months (QSR) before the review date | Akwasi | Build step 13 |
| 57 | 4 Nov 2026 | A monthly pack lists escalations at levels 2 and 3 and stalled stages; a QSR pack, level 3. Risk changes and implemented decisions count only when made through the app (the audit log names who), and indicator values only when approved, so the seed load never shows as a change. Decisions taken at the meeting are entered through bulk upload (Decisions and Actions sheets) and approved, not typed into the pack | Akwasi | Spec 01 sections 8 to 10; CLAUDE.md rule 2 |
| 58 | 4 Nov 2026 | The Portfolio view shows a readiness score from the proposed method v1 in docs/02 (High 3, Medium 2, Low 1; the six ratings added, divided by 18, times 100), labelled "proposed method, not yet agreed", with the source score as history only. A partial assessment has no score. Open question 12 stays open until Mike agrees the method | Akwasi | Spec 01 section 8; docs/02 section 7 |
| 59 | 4 Nov 2026 | Government counterparts see the Portfolio view's stages for their reforms only. The Risk and bottleneck, MERL, and Governance and adaptation views are for internal users; the database already gives counterparts none of their data | Akwasi | Spec 01 section 3 |
| 60 | 4 Nov 2026 | The menu has two rows: the six views (Executive, Portfolio, Pathway, Risks, MERL, Governance), then work (My items, Approvals, Bulk upload, For someone else, Reviews, My data quality). Admin pages (Data quality, Users and access, People without accounts, Scheduled jobs) sit behind one Admin link with a hub page, so the menu fits a phone | Akwasi | Build of the four views |
| 61 | 4 Nov 2026 | On the risk heatmaps, an inherent or residual score of 15 or more is high (as on the Executive view), 8 to 14 medium, under 8 low. The MERL view shows programme totals unless a reform is chosen, and a trend line only once an indicator has two approved values | Akwasi | Spec 01 section 8 |
| 62 | 4 Nov 2026 | Every response carries security headers: a strict Content Security Policy built by Astro, which hashes its own scripts and styles (no `unsafe-inline`; images only from the site, `data:` for the authenticator QR code and `blob:` for photo previews; no framing; no plugins), `nosniff`, a strict referrer policy, a permissions policy with camera, microphone and location off, and HSTS over HTTPS. Signed-in pages are never cached. The printable and downloaded review pack carries its own policy that allows only its own style | Akwasi | Spec 01 section 11; docs/04 section 6 |
| 63 | 4 Nov 2026 | Rate limits, counted in the database (keys stored as hashes): sign-in links 5 per address per 15 minutes and 20 per network address; opening a link or entering a code 20 per network address per 15 minutes; uploads 60 and updates 120 per person an hour; the scheduler address 30 per network address an hour. Reading is never limited. Behind a proxy set `TRUST_PROXY=true`; `RATE_LIMIT_IP_EXEMPT` lists addresses not counted per address (the test server) | Akwasi | Spec 01 section 11 |
| 64 | 4 Nov 2026 | Errors are logged in the app: each gets a reference the person sees (E-7K2Q9X), one JSON line on the server's output and a row on the Errors page under Admin. Emails, tokens, keys and query strings are removed first. A failed job, or five errors in ten minutes, alerts the super administrators by notice and email, at most once an hour each. No external error service | Akwasi | docs/04 section 6; build step 14 |
| 65 | 4 Nov 2026 | `npm run backup` writes the database (pg_dump of the app's schemas) and every stored file into one dated folder with a manifest of row counts and checksums; `npm run restore` restores it into an empty database and storage and checks both. Restore clears sign-in links unless `--keep-sign-in`, so people link again by email on a new sign-in provider. CI does a full round trip on every push. The chosen host must still keep daily database backups for 30 days, with a weekly copy to a second place | Akwasi | Spec 01 section 11; D6, D9 |
| 66 | 4 Nov 2026 | `/healthz` says only whether the database and file storage answer, for the host's monitoring | Akwasi | Build step 14 |
| 67 | 4 Nov 2026 | Load target: 50 signed-in people at once on the views, My items, Notices and Reviews, each opening a page every 10 seconds (5 requests a second in all), with 95% of requests within 1.5 seconds and under 1% failing. On a laptop: 95% within 0.35 seconds, none failed; with no reading time at all (stress), 105 requests a second, 95% within 0.6 seconds. A CI runner is much slower (about 9 requests a second under stress), so CI checks the target with reading time and records stress capacity without a target. Sending updates is not part of the load test; per-person limits cap it. Slow networks are tested page by page (decision 41) | Akwasi | Build step 14 |
| 68 | 4 Nov 2026 | Row-level security policies call `is_internal()`, `is_admin()`, `my_role()` and `me()` inside a subquery, `(select is_internal())`, so Postgres checks who is asking once per query instead of for every row. The rules are unchanged (every role test passes as before); pages became 5 to 7 times faster and database time per page about 14 times lower. A test fails the build if a policy calls them plainly. The approvals count runs only for people who can approve | Akwasi | Build step 14 follow-up |

## Open questions (owner, needed by)

| # | Question | Ask | By |
|---|---|---|---|
| 1 | Written confirmation that an open-source stack is acceptable as the TOR's "or equivalent" (and to FCDO) | Mike | 6 Nov |
| 2 | Who maintains the system after March 2027? | Mike | Before production go-live |
| 3 | Who pays for hosting, domain and email; on whose account? | Mike | Before production go-live |
| 4 | Does any FCDO/ASI data rule or the DRC Digital Code localisation duty apply? | Mike / ASI legal | Before production hosting |
| 5 | Who will update the data: Secretariat only, or focal points across ministries? How many users? | Mike | 6 Nov |
| 6 | May real RA1 data sit on a cloud host for the 13 Nov demo, or use labelled sample data? | Mike | 6 Nov |
| 7 | RA1 workstreams, deliverables, activities and named owners | RA1 lead | 7 Nov |
| 8 | Status refresh for every milestone, stage and risk (all stale since 29 Jul) | Reform leads | 12 Nov (RA1), end Nov (RA2, RA3) |
| 9 | One agreed name for RA2 and RA3, in English and French | Pillar 1 Lead | 13 Nov |
| 10 | Year 1 vs life-of-programme targets for each indicator; correct current values where snapshot and MERL sheet disagree | MERL lead | End Nov |
| 11 | What to do with the six PoC reform-level indicators without logframe codes | MERL lead | End Nov |
| 12 | Readiness scoring method (proposed v1 in 02) | Mike | 13 Nov |
| 13 | RAG thresholds (14 days red, 7 days amber window) | Mike | 13 Nov |
| 14 | Can government viewers see risks and decisions, or are these internal only? (Default: internal only) | Mike | Before UAT |
| 15 | Who approves for each reform (reform lead, Secretariat, Programme Director)? Map to RACI | Mike | Before UAT |
| 16 | Re-baselined day split (Nov 13, Dec 10, Jan 7, Feb 6, Mar 4) | Mike, Mariama | First weekly review |
| 17 | Is Akwasi expected to build production, or design and spec it for an implementation partner (deck: Phase 1 may "procure implementation partner")? | Mike | 6 Nov |
| 18 | Decision bodies for each reform (blank in source) | Pillar 1 Lead | End Nov |
| 19 | Merge PoC risk categories (political economy, delivery capacity, regulatory) into the agreed list or keep them? | Mike | Before UAT |
| 20 | Reporting calendar: dates of monthly Pillar 1 reviews and QSRs | Mike | 13 Nov |
| 21 | French labels for action status "done" and the action sources (decision, review, risk, escalation, adaptation); the seed has the English code instead | To assign | 13 Nov |
| 22 | Answered by decision 34 (3 Nov 2026) | | |
| 23 | French UI text (sign-in, MFA, account pages, sign-in email) was written during the build. A French-speaking team member should review it | To assign | Before UAT |
| 24 | Email provider for sign-in links on a hosted project (Supabase's built-in sender is for testing only) | Mike | Before production go-live |
| 25 | Spec 01 section 5.1 lets a bulk upload leave the ID blank on new workstreams, deliverables, activities and actions; rule B01 allows a blank ID on the web form only. The gate follows B01 (CLAUDE.md: the rule set is the single source of truth). Confirm, or change B01 in rule set 1.0.1 | Mike | Before build step 7 |
| 26 | Rule B05 accepts dates from 1 Jan 2026 only, so evidence dated 2025 (for example the diagnostics) is rejected. Widen the range for evidence dates in rule set 1.0.1? | Mike | Before build step 6 |
| 27 | Named owners for every open milestone, stage and risk, so they can be added as people before the data refresh (B08) | Reform leads | 12 Nov (RA1) |
| 28 | Which transactional email provider sends reminders and digests from the hosted system, from which address and domain, and on whose account | Mike | Before UAT |

## Risks to the assignment

| Risk | Mitigation |
|---|---|
| Prototype becomes production by default | Label it prototype in writing; decisions 1 to 3 and 17 above settled first |
| Single maintainer of custom code | Route 3 (standard back end, custom front end only where it matters); full docs; tests; handover plan |
| Data never refreshed; dashboard shows red everywhere | Data refresh is week 1 work; "nothing changed" confirm; reminders and escalations |
| People stop updating | Monthly cut-off tied to the review; light mobile form; on-behalf route; no public league tables |
| 40 days too few | Claude Code for build; Akwasi's days on decisions, data, testing, training |
| Hosting left too late | Keep it on the weekly review agenda; target a decision in December, before UAT in January |
| Weak internet | Low-bandwidth rules in 04; drafts saved locally |
