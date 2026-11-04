# Dashboard product review and incremental improvement plan

**Review date:** 4 November 2026  
**Reviewed revision:** `dce9780c5eefcf3a85bf102c7392021905b1fb68`  
**Product:** GGP Pillar 1 Policy Reform Dashboard, DRC

## Executive summary

This is a thoughtfully designed, unusually complete prototype for a policy-delivery workflow. It already connects source data, role-based access, update submission, automated quality checks, independent approval, audit history, evidence, management views, monthly review packs, and scheduled operations. The server-rendered approach keeps the client bundle small, and the interface uses a consistent visual system with meaningful French and English support.

The application’s next improvement cycle should concentrate on **trustworthy decisions and safe operations**. A few labels and summaries currently collapse different concepts: update time and data confirmation, one primary stage and multiple active stages, an approved MERL record and a usable value. These are small implementation changes with large effects on management confidence. The security pass also found access-control paths to close before using more sensitive live data, chiefly reform scope on counterpart evidence, ownership checks on draft file references, and certificate verification for hosted database connections.

**Recommended order:** first close the access-control and connection issues; then establish a single metric and freshness contract across views; then fix notification and recovery monitoring; finally scale the interaction and data-fetch patterns as real records grow. Keep the application in prototype use until the deployment, data ownership, retention, backup, and recovery decisions in the project documents have named owners and accepted answers.

## SWOT

| Strengths | Weaknesses |
| --- | --- |
| **A coherent delivery workflow.** Drafts, quality checks, four-eyes approval, audit history, notices, evidence, and review packs form one lifecycle rather than six isolated dashboards. Database enforcement is a strong foundation. | **Some decision labels overstate what their calculations mean.** The “data as of” date mixes confirmation and ordinary update timestamps and is shared across domains; “On track” includes anything not overdue or stale; the MERL “With an approved value” tile counts a row even if its numeric value is null. |
| **Strong visual and product direction.** A calm green palette, restrained cards and charts, clear navigation, responsive patterns, a focused sign-in experience, useful empty states, and English/French switching make the app approachable. | **Some views use different representations of the same concept.** The pathway allows multiple concurrent active stages by design, while executive labels just the first stage and Portfolio distributes reforms using a single `current_stage` field. French Executive cards always use the English reform name. |
| **Good engineering baseline.** Strict TypeScript, lint, unit and database tests, CI builds for Node and Vercel, two Postgres versions, end-to-end coverage, backup/restore checks, and a CI load test are already present. Current local checks passed: 460 unit tests; typecheck (230 files); lint; build; bundle budget (100.6 KB gzip); production dependency audit (0 known advisories). | **Prototype data and operational readiness are not the same thing.** The live local view includes E2E accounts and seeded/demo activity, missing owners and no workstream hierarchy in the inspected reform path. Documentation says the July data needs refreshing and real ownership/hosting decisions remain open. |
| **Useful lower-bandwidth choices.** Most pages are server-rendered, the charts are native SVG, the client bundle is modest, evidence uploads can resume, and the update card supports drafts and works without JavaScript. | **Operational success can appear greener than the real outcome.** Individual email send failures are counted but the scheduled job still records success; a failed notification row prevents another send for that date; scheduled workflow setup checks may skip without failing the workflow. |
| **Security controls are designed into important paths.** Allowlisted sign-in, database-enforced admin MFA, role/scope policies, transactional approval, short-lived file links, upload ownership checks in normal routes, rate limiting, and redacted error messages are all present. | **There are several conditional authorization and privacy gaps.** Counterpart evidence access is not reform-scoped in RLS; a draft submitter may be able to present forged file paths to a privileged review-file resolver if the Data API is exposed; unsent browser drafts are not account-scoped; and risk reminders can reveal a risk description to a counterpart assigned as owner. |
| **The project has unusually good decision documentation.** Hosting, data assumptions, user roles, acceptance criteria, and unresolved decisions are written down, making the prototype easier to hand over and improve. | **Recovery and privacy obligations are not complete.** The codebase documents a weekly encrypted backup and a monthly manual second copy, while the product spec asks for daily backups and a tested restore. Retention, RPO/RTO, data-location, and legal review still need owners and decisions. |

| Opportunities | Threats |
| --- | --- |
| **Make every headline metric decision-grade.** Give each domain a freshness timestamp and coverage denominator; distinguish “last changed” from “last confirmed”; publish glossary definitions; reconcile stage and MERL counts across views. | **Users may act on stale or overly positive summaries.** A recent import or ordinary edit can make the dashboard look current while outcome measures remain months old. An “on track” label can include blocked or not-started items. |
| **Use the lifecycle to shorten review cycles.** Measure submit-to-approval time, first-pass gate success, return reasons, evidence completeness, unowned work, overdue follow-up, and update coverage by reform. Use those measures to target coaching, not to rank staff. | **Cross-reform political or evidence disclosure.** Counterparts are intentionally restricted from internal risks and other reforms. Evidence and notifications need the same scope controls as the page views. |
| **Make low-connectivity resilience visible.** Add explicit saved/unsaved/error states, preserve recoverable drafts when versions change, and define what “offline” covers. Provide lightweight monitoring for job, email, upload, and restore health. | **A trial host may be mistaken for a production posture.** The docs describe a London trial, a free database plan, weekly backups, and a hosted Data API disabled by setup. Runtime configuration and provider limits were not inspected during this review. |
| **Use one shared component contract for all views.** Reuse filter, empty-state, date, stage, and chart definitions; add a source-to-display metric dictionary and French parity checks. | **Sensitive evidence can travel through secondary channels.** Signed URLs, emails, review packs, logs, browser storage, backups, and support exports each need audience, expiry, and retention rules. |
| **Set measurable quality targets.** Use the existing load test and health route to agree service objectives for page response time, job completion, backup freshness, upload success, and restore time. | **Low connectivity and team turnover.** A high-dependency data-refresh process, incomplete ownership, and a single specialist handover create operational risk even when the application code is sound. |

## UI and interaction review

The overall layout is cohesive and readable: the sidebar groups work and views, chart summaries are accompanied by exact numbers, the Executive hero has a clear attention hierarchy, and the main pages use familiar tables and filters. The brand is distinct without relying on decorative imagery, and the design system documents contrast, focus, and chart conventions.

| Before | After | Why |
| --- | --- | --- |
| “Data as of 4 Nov 2026, the most recent confirmed update” is based on `max(coalesce(last_confirmed_at, updated_at))` across delivery flags and reused on Portfolio, Risks, MERL, Governance, and My items. | Show **last dashboard refresh** separately from **last confirmed data date**, with domain-level timestamps and the age/coverage of the actual records behind each view. | A delivery update can advance the shared date without refreshing indicator values, readiness assessments, risks, or governance. People need to know which part is current. |
| Executive’s stage track highlights both active stages but labels only the first one; Portfolio counts each reform at one `current_stage`. Pathway correctly displays the two active stages. | Keep the documented parallel-stage behavior, but show all active stages in Executive and make Portfolio’s “primary stage” rule explicit. Include the number of reforms with parallel stages. | A single hidden primary stage makes the overview disagree with the pathway and can distort a stage distribution. |
| Executive’s **On track** category means only “not overdue or stale”; this can include blocked, at-risk, or not-started work. | Rename it to **Not overdue or stale**, or define an on-track rule that also considers status and rating. Show the denominator and overlapping categories in the glossary. | The existing detail is candid, but the short label can mislead when scanned in a meeting. |
| MERL’s **With an approved value** count counts indicators with a latest approved history row, including O3.1 where the latest row is approved but its numeric value is null (`None`). | Separate **approved observation recorded** from **usable numeric value**, and show baseline/target/value coverage. Define treatment for narrative values such as TBC and N/A. | An approved row is not always a measurable value, so the current tile overstates numeric coverage. |
| The slide-over panel is an `<aside>` over a backdrop. It does not receive initial focus or trap focus; a keyboard Tab from the opened panel proceeds to the page skip link. | Give the panel an explicit interaction model: either a modal dialog with labelled title, initial focus, background inertness, Escape close, and focus restoration, or a non-modal disclosure that leaves the background usable. | This matters to keyboard and screen-reader users. Validate against WCAG 2.2 focus order and focus visibility criteria; automated checks alone are not enough. |
| The Executive reform card always renders `name_en`, even in French; other pages choose `name_fr` when available. | Use the same localized reform-name helper on all views and add a French content-parity check for names, dates, empty states, table headers, and emails. | Prevent a mixed-language view in a product whose users work in both languages. |
| At narrow widths, the pathway board switches to rows, but dense tables and long stage labels still need real-device review. | Test the primary owner, approver, counterpart, and admin tasks at 320–390 px, 200% zoom, and keyboard-only; keep sticky approval actions clear of focused controls. | Existing phone tests are a strong start; field and connectivity conditions call for a short acceptance session on low-end devices too. |

The visual baseline is already good. Prioritize semantic clarity, keyboard behavior, and a few localized details over a broad redesign. Use WCAG 2.2 AA as a practical target and manually verify focus, zoom, screen-reader names, and reduced-motion behavior.

## Security, privacy, and access-control review

Security controls are a meaningful strength, but the source-backed gaps below should be addressed before sensitive live records are used. Full attack paths, conditions, and evidence are in the generated [Codex Security scan report](</Users/akwasiappiah/.codex/state/plugins/codex-security/scans/Policy-reform-Dashboard_DRC/dce9780c5eefcf3a85bf102c7392021905b1fb68_20261104T215755Z_mrnjyqvf/report.md>); it records seven conditional findings (three medium, four low). This source review was partial, static, and did not inspect production deployment settings.

1. **Counterpart evidence scope:** `ev_read_cp` permits every evidence record marked `external` or `public` without checking reform scope. `/evidence/<id>` then signs any file path the user’s RLS-visible row returns. The role policy says counterparts see their reforms only. Define explicit public/programme-wide exceptions and require the appropriate linked reform for other external evidence. Add cross-reform metadata and download cases.
2. **Draft file references:** `review_files()` reads evidence paths from a user-controlled submission payload and joins instruction-upload references without validating ownership/provenance. A submitter can read their own draft details; the file endpoint signs or reads paths returned by the privileged function. This path requires authenticated Data API access, which hosted setup currently says it disables, and knowledge of another protected object path or upload ID. Resolve files only through verified owner-bound upload records and retain the Data API-off deployment assertion.
3. **Database TLS identity:** `hosted:setup` generates `sslmode=no-verify`, and backup conversion keeps encryption but does not validate the server certificate. Require a trusted CA and hostname verification in both `pg` and `libpq` paths before production credentials or restricted data use that connection.
4. **Shared-browser update drafts:** IndexedDB keys drafts by `entity:id`, not account, and restores them based only on item version. A later authorized account on the same browser profile can see or submit the first person’s unsent comments. Partition drafts by user and clear/expire them on sign-out and account change.
5. **Risk reminder scope:** the daily job builds risk reminder text from privileged risk descriptions and sends it to any active account listed as the risk owner; the email recipient selection does not exclude `viewer_counterpart`. A counterpart assigned as a risk owner could receive content from a domain that the UI and policy exclude. Decide whether ownership grants email access; otherwise suppress risk details for counterpart roles.
6. **Fail-closed function guard:** `send_training_notice()` uses `IF NOT is_admin()`. If `me()` is null (for example, an inactive or MFA-incomplete identity), SQL three-valued logic skips the denial branch. The function has `SECURITY DEFINER`. Reachability depends on the Data API or another direct RPC path; the hosted guide says that API is disabled. Use `is_admin() IS NOT TRUE` and explicitly grant execution only where needed.
7. **Standalone Node request size:** `/api/lang` is public and calls `request.formData()` before validating a two-letter choice. The default Node standalone adapter has no application-level size cap or rate-limit rule for this route. Add an ingress/server body limit before parsing; assess this specifically for the portable Node deployment, since the documented Vercel trial may impose a separate upstream cap.

The source audit found strong controls as well: MFA is checked in database identity as well as middleware; normal file uploads bind the authenticated user server-side; ordinary download links are short-lived; approvers do not edit submissions; and an update payload must pass the gate and approval rules before it reaches live data. The production gateway and deployed environment were not inspected. Do not interpret this local source review as a hosted penetration test.

Use OWASP ASVS 5.0 as a lightweight verification checklist tailored to the risk profile, rather than as a certification claim. Supabase’s guidance also supports keeping the Data API off when unused, applying RLS to exposed tables, and explicitly granting `EXECUTE` on functions. The code and deployment runbook should preserve the same invariant.

## Reliability, debugging, and operations

### What is already in place

- Request errors get a user-facing reference ID, a structured server log entry, and a restricted admin Errors page.
- Health checks report database/storage status without exposing sensitive detail.
- Admins can see recent job runs and run jobs manually; jobs use a database advisory lock.
- CI includes Node and Vercel builds, database migration and test jobs on PostgreSQL 15 and 17, local Supabase end-to-end tests, backup/restore validation, and a load test.
- The bundle budget and tested route weight put a useful ceiling on client payload growth.

### What to improve

- **Email retry and job status:** a failed `sendOnce` attempt writes `status='failed'`; the same person/kind/date conflicts on a later run and is skipped. `runJob` still writes `succeeded` when `emails_failed` is non-zero. This can silently lose a reminder while the admin view is green. Use a retryable outbox with claim/lease, retry count and backoff, record provider response IDs, and distinguish complete, partial, failed, and intentionally disabled delivery.
- **Scheduled-work visibility:** missing GitHub secrets make the scheduled jobs and backup workflow skip their substantive step. Add an independent expected-run/freshness monitor so “nothing ran” cannot look like “everything worked.” Alert on the last successful run time, not only returned HTTP errors.
- **Backup/recovery gap:** the prototype documents a Sunday encrypted GitHub artifact kept 30 days and a monthly manual second copy. The requirements call for daily database backups, a weekly second location under programme control, and a tested restore. Agree RPO/RTO with the programme, implement the cadence, alert on missing or old backups, and run scheduled restore drills into an isolated database/bucket. Track the last restore result as a first-class operational signal.
- **SMTP setup handoff:** the runbook lists `SMTP_PASS`, while the `hosted:setup` helper sends database, storage, and job secrets but does not set SMTP configuration. Make the missing manual step explicit or add a secure provider configuration flow, then require a controlled test message before declaring email enabled.
- **Diagnostics quality:** error records use a helpful request reference, but they still retain `userId`, path, stack, and caller-provided `detail`; the comment says “Nothing personal is kept.” Define field-level allowlists, retention, and redaction tests, and make the documentation match actual fields. Add correlation IDs and duration/pool metrics without logging request bodies or secrets.
- **Service indicators:** add latency, traffic, error rate, and saturation views for request routes, database pool, storage, upload completions, jobs, SMTP, and backups. Alert on symptoms and use correlated IDs to find causes. Agree service targets before choosing alert thresholds.

## Data, analytics, and product outcomes

The six views cover the intended management cycle: overall delivery, portfolio readiness, reform pathway, risks, MERL, and governance. The views intentionally distinguish proposed readiness scoring from confirmed scoring and avoid progress calculations where numeric baselines/targets are unavailable. That restraint is good. The product’s adoption will depend on bringing its owners and records to the same standard.

The inspected local dataset shows a rich demo but is not yet operationally complete: the Pathway page explicitly reports no workstreams yet and displays milestones directly under reforms; several items have no owner; outcome records are old or TBC; and the account/activity list contains E2E users. The project spec itself calls for a refreshed RA1 hierarchy and assigned owners before its end-to-end acceptance scenario. Treat this as a rollout dependency, not proof of an application defect.

Define a metric contract before changing charts:

- **Freshness:** separate event timestamp, last confirmed timestamp, source refresh timestamp, and assessment period. Do not use an unrelated domain’s latest edit to stand in for this one’s freshness.
- **Coverage:** display eligible denominator, records present, records usable, null/TBC/N/A counts, and age distribution.
- **Status:** define exactly when a record is complete, on track, at risk, overdue, stale, blocked, or unassigned. Explain overlaps and exclusions.
- **Stage:** preserve concurrent active stages, identify any user-approved primary stage, and ensure executive, portfolio, and pathway use the same source query/helper.
- **Quality:** track first-pass gate pass, accepted/rejected rows, returned approvals, evidence-validity, and update completion. A quality score is not an outcome measure and should not be used to rank individuals without an agreed fairness and gaming review.

Use an event model for adoption: update attempted, gate passed/returned, review wait time, approval/return, evidence completion, ownerless item resolved, and stale record confirmed. Collect only the fields needed to improve the process, publish retention, and report by reform/team rather than identifying individual performance by default.

## Prioritized incremental backlog

Effort is a rough engineering estimate: **S** = a focused change, **M** = several files plus migration/verification, **L** = cross-service or policy decision. Owners are proposed roles, not assigned individuals.

| Priority | Work item | Owner | Effort | Acceptance check |
| --- | --- | --- | --- | --- |
| **P0 — before live restricted data** | Scope counterpart evidence reads to linked reform/object; document programme-wide/public exceptions. | Security + data owner | M | Counterpart A cannot read/download reform B external evidence; explicit global-public fixtures still work. |
| **P0 — before live restricted data** | Resolve draft evidence, instructions, and batch files only from verified owner-bound upload records. | App + database | M | A submitter cannot attach or download another user’s upload by changing payload/reference fields; valid owner upload still flows through approval. |
| **P0 — before live restricted data** | Require CA and hostname verification for both application and backup database connections. | Platform | S/M | Generated hosted config cannot use `no-verify`; Node and backup clients pass against trusted CA and reject an untrusted endpoint. |
| **P0 — before counterpart onboarding** | Prevent daily risk-reminder email disclosure to counterpart roles unless policy explicitly grants that access. | Product owner + app | S | A counterpart assigned as risk owner does not receive risk descriptions unless policy and UI both authorize it. |
| **P1 — next iteration** | Define and implement the metric/freshness contract for Executive, Portfolio, Risks, MERL, Governance, and My items. | Product + data | M | Shared glossary; per-domain freshness; headline definitions have numerator/denominator; all views agree on the same test records. |
| **P1 — next iteration** | Correct MERL completeness semantics and null/latest-value rendering. | MERL owner + app | S | Approved-null observations are not counted as usable numeric values; TBC/N/A and target coverage are visible and tested. |
| **P1 — next iteration** | Represent concurrent stages consistently and localize Executive reform names. | Product + app | S/M | Two active stages render consistently in all three views; French Executive uses French names and proper fallbacks. |
| **P1 — next iteration** | Add retryable email outbox and truthful job outcomes. | App + platform | M | One SMTP failure leaves a retryable row; next attempt sends once; job UI/API says partial failure and provides counts. |
| **P1 — next iteration** | Make draft saves visible and account-scoped; preserve drafts across version conflicts for user review. | App + UX | M | User sees Saved/Saving/Not saved; another account cannot read/restore the draft; conflicts remain recoverable and explain the newer item version. |
| **P1 — next iteration** | Fix side-panel focus behavior and verify keyboard, screen-reader, zoom, reduced-motion, and phone tasks. | UX + frontend | M | Focus enters and returns correctly; modal background cannot receive focus if modal; all high-frequency paths pass manual WCAG 2.2 AA review. |
| **P1 — next iteration** | Add a small request-body limit to public multipart routes on standalone Node. | App + platform | S | Oversized form is rejected before `formData()` parsing; normal language switch still works without JavaScript. |
| **P1 — next iteration** | Fix `send_training_notice()` to fail closed on NULL and apply least-privilege RPC grants. | Database | S | Missing/inactive identity, aal1 admin, non-admin and anon calls fail; only authorized administrator call succeeds. |
| **P1 — next iteration** | Complete demo-data readiness and role-owner mapping. | Programme data owner | M/L | Named owners exist for open records; RA1 hierarchy is loaded; demo/E2E identities are not mixed with stakeholder demo content; refresh date and source are shown. |
| **P2 — production readiness** | Align backup frequency and second-copy controls with the spec; define RPO/RTO and retention. | Platform + programme owner | M/L | Daily DB backup, weekly second location, encrypted file restore, alert on missed runs, and recorded restore drill meet accepted RPO/RTO. |
| **P2 — production readiness** | Make missing cron secrets/config fail visibly and monitor last-success timestamps independently. | Platform | S | A missed schedule creates an actionable alert before the agreed freshness limit; skipped workflow cannot count as a healthy run. |
| **P2 — production readiness** | Add route latency/error/saturation and queue/delivery dashboards; define privacy retention for logs. | Platform + security | M | Four golden signals have agreed targets, alert ownership, correlation ID, retention, and a no-sensitive-body logging test. |
| **P2 — as real data grows** | Bound and measure view queries with pagination/lazy tab loading; use query plans at representative volumes. | App + database | M | MERL, Pathway, Governance, and search meet agreed p95 at a documented data volume without returning unnecessary hidden-tab data. |
| **P2 — governance** | Close hosting, legal/data-location, ownership, retention, and successor-admin decisions. | Project lead + legal + programme owner | L | Each decision has an approver, evidence, date, and updated runbook before production sign-off. |

## Suggested first 30 days

1. **Week 1:** approve the access model for evidence, drafts, risk notifications, and Data API exposure; close the P0 findings; confirm the data owner and hosting plan.
2. **Week 2:** agree metric definitions and stage semantics; fix the freshness, on-track, and MERL tiles; replace E2E/demo identities for any stakeholder demonstration.
3. **Week 3:** fix notification idempotency/status and make draft persistence visible and account-scoped; improve side-panel keyboard behavior.
4. **Week 4:** rehearse scheduled jobs and restore from backup; confirm a usable SMTP path; publish the operational dashboard and named on-call/escalation owner.

Keep a small release scorecard: cross-reform access denials, stale-data coverage, unowned open work, first-pass update quality, median submit-to-approval time, email retry backlog, last successful backup, and last successful restore. Agree targets with the programme instead of inventing thresholds from the demo.

## Review method and limitations

- Reviewed the current working-tree source at the revision above, project requirements/architecture/decision documents, migrations and RLS functions, principal server routes, UI source for all six management views and work queues, local interface states, CI and deployment/backup automation.
- Read-only live UI review on the local development server; no business records were changed. It showed a signed-in E2E account and seeded data, so those values are not treated as production observations.
- Current local checks: `npm test` passed **460 tests in 20 files**; `npm run typecheck` passed across **230 files**; lint and build passed; bundle check reported **100.6 KB gzip across five client files** against a 300 KB budget; `npm audit --omit=dev` reported **zero known vulnerabilities** across 326 production dependencies.
- The full database and browser end-to-end suites were not run in this fresh pass. CI configuration for those suites was inspected, but current CI results were not inspected.
- No hosted database, Vercel project settings, object bucket ACLs, SMTP provider, production logs, credentials, user interviews, or real counterpart account were inspected. Conditional findings identify those unknowns. No legal conclusion is made about DRC localisation or retention requirements.
- The security review report is source-only and partial in coverage; it is not a penetration test, provider configuration audit, or certification. The findings above should be treated as release-blocking review items until the named controls and deployment state are verified.

## References

- [OWASP Application Security Verification Standard 5.0](https://asvs.owasp.org/)
- [W3C Web Content Accessibility Guidelines 2.2](https://www.w3.org/TR/WCAG22/)
- [Google SRE: Monitoring Distributed Systems](https://sre.google/sre-book/monitoring-distributed-systems/)
- [Supabase: Securing your API](https://supabase.com/docs/guides/api/securing-your-api)
- [Supabase: Row Level Security](https://supabase.com/docs/guides/database/postgres/row-level-security)
