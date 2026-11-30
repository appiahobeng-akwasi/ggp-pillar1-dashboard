# GGP Pillar 1 Policy Reform Dashboard: product specification

Version 0.1, 3 November 2026. Author: Akwasi Appiah Obeng (Policy Reform Dashboard Specialist, TBI). Status: draft for Mike Nkongolo (Project Lead, Pillar 1).

## 1. Context

- **Programme.** Green Growth Programme (GGP), DRC. Five years, funded by FCDO, implemented by Adam Smith International (ASI) with a consortium including TBI.
- **Three components.** (1) Policy and institutional reform; (2) preparing farmers and agribusinesses to adopt the practices the reforms enable; (3) finance for the strongest businesses to implement new practices. This dashboard serves Component 1 (Pillar 1). Its MERL view also carries the logframe indicators for Components 2 and 3 and the cross-cutting GEDSI and PECA indicators, because they sit in the same logframe and the same data files.
- **Three reform areas.** RA1 Land Governance and Territorial Planning. RA2 Agricultural Finance and Risk-Sharing (TOR name: Financial Instruments and Agri-Finance Reforms; one name still to be agreed). RA3 Professionalisation of (Agricultural) Value Chains.
- **The problem the dashboard solves** (kickoff deck, 20 Oct 2026). Weak implementation of policy frameworks that already exist, fragmented mandates and ownership, low visibility of actions, dependencies and decisions, and reform traction that fades when context changes.
- **Core proposition.** Turn diagnostic priorities into sequenced, owned, evidenced and decision-ready implementation pathways. Shift the question from "where are we?" to "what must happen next, who owns it, and what is blocking movement?"
- **Assignment.** Up to 40 working days, 2 Nov 2026 to 31 Mar 2027, reporting to the Project Lead. TOR deliverables D1 to D10 (see 05_BUILD_PLAN.md).

## 2. What changed after the call with Mike (2 Nov 2026)

1. The Microsoft 365 / Power BI PoC was built only to show the idea. Production does not have to run on Power BI (confirmed).
2. Most users will sign in with personal Gmail and similar accounts. Tenant-bound Microsoft tools are a poor fit.
3. Open source is preferred.
4. Internet in Kinshasa is congested even on Starlink. The product must work on weak mobile data.
5. Agreed with Mike: first dashboard proposal by **13 Nov**; weekly review with Mike; first hosting discussion **6 Nov** (hosting will then be finalised with the team over time while the build goes ahead); edit access to the existing PoC granted; documentation starts in parallel.
6. Akwasi promised Mike a prototype.

The TOR asks the consultant to "assess technology and hosting options (Microsoft Azure, SharePoint Online, Power Platform, SQL Server, or equivalent) and recommend the most appropriate solution". An open-source stack is within scope as the recommendation. Confirm in writing with Mike before production.

## 3. Users and roles

| Role (app_role) | Who | Can read | Can write | Approves |
|---|---|---|---|---|
| super_admin | Akwasi during build; one named TBI/ASI admin after handover | Everything | Everything, incl. rules, thresholds, roles | Break-glass only, logged |
| programme_admin | Technical Secretariat | Everything | Submissions for any reform; users and scopes; reporting periods | Any reform |
| reform_lead | RA1, RA2, RA3 leads | Everything internal | Submissions for their reforms | Their reforms (can_approve) |
| contributor | Owners of workstreams, deliverables, activities, milestones (TBI staff, consultants, government focal points who log in) | Everything internal | Submissions for items in their reform scope | No |
| merl_officer | MERL lead and officers | Everything internal | Indicator values, evidence validation | Indicator values; evidence validation |
| viewer_internal | Programme Director, FCDO, ASI management | Everything internal | Nothing | No |
| viewer_counterpart | Government counterparts who only view | Their reforms only; evidence marked external or public; no risks, decisions, readiness or RACI | Nothing | No |

The Revised Scope of Work of 18 Nov 2026 names five roles. Decision 151 maps them onto these seven, and the admin guide (section 5) holds the full role and access matrix. What a government counterpart reads is being widened to the risks, decisions, actions and evidence entries of their own reforms; this is a proposal until open question 51 is answered (decision 149).

Rules:
- Sign-in by Google or email magic link. Only emails on the allowlist (app_users) can sign in. Personal Gmail is fine.
- MFA (TOTP) required for super_admin and programme_admin.
- Four-eyes: the approver cannot be the submitter, except super_admin break-glass, which is logged.
- Who can see whose data quality record: the user (their own) and admins. Nobody else.

Open question for Mike: who will actually update the data? 5 to 10 Secretariat staff, or 40 focal points across ministries? The answer shifts effort between bulk upload and the mobile form.

## 4. Information model (summary; full detail in 02_DATA_MODEL.md)

Spine: **Reform → Workstream → Deliverable → Activity**, with **Milestones** as decision or completion gates (linked to a reform, optionally to a deliverable; programme-wide milestones have no reform).

Every delivery object carries: owner (a registered person), start and due dates, forecast date when late, actual date when done, status, progress, dependencies, evidence, risks or blockers, decisions, next action, last confirmed date.

Linked objects: pathway stages per reform (7 stages: problem identified, reform agreed, technical design, consultation, validation, approval, implementation and institutionalisation; decision 184 merged the former stages 7 and 8), risks, decisions, actions, adaptations, evidence items, indicators and values, disaggregation facts, readiness assessments, governance RACI, learning log, reviews, escalations, snapshots, publications.

Workstream types (deck): policy, technical, stakeholder, implementation.

## 5. Data entry: three routes

All three routes write to `submissions`, run the same data quality gate, and need approval before anything reaches the live tables. Every attempt is logged.

### 5.1 Web form (primary)
- "My items" inbox: each signed-in owner sees the items they own, sorted by due date, with overdue and stale items first.
- Update card per item: status, progress, forecast date, actual date, next action, blocker, comment, evidence attach.
- Inline validation as the user types (blocking rules shown red; scored rules shown amber with the live quality score).
- Evidence attach: phone camera or file picker. Images resized in the browser to max 1600 px long edge, JPEG quality 0.7, before upload. Max 10 MB after compression. Types: pdf, jpg, jpeg, png, docx, xlsx.
- Drafts saved locally (IndexedDB) so a dropped connection loses nothing. Submit retries with backoff. Uploads are resumable (tus or chunked) for files above 2 MB.
- "Nothing changed" button: confirms an item is still accurate without editing it (updates last_confirmed_at through a light submission). This keeps staleness honest without forcing fake edits.

### 5.2 Bulk upload (Secretariat and MERL)
- Excel template (templates/Bulk_Upload_Template_v1.0.0.xlsx) with one sheet per entity, drop-down lists, date validation and bilingual instructions.
- Use for the first data load, monthly indicator values and catch-up updates.
- Flow: upload → file rules → row rules → **preview** with red (blocking) and amber (scored) cells → fix cells in the preview or re-upload → resubmit → pass → goes to approver.
- Blank ID on a new workstream, deliverable, activity or action: system assigns the next ID. Existing ID: update.
- The original file is stored for audit.

### 5.3 On behalf (most likely in practice)
- A Secretariat officer enters an update given by someone who does not log in (by phone, WhatsApp, meeting).
- Required: the person it came from (on_behalf_of_person_id). Optional: evidence of the instruction (photo of a minute, forwarded message).
- Records show "entered by A for B". Same gate, same approval.

### 5.4 Later (Phase 2): WhatsApp or email intake
Owner sends a photo of a minute or a short update to a number or address; it lands in a review queue for the Secretariat to turn into an on-behalf submission. Not in Phase 1.

## 6. Data quality gate

Full design in 03_DATA_QUALITY_GATE.md; machine-readable rules in rules/dq_rules.v1.json.

- File rules (bulk upload only) must all pass.
- **Blocking rules must be 100%.** Unknown IDs, values not on the agreed lists, invalid dates, missing owner on open items, "complete" without evidence and date, out-of-range numbers, writing outside your reform scope, changing a locked period.
- **Scored rules give a quality score 0 to 100. Pass mark 80** (configurable by super_admin).
- Pass = zero blocking failures and score ≥ 80. Otherwise reject, with a list of every gap in plain English and French, the row and cell, and how to fix it.
- Every attempt is logged (user, route, on-behalf person, template version, rule set version, rows, score, each failed rule and cell, outcome, link to previous attempt).
- Admin data quality page: first-time pass rate, average score, rejects per user, rules that fail most, time to fix, trend. Per-user figures are admin-only.
- Training loop: if one rule fails for more than 30% of active users in a month, review the rule or template first. If a user's first-time pass rate is below 60% over their last 5 submissions, suggest targeted training on their top three failing rules.
- The gate checks format and consistency, not truth. Truth is protected by the approval step, evidence validation and staleness checks.

## 7. Approval workflow

1. Submission passes the gate → status `proposed` → approver notified.
2. Approver (reform_lead with can_approve for every reform in the submission, or programme_admin; MERL for indicator values) sees a side-by-side of current and proposed values, the quality score, and evidence.
3. Approve → the server re-checks live-data rules (B03, B11, B12), applies the rows in one transaction, writes audit rows, sets last_confirmed_at, notifies the submitter.
4. Return with a note → status `returned` → submitter fixes and resubmits (new attempt in the same chain).
5. Withdraw: the submitter can withdraw anything not yet approved.
6. Evidence validation is separate: merl_officer or programme_admin marks each evidence item validated or rejected (with reason). "Complete" items whose only evidence is rejected are flagged on the dashboard.

## 8. Views (one system of record, six management views)

All views are built on the same tables; numbers must match across views. Filters everywhere: reform, workstream, owner, status, RAG, date range. Each view shows "data as of" and how many items are stale.

| View | Question | Contents |
|---|---|---|
| Executive | Are we moving? Where is attention needed? | RAG per reform; counts of items overdue, due in 30 days, stale; open high risks; decisions pending; escalations at levels 3 and 4; quality score trend |
| Portfolio | Which reform is ready? How do reforms interact? | Readiness (six dimensions, computed score); current pathway stage per reform; dependencies across reforms; stage distribution |
| Pathway | Where is each reform in its journey? | 8-stage track per reform with entry and exit dates, evidence and validation status, owner; drill down Reform → Workstream → Deliverable → Activity → Milestone; next action on each |
| Risk and bottleneck | What could stop delivery? | 5x5 heatmap (inherent and residual), risk list with owner, trigger, review date, overdue reviews; blockers and overdue items grouped by owner and institution |
| MERL | What are we achieving and learning? | Indicators with baseline, Year 1 target, life-of-programme target (once confirmed), latest approved value, confidence, proxy flag, evidence; disaggregation (gender, province, CSA adoption); learning log |
| Governance and adaptation | What decision or change is required? | Decision log with follow-up actions and status; adaptations; RACI; review calendar; review pack generator |

Plus:
- **My items** (owner inbox) and **Approvals** (approver queue).
- **Data quality** (admin).
- **Users and access** (admin).
- **Review pack**: one-click PDF or HTML for the monthly Pillar 1 review and the Quarterly Strategy Review (QSR), built from the escalations at level 3 and above, decisions due, items overdue, risk changes, indicator movements. Use the governance vocabulary already in use: Prepare, Review, Decide, Track; Tier 1 informed, Tier 2 reviews/endorses, Tier 3 approves.

## 9. Operating model the product must fit

Update (ongoing) → Prepare (monthly or quarterly) → Review (QSR, governance) → Decide (Tier 1/2/3) → Track (post-review) → Learn (after-action review, annual). The dashboard prepares reviews, captures decisions and tracks follow-through. It must not create a parallel governance process.

Cadence to propose: owners update weekly (or confirm "nothing changed"); monthly cut-off two working days before the Pillar 1 review; monthly indicator values by the 5th; quarterly snapshot frozen at quarter end.

## 10. Escalation ladder and notifications

| Level | Trigger | Action |
|---|---|---|
| 0 | Due in 3 days and not complete | Reminder to owner |
| 1 | 1 day overdue | Owner and workstream lead |
| 2 | 7 days overdue | Added to the next Pillar 1 review agenda |
| 3 | 14 days overdue | Programme Director's list |
| S | Not updated or confirmed for 30 days | "Stale" reminder to owner; counts on the Executive view |
| P | Pathway stage unchanged for two review cycles (from the PoC trigger) | Flag on Pathway view and review agenda |
| R | Open risk past its review date | Reminder to risk owner |

Rules: one reminder of each kind per item per person per day (unique index). Weekly digest every Monday 07:00 (Kinshasa is UTC+1) to each owner (their items) and to admins (portfolio). Email by a transactional email provider. In-app notices for everything. Escalations are rows in `escalations`, resolved when the item moves.

## 11. Non-functional requirements

- **Low bandwidth.** First load under 300 KB of JavaScript compressed; views render server-side; tables paginate at 50 rows; charts are SVG, no heavy charting library on first load; images lazy-load; works on a mid-range Android phone on 3G.
- **Languages.** English and French, chosen by each user with an EN | FR switch in the header. The choice is saved to their profile and applied on every page, email and gate message. First visit follows the browser language, falling back to English. Every string goes through an i18n layer from day one, including gate messages, emails and the upload template instructions. Dates shown as 14 nov. 2026 (FR) or 14 Nov 2026 (EN).
- **Accessibility.** Keyboard usable, visible focus, colour never the only signal (RAG pills carry text).
- **Security.** Row-level security in the database; allowlist sign-in; MFA for admins; PKCE auth flow (not implicit); service keys server-side only; strict Content Security Policy (no inline scripts, images only from own origin and storage); rate limits on uploads and auth; file type sniffing on upload; evidence files served through signed URLs with short expiry.
- **Audit.** Before and after for every change, with actor, on-behalf person and submission.
- **Backups.** Daily database backups kept 30 days; weekly export of the database and evidence files to a second location under programme control; a tested restore before go-live (documented in D6).
- **Data classification.** The source workbook is marked Restricted. Treat all data as Restricted unless an item is marked external or public.
- **Portability.** Plain Postgres schema in versioned migrations (nothing created by hand in a hosted console). Evidence in S3-compatible storage. The app must be able to move from managed hosting to a self-hosted or in-country server without code changes beyond configuration.
- **Testing.** Unit tests for every data quality rule (pass and fail case each), the RAG function, the score formula and ID generation; integration tests for submit → gate → approve → apply; RLS tests per role. CI runs them on every pull request.

## 12. Out of scope for Phase 1

WhatsApp or email intake; offline-first sync beyond saved drafts; public website; integration with other GGP systems (pipeline tracker, ASI MIS); AI drafting; automated translation; native mobile app.

## 13. Acceptance for the 13 Nov prototype

1. Sign in with Google (allowlisted Gmail) works; a non-listed account is refused.
2. RA1 shown end to end with real refreshed data: at least 2 workstreams, their deliverables, activities and milestones, each with an owner.
3. Executive and Pathway views work on a phone over a throttled 3G profile.
4. An owner updates a milestone with evidence on the web form; the gate scores it; an approver approves; the views change; the audit log shows before and after.
5. A bulk upload with deliberate errors is rejected with a clear gap list; fixed in the preview; passes on the second attempt; both attempts appear on the data quality page.
6. An on-behalf entry shows "entered by A for B".
7. Any user can switch the interface between EN and FR, and the choice sticks.
8. A one-page note explains what is prototype, what is not, and the decisions needed (hosting, ownership, names, targets).
