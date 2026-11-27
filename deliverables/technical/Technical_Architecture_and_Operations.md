# GGP Pillar 1 Policy Reform Dashboard
## Technical architecture, security & operations pack

**Democratic Republic of the Congo · Green Growth Programme · Pillar 1**  
**Version 1.0 · 5 November 2026 · Working technical baseline**  
**Audience:** engineering, platform, security, data and programme administrators  
**Status:** describes the current trial architecture and the repository design; production hosting and operational ownership remain subject to programme approval.

> This pack is based on the working repository and current project records. It is not a penetration test, provider configuration audit, legal opinion, or production readiness certification. Do not load restricted live records until the open security and hosting decisions in this pack are closed.

<div class="page-break"></div>

## 1. Executive summary

The dashboard is an operational information system for Pillar 1 policy reform delivery. It brings reform pathways, owned delivery commitments, evidence, risks, decisions and logframe indicators into a shared review workflow. It is designed to support the programme’s existing governance cycle, not replace it.

The application uses a small server-rendered Astro and TypeScript front end, PostgreSQL as the system of record, Supabase services in the current hosted trial, private S3-compatible evidence storage, and Resend-backed transactional email. Updates enter through web forms, controlled spreadsheet imports, or Secretariat entry on behalf of a non-login owner. A shared validation gate checks each submission; a separate authorized reviewer approves it before data changes in the live tables. Audit events preserve the actor and before/after state.

**Architecture decision status:** plain PostgreSQL, versioned SQL migrations, lightweight server rendering, low-bandwidth behavior and role-scoped access are design commitments. Vercel and Supabase are documented as a trial deployment, not the final production decision. The reference assessment deck’s earlier Microsoft/Power BI options are historical exploration and are not the current approved architecture.

### Decisions required before production

| Decision | Required owner | Evidence to close |
|---|---|---|
| Hosting account, region, data classification, retention and location | Project Lead + programme security/legal | Written programme/FCDO/ASI requirements and approved hosting record |
| Successor technical owner after March 2027 | Project Lead | Named person/team, skills, access, support and handover plan |
| Counterpart access to evidence and risk notifications | Data owner + security | Approved sharing matrix and negative cross-reform tests |
| Recovery objectives and backup cadence | Programme owner + platform | Agreed RPO/RTO, monitored backups and successful restore drill |
| User and reform ownership | Secretariat + reform leads | Named owners, approval scopes, refreshed RA1 hierarchy |
| MERL targets and indicator semantics | MERL lead | Signed-off baselines, Year 1/life-of-programme targets, null/TBC rules |
| Production entry criteria | Project Lead + technical owner | Go-live checklist in §12 signed and evidenced |

<div class="page-break"></div>

## 2. Programme and product context

The Green Growth Programme is a five-year DRC programme funded by FCDO and implemented by Adam Smith International with a consortium that includes TBI, according to the project specification. Its three components are: policy and institutional reform; support for farmers and agribusinesses to adopt enabled practices; and finance for stronger businesses to implement those practices. This product serves Pillar 1, the policy and institutional reform component. Its MERL view also carries the cross-component logframe indicators, including GEDSI and PECA indicators, because they are managed in the shared logframe and source data.

Pillar 1 works across three reform areas: **RA1 Land Governance and Territorial Planning; RA2 Agricultural Finance and Risk-Sharing** (TOR wording: Financial Instruments and Agri-Finance Reforms; naming is still to be confirmed); and **RA3 Professionalisation of Agricultural Value Chains** (official form to confirm). The kickoff problem statement emphasizes weak implementation of existing policy frameworks, fragmented mandates, low visibility of actions and dependencies, and loss of reform traction as context changes.

The product’s contribution is practical: connect diagnostics to sequenced, owned, evidenced actions; surface blockers and decisions; prepare monthly and quarterly reviews; and track decisions after the meeting. It does not set policy, determine legal status, validate political commitments, or replace programme governance.

## 3. Scope, users and operating workflow

### Product boundaries

**In scope:** executive, portfolio, pathway, risk, MERL and governance views; My Items and approvals; evidence; a bilingual submission gate; controlled bulk upload; on-behalf entry; administration; notices and scheduled reminders; review packs; audit and data quality.

**Out of scope for the current phase:** WhatsApp/email intake, public access, automated policy recommendations, a native mobile application, integrations to other GGP systems, and fully offline synchronization. Local drafts and resumable upload support do not amount to offline-first synchronization.

### Roles and authorization intent

| Application role | Typical user | Intended access |
|---|---|---|
| `super_admin` | Named technical break-glass administrator | Full administration; exceptional changes are logged; MFA required |
| `programme_admin` | Technical Secretariat | Programme operations, user/scope administration, submissions and approvals; MFA required |
| `reform_lead` | Lead for RA1, RA2 or RA3 | Reform-scoped updates and approvals only for granted reforms |
| `contributor` | Workstream/delivery owner | Create submissions in assigned reform scope; no approval |
| `merl_officer` | MERL team | Indicator values and evidence validation |
| `viewer_internal` | Programme leadership, FCDO/ASI management | Internal read-only views |
| `viewer_counterpart` | Government counterpart | Scoped read-only access; only approved external/public evidence; no internal risks, decisions, readiness or RACI |

Apply least privilege. Authentication is not authorization: each action must also pass server-side role and reform-scope checks and database row-level security (RLS). Approval must be performed by someone other than the submitter, except a logged super-admin break-glass action.

### One controlled write path

`Web form / bulk upload / on-behalf entry → file and field validation → blocking checks + scored quality gate → proposed submission → authorized reviewer → live-data recheck → transactionally apply → audit + notice`.

All paths must converge on the same authoritative server-side rule engine. The browser may provide helpful early hints, but is never authoritative. Rejected and returned attempts stay traceable. Evidence validation is a separate MERL/admin action.

<div class="page-break"></div>

## 4. Application architecture

### Logical components

| Layer | Current implementation | Design rule |
|---|---|---|
| User interface | Astro server-rendered pages, TypeScript, small React islands where useful, CSS design tokens | Keep initial JavaScript small; render primary content on the server |
| Application services | Route handlers and shared domain modules | Validate input at the boundary; authorize before privileged access; do not trust client state |
| Identity | Supabase Auth, Google or email magic links, allowlist-backed app user record | PKCE; one-hour-or-shorter single-use links; admin TOTP MFA |
| System of record | PostgreSQL schema in ordered `db/migrations/` | Schema is version-controlled and portable; no console-only schema changes |
| Evidence | Private S3-compatible bucket and signed downloads | Bind upload ownership on server; use detected file type, size limits and short-lived access |
| Email | Resend via SMTP for sign-in/reminders | Sending domain authentication; tracking off for one-time links; secrets server-side |
| Scheduled work | GitHub Actions in the trial; app job endpoints protected by `JOBS_SECRET` | Idempotent jobs, visible last-success status and independent missed-run alerts |
| Hosting | Vercel Pro London for app; Supabase London free trial for DB/auth/storage | Trial only; production decision pending; portability via configuration |
| Delivery | GitHub Actions CI and versioned migrations | Review, automated verification, deployment record, rollback/restore plan |

### Data lifecycle and trust boundaries

1. A user authenticates and receives a session. The app checks the allowlist and user status before serving the protected route.
2. A form or import is validated server-side. File uploads are isolated from the data submission and associated with the authenticated user.
3. Shared data-quality rules detect structural, domain and scored-quality gaps. The gate does not establish whether a claim is true.
4. An authorized reviewer checks changes, source/evidence, scope and quality, then approves or returns with a reason.
5. A transaction rechecks live constraints, writes accepted values and append-only audit records, and updates the appropriate views.
6. Evidence is served only after role, reform, object, and file-provenance checks; signed links expire.
7. Metrics and review packs aggregate approved records and display the data-as-of date, stale items and sample-data labels.

### Core information model

The delivery spine is **Reform → Workstream → Deliverable → Activity**, with milestones linked at reform or deliverable level. Supporting records include reform pathway stages, risks, decisions, actions, adaptations, evidence, indicators/values, readiness assessments, disaggregations, governance assignments, learning, reviews and snapshots. Link tables attach evidence/risks/decisions/dependencies to relevant objects. IDs are stable, unique and never reused; archived records use `archived_at`.

Controlled vocabularies and calculated fields (RAG, readiness, overdue, stale) need a published metric contract. Do not let each view independently infer status. The current product review notes unresolved semantics for latest approved null MERL values, concurrent pathway stages, freshness fields and coverage denominators.

<div class="page-break"></div>

## 5. Security and privacy baseline

### Current controls represented in code/design

- Allowlisted accounts and disabled-user checks; personal Gmail and similar addresses are supported.
- MFA required for privileged administrators, with database-side assurance checks.
- Database RLS policies and explicit reform scopes; privileged service credentials intended for server-side use only.
- PKCE-based authentication design; single-use short-lived magic links.
- HTTP security headers and a restrictive Content Security Policy.
- Request rate limiting, upload size/type validation, magic-byte sniffing, private evidence storage and signed URLs.
- Submission approval separation and change audit; structured request reference IDs; protected administrative error view.
- Health endpoint, job history, backup/restore scripts and CI checks.

These controls are implementation evidence, not proof of the deployed configuration. The production gateway, live database policies, object bucket, provider account and actual secrets were not independently inspected.

### Release-blocking security work from the current source review

| Priority | Finding / risk | Required closure evidence |
|---|---|---|
| P0 | External/public evidence read policy does not enforce counterpart reform scope; signed evidence path can be reachable across reforms | Restrict by linked reform/object; explicit global-public exception; test denied cross-reform metadata and download |
| P0 | Review file references can be supplied through payload paths without proving owner-bound upload provenance | Resolve only from verified upload records; tamper test for another user’s upload/reference |
| P0 | Hosted setup documented `sslmode=no-verify` for app/backup DB connections | Require trusted CA and hostname verification for Node and backup clients; reject untrusted endpoint |
| P0 before counterpart use | Risk reminder email may disclose risk detail to a counterpart assigned as risk owner | Suppress sensitive detail unless policy explicitly grants it; test actual recipient/content |
| P1 | Local browser drafts use entity IDs without account partition; shared browser profile can expose another user’s unsent draft | Partition by user; clear/expire at sign-out/account switch; test shared-profile behavior |
| P1 | `send_training_notice()` admin guard can fail open on SQL NULL identity and has SECURITY DEFINER implications | Use `IS NOT TRUE`; explicit least-privilege EXECUTE grants; role and anonymous negative tests |
| P1 | Public `/api/lang` parses multipart form before size bound on portable Node host | Bound request body before parsing and test oversized request |
| P1 | Error logging includes user ID, route, stack and caller detail despite a “nothing personal” comment | Field allowlist, redaction tests, no secrets/body, retention and access policy |

See the product review source document for detailed attack-path conditions. Findings are conditional, source-based and not evidence of exploitation. Do not call the current review a penetration test or certification.

### Security engineering rules

1. **Default deny:** reject unrecognized role, missing identity, inactive user, missing scope or indeterminate policy result.
2. **Check every data plane:** database row access, server routes, evidence metadata, signed-download path, exports, email and review packs all need the same confidentiality boundaries.
3. **Secrets:** never commit secrets or put service keys in client bundles, logs, generated documentation or support tickets. Use separate credentials per environment; rotate after exposure; store break-glass details in an approved password manager.
4. **Files:** allowlist extensions and detected MIME; cap sizes; reject macro-enabled or malformed files; store originals privately; do not execute or render untrusted active content.
5. **SQL and input:** parameterize queries, validate enums/IDs/dates at server boundary, avoid unsafe HTML, and use transaction-level checks for approval application.
6. **Audit:** record actor, on-behalf person, timestamp, submission, changed field and before/after values; exclude credentials and raw sensitive payloads.
7. **Dependencies and change:** review dependency alerts, lockfile diffs, migrations and policy changes; use peer review and CI; maintain a tested rollback/recovery path.
8. **Privacy:** define data classification, purpose, minimization, retention, deletion, access review and incident escalation with the programme owner before production.

Use OWASP ASVS 5.0 as a tailored verification checklist. This is not an ASVS certification claim. Map requirements to actual controls, tests and evidence before launch.

<div class="page-break"></div>

## 6. Data quality, MERL and governance integrity

The gate has three classes: file-level rules for spreadsheets, blocking rules for non-negotiable constraints, and scored rules for completeness/quality. Current design uses a pass threshold of zero blocking failures and a quality score of at least 80, subject to named approval of thresholds. Every attempt stores the rule-set/template version, route, actor/on-behalf person, affected row/cell, score, failures, outcome and link to prior attempt.

**Interpretation limit:** the gate checks structure and consistency, not truth. Approval and evidence validation are separate. A quality score is not an outcome score and must not become an individual performance ranking without a fairness and gaming review.

Before using headline indicators, publish definitions for: numerator and denominator; eligible universe; refresh timestamp versus last-confirmed timestamp; stale threshold; on-track/RAG calculation; missing/TBC/N/A/null treatment; target year; confidence/proxy flags; stage-selection rule; archived/excluded records. Show coverage and age alongside values. Do not count an approved null as a usable numeric value.

### Source-data handling

The source review records conflicting and stale inputs, missing Workstream/Deliverable/Activity hierarchy, late milestone/risk refreshes, conflicting progress snapshots, unconfirmed target variants, reform naming variants, duplicate identifiers, inconsistent controlled lists, and data requiring owner validation. Master Data was treated as source of record, with extra PoC records explicitly tagged; 138 seed transformations are logged. Historical values should remain labelled as history or “needs refresh,” not be repeated as current fact. Obtain reform-lead confirmation and named owners before any demonstration that could be mistaken for operational truth.

<div class="page-break"></div>

## 7. Debugging and incident operations

### Diagnostic path

**User report → reference ID → restricted error record → correlated route/job/request → dependency health → safe reproduction → fix/rollback → confirmation.** Ask for the visible reference ID, time and page. Never ask users to paste a magic link, session token, password, evidence file or restricted data into a ticket.

| Symptom | First checks | Safe response |
|---|---|---|
| Sign-in email missing/expired | Confirm allowlisted address; spam; Resend sender/domain status; link tracking disabled; provider logs | Resend a new link. Each link is single-use and short-lived; avoid email scanner prefetch by using the intended confirmation flow |
| “Something went wrong” with reference | Admin → Errors; timestamp/route; health; recent deploy; redacted logs | Diagnose using reference; report user-safe status; never expose stack to users |
| Update rejected | Read bilingual row/cell gate report; check rule and template version | Correct source values; resubmit; retain failed attempt for traceability |
| Approval not visible | Role, reform scope, approver mapping, pending status, submitter/approver separation | Reassign through authorized admin; never edit underlying live rows manually |
| Evidence download denied | User role, linked object/reform, evidence state, upload provenance, bucket permissions | Do not share bucket credentials or bypass signed-link checks |
| Job failed / reminders missing | Admin → Jobs, last successful run, GitHub Actions secrets, endpoint/DB/provider health | Rerun only after cause is understood; ensure partial email failures are not reported as success |
| Health endpoint returns 503 | DB and storage availability, TLS identity, provider incident, deploy | Escalate platform issue; do not expose dependency details publicly |
| Suspected data disclosure | Stop affected access path, preserve limited audit evidence, notify named security owner | Follow programme incident process; do not delete logs or investigate outside authorization |

### Reliability signals to add

Adopt the four service signals: request latency, traffic, errors and saturation, segmented by route without sensitive labels. Add DB pool wait/connection saturation, upload completion/failure, email queue/retry age, job expected-versus-actual freshness, backup age, restore-test age and object-storage errors. Define service targets and who receives alerts. Missing configuration or a skipped workflow must not look green. Email needs a retryable outbox and truthful `complete / partial / failed / disabled` job outcomes. Current source review reports failed delivery can be skipped on later conflict and a job can show succeeded with email failures; fix before relying on reminders.

### Incident severity and communications

- **Sev 1:** unauthorized exposure, corruption, or broad outage. Disable affected route/key; preserve audit evidence; notify named programme security and project owner immediately; follow their reporting timetable.
- **Sev 2:** restricted-user workflow blocked, critical scheduled delivery/backup failure, or repeated data loss risk. Assign technical owner same working day; communicate workaround and next update time.
- **Sev 3:** isolated non-sensitive defect with workaround. Log reference, owner and target release.

The programme must approve actual contact names, escalation channels, severity definitions and external notification obligations. Do not invent notification deadlines.

<div class="page-break"></div>

## 8. Deployment and change management

### Current trial topology

- Application: Vercel Pro, London (`lhr1`).
- Database, identity and file service: Supabase project in London (`eu-west-2`), free tier in the documented setup.
- Scheduled work and encrypted weekly backup artifact: GitHub Actions.
- Transactional email: Resend over SMTP from `ggpdashboard.org`.

The trial has material limitations: Supabase free tier can pause and does not provide daily backups; Vercel per-function in-memory rate limits and resumable upload locks are not shared across copies; scheduled workflow secrets can cause skips; trial topology and production account ownership are not settled. Region selection does not by itself establish compliance. Seek the programme’s written legal/security view on DRC data-localization, data classification and retention; do not infer legal obligations from this guide.

### Release sequence

1. Create a reviewed change/branch and document user-visible scope and data/security impact.
2. Review migration ordering, permissions, RLS, function `SECURITY DEFINER`, grants and rollback behavior.
3. Run automated CI checks configured in the repository: typecheck, lint, unit tests, database/RLS tests, migration checks, E2E where configured, bundle budget, backup/restore and load test. Inspect the relevant CI run; a configured check is not evidence it passed for this release.
4. Apply migrations in order through the controlled migration command. Do not make manual production schema edits. The current working tree includes migration `0023_sidebar_preference.sql` for the user-selected sidebar behavior; ensure all pending migrations are applied before deploying code that depends on them.
5. Deploy to staging/trial; verify sign-in, EN/FR, authorized/denied scopes, update→gate→approval, evidence, jobs, health, email and error reporting.
6. Promote using a documented rollback plan; check `/healthz`, last successful scheduled job and alert state.
7. Record commit, migration IDs, deploy URL/environment, operator, time, smoke-check results and rollback point.

### Secrets and configuration classes

Keep `.env.hosted` local and ignored. Use a separate environment secret store for Vercel and GitHub. Protect `DATABASE_URL`, DB/service/admin keys, storage access keys, SMTP credentials, `JOBS_SECRET`, backup encryption passphrase and provider tokens. Configuration names in `.env.example` are not secret values. Never expose actual values in packs, screenshots, sample logs or slides. Disable test routes and IP exemptions outside tests.

### Database connection integrity

Before restricted production use, require CA trust and hostname verification on application and backup connections. The current security review flags a `no-verify` path in the hosted setup/runbook. Verify both the Node `pg` client and `pg_dump/pg_restore` path reject an untrusted certificate and mismatched host.

<div class="page-break"></div>

## 9. Backup, restore and continuity

### Required policy (to agree and implement)

The product requirements specify daily database backups retained 30 days, a weekly export of database plus evidence copied to a second programme-controlled location, and a tested restore before go-live. Current trial runbook documents weekly encrypted GitHub artifact backups (30-day retention) and a monthly manual second copy; that does **not** yet meet the daily/weekly-second-copy requirement. Confirm achievable recovery point objective (RPO), recovery time objective (RTO), retention and encryption-key custody.

### Operational procedure

**Routine:** check the most recent expected run, verify encryption/artifact integrity, copy the weekly package to an independent programme-controlled location, record backup age and operator. Restrict access to backup data at least as strongly as the live system.

**Restore rehearsal:** use an isolated empty database and empty test bucket; restore database and files; verify table counts and checksums; run app health; sign in; inspect representative approved data and evidence; record elapsed time, data loss window, issues and corrective owner; delete the rehearsal environment securely.

**Live restore:** obtain incident lead approval and select a known backup; pause writes; restore to a clean target; verify checksums/schema and app health; switch configuration; verify critical flows; tell users which time window needs re-entry; preserve the failed system as evidence until incident lead authorizes disposal. Never test restore against the live database.

### Recovery targets

RPO/RTO are **not yet approved**. Do not imply that the current trial meets a numeric availability or recovery guarantee. Choose them with the programme, then measure actual restore duration and schedule alerting against the targets.

<div class="page-break"></div>

## 10. Accessibility, performance and localization

- Target WCAG 2.2 AA as a product goal. Audit semantic names, keyboard flow, visible focus, focus order/restoration, color contrast, 200% zoom, screen-reader announcements, reduced motion and errors. Manual task testing remains required.
- The product specification sets a ≤300 KB compressed first-load JavaScript budget, server rendering, 50-row pagination, SVG charts and low-end Android / weak-data support. Verify budgets on the built artifact and user tasks; targets are not field performance measurements.
- Provide EN/FR parity for UI labels, validation errors, emails, review packs, dates, names and empty/loading/error states. Use a glossary reviewed by the programme. French source text is identified as first draft in the project records; obtain French-language review.
- Never rely on color alone for RAG/status. Prefer progressively disclosed details and usable narrow-screen tables. Test the “My items → update → evidence → submit” and “approval → compare → decide” journeys at real mobile widths and keyboard-only.

## 11. Verification matrix

| Control area | Required proof | Owner |
|---|---|---|
| Authentication and MFA | Allowlisted and rejected-user journeys; admin MFA enrollment/reset; expired link handling | Identity owner |
| Authorization/RLS | Role × action × reform matrix; positive and negative DB/API/export/download tests | Security + DB owner |
| Evidence | Ownership/provenance tamper test, counterpart scope, signed-link expiry, bucket privacy | App + storage owner |
| Submission | Rule pass/fail cases, score arithmetic, versioned rules, approval four-eyes, atomicity, audit before/after | Product + app owner |
| Data quality/MERL | Null/TBC/N/A and target year contract, coverage denominator, freshness consistency | MERL/data owner |
| Privacy | Log field allowlist, retention, access review, redaction test, incident workflow | Programme security |
| Operations | Job retry/partial outcome, missed-run alert, backup age, isolated restore drill, health monitoring | Platform owner |
| Performance | Bundle size, route p95 at agreed volume, low-bandwidth/mobile behavior | App/platform |
| Accessibility/localization | WCAG-informed manual checks and French content parity | Product/UX |
| Governance | Decision owners, change record, release/rollback and handover | Project Lead |

Use a traceability record with: requirement/control, source, implementation location, test ID, evidence link, reviewer, date, status and known exception. Do not report “compliant” without scope and evidence.

<div class="page-break"></div>

## 12. Production go-live checklist

**Governance & ownership:** named product/data/security/platform owners; successor maintainer; approved role and evidence-sharing matrix; agreed official RA2/RA3 names; counterpart onboarding approach; support contact and escalation path.

**Data:** named owners on open items; refreshed RA1 hierarchy and stale dates; source of record recorded; duplicates and target conflicts resolved; samples clearly labelled; retention and deletion rules; approved metric contract.

**Security:** P0 fixes closed with tests; CA/hostname TLS verification; Data API exposure minimized/disabled if unused; least-privilege function grants; upload reference ownership; counterpart cross-scope denial; admin MFA; secret rotation and separate environments; provider and backup access review.

**Resilience:** daily backup policy, independent weekly second copy, encrypted key custody, RPO/RTO approved, alerts on missing runs, successful restore drill and incident runbook.

**Service operations:** expected-job monitor, retryable email delivery, logs sanitized and access-controlled, uptime/health monitoring, route/database/storage/job signals, alert ownership, change and rollback records.

**User readiness:** EN/FR review, admin training, user onboarding, accessible core tasks, low-bandwidth acceptance, contact for sign-in and data corrections.

**Approval:** record named sign-off with date and evidence; no check should be marked complete by assumption.

## 13. Repository map and support commands

- Product requirements: `docs/01_SPEC.md`
- Schema/business entities: `docs/02_DATA_MODEL.md`, `db/migrations/`
- Data gate: `docs/03_DATA_QUALITY_GATE.md`, `rules/dq_rules.v1.json`
- Hosting, trial configuration and environment variables: `docs/04_ARCHITECTURE_AND_HOSTING.md`, `.env.example`
- Source lineage/issues: `docs/06_SOURCE_DATA_REVIEW.md`, `seed/`
- Decisions: `docs/07_DECISIONS_AND_OPEN_QUESTIONS.md`
- User/admin/SOP documentation: `docs/manuals/`
- Security controls: `src/lib/auth/`, `src/lib/security/`, `db/migrations/0003*`, `db/migrations/0021*`
- Local commands: `npm run typecheck`, `npm run lint`, `npm test`, `npm run test:db`, `npm run test:e2e`, `npm run build`, `npm run check:bundle`, `npm run backup`, `npm run restore`

Check the source of truth before commands because deployment details evolve. Never run a destructive reset against a remote environment. Use an isolated database for restore and test work.

## Appendix A. References and assurance limits

Internal sources: project product spec, data model, data-quality design, architecture/hosting record, build plan, source-data review, decision log, design system, product SWOT/review, admin/user manuals and SOPs, current application source, migrations and CI workflow definitions (repository state reviewed 5 November 2026).

External standards and official guidance to use as implementation references: [OWASP Application Security Verification Standard (ASVS) 5.0](https://asvs.owasp.org/); [W3C Web Content Accessibility Guidelines 2.2](https://www.w3.org/TR/WCAG22/); [Google SRE monitoring guidance](https://sre.google/sre-book/monitoring-distributed-systems/); [Supabase API security](https://supabase.com/docs/guides/api/securing-your-api) and [PostgreSQL row-level security](https://supabase.com/docs/guides/database/postgres/row-level-security). These references are implementation guidance, not claims that this application has passed a formal audit.

**Assurance limits:** source-based review only. No production deployment, hosted provider settings, real user interviews, independent penetration test, legal opinion, incident-response exercise, or production restore was performed as part of authoring this pack. Repository CI definitions are not substituted for release-specific passing evidence. This documentation baseline also includes the account preference for a fixed or hideable navigation sidebar; its current implementation persists a preference and requires its migration.
