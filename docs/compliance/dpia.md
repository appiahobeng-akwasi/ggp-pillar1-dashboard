# Data protection impact assessment (DPIA): Component 1 Policy Reform Dashboard

**Status: DRAFT for Adam Smith International (ASI) to complete and sign off.** Prepared on
2 December 2026 from the code, the hosting set-up and the project's decision log. It follows the
headings of the UK Information Commissioner's Office (ICO) DPIA template. Points marked
**[ASI]** need an answer or a decision from ASI (and, where shown, FCDO or local legal advice).
This is not legal advice.

---

## 1. Why a DPIA

The dashboard processes personal data of programme staff and of officials of the Democratic
Republic of the Congo (DRC), sends some of it to processors outside the United Kingdom, and holds
records that may be politically sensitive (reform risks, decisions, escalations). It is also a new
system that will be handed over to institutional counterparts. A DPIA is good practice for all of
these, and likely expected under the data protection clause of the FCDO contract.

## 2. The processing

**What the dashboard is.** A web application at ggpdashboard.org that tracks the policy reforms of
Component 1 of the Green Growth Programme (FCDO-funded, ASI-led, delivered by the Tony Blair
Institute for Global Change): reforms, workstreams, instruments, activities, milestones, the
seven-stage pathway, risks, decisions, actions, evidence, indicators and reviews. Every change goes
through a data quality check and someone else's approval, and is kept in an audit trail.

**Whose data.** Programme staff (ASI, TBI and partners), government counterparts in the DRC, and
people named as responsible for items who may never sign in.

**What data.**

| Category | Fields | Where in the system |
|---|---|---|
| Identity and contact | Name, email (personal addresses allowed by design), phone, job title, institution, preferred language | `people`, `app_users` |
| Account and access | Role, reforms in scope, approval rights, invited and last sign-in dates, whether two-step sign-in is set up | `app_users`, scope tables, Supabase Auth |
| Activity | Updates sent, approved and returned; notes; data quality results; every change with its author (before and after values) | `submissions`, `dq_runs`, `dq_findings`, `audit_log` |
| Communications | Notices and emails sent, with subject and a short preview | `notification_log` |
| Evidence | Uploaded documents and photos, which may name or show people | Supabase Storage (London) |
| Technical | Session cookies; error records with the user's account (no request bodies, cookies or query strings, emails and tokens removed); rate-limit counters keyed by a one-way hash of the email or IP address | `error_log`, `rate_limit_counters` |
| Provider logs | Request logs with IP addresses at Vercel and Supabase | The providers' own systems |

No special category data is sought. Free-text fields and evidence files could contain some
(for example health information in a delay explanation): users are not told to avoid this today.
**[ASI: add a short "do not include" line to the update form and the evidence upload?]**

**Purposes.** Running the dashboard: sign-in, role-based views, recording and approving updates,
reminders and summaries, an audit trail of who changed what, and security.

**Lawful basis.** **[ASI: legitimate interests (with a legitimate interests assessment), or
performance of the contract with FCDO; and the condition relied on under the DRC Code du
numérique.]**

**Roles.** Controller: **[ASI / FCDO, to confirm under the contract]**. Processors: Supabase,
Vercel, Resend, GitHub; Google only for people who choose Google sign-in. TBI's role (processor or
joint controller) **[ASI]**.

## 3. Where the data is, and who handles it

| Processor | Purpose | Location | Transfer safeguard |
|---|---|---|---|
| Supabase | Database, sign-in, files | London (AWS eu-west-2) | Within the UK; **[ASI: DPA signed?]** |
| Vercel Inc. | Runs the app | Functions in London (`lhr1`); US company; global network and logs | **[ASI: DPA; UK Extension to the EU-US Data Privacy Framework (DPF) listing or IDTA]** |
| Resend | Email | United States | **[ASI: DPA; DPF listing or IDTA]** |
| GitHub (Microsoft) | Code, scheduled jobs, encrypted daily backups (kept 30 days) | United States | **[ASI: DPA; DPF listing or IDTA]**. Backups are encrypted (AES-256) before upload; the passphrase is held as a repository secret |
| Google | Sign-in, when chosen | United States and elsewhere | **[ASI]** |

**Accounts.** The GitHub repository, the Vercel team, the Supabase project and the domain are held
under the dashboard specialist's personal accounts. **[ASI: move to organisation-owned accounts
with two or more administrators, before handover.]**

**Hosting plan.** The Supabase project is on the free plan: Supabase itself keeps no backups and
offers no point-in-time recovery. The dashboard's own daily encrypted export (04:00 Kinshasa,
`.github/workflows/backup.yml`, kept 30 days on GitHub) is the only backup, so up to a day of
changes could be lost, and the export depends on GitHub. **[ASI: move to a paid plan with
Supabase's own daily backups (and point-in-time recovery if wanted) as a second copy.]**

## 4. Necessity and proportionality

- **Minimal data.** Only what the work needs: no ID numbers, no dates of birth, no location
  tracking, no analytics or advertising trackers. Counterparts' views name institutions, not
  people. Rate-limit counters store hashes, not emails or IP addresses.
- **Access by role, enforced by the database.** Row-level security on every table; the interface
  only hides buttons. Every internal role (programme staff of ASI, TBI and partners) can read every
  reform, including the people named in its records; reform scope limits only who may propose and
  approve changes. Counterparts see their own reforms only. A person's data quality results are
  visible to them and to administrators only. Restricted evidence is served only through links that
  expire after a short time.
- **Accuracy.** Every change passes a published set of data quality rules and someone else's
  approval; people are reminded to confirm their items.
- **Retention.** Sessions end after 14 days unused (24 hours for administrators); backups are kept
  30 days; rate-limit counters are cleared as they go. Append-only security access events
  (`access_events`: sign-ins, MFA checks, sign-outs, file opens, previews, exports and refused
  attempts, added 10 December 2026 under decisions 215 to 223) default to 24 months online
  retention, purged automatically nightly thereafter (adjustable between 1 and 120 months by a super
  administrator on `/admin/activity`). Sensitive file reads and CSV exports fail closed (`503`) if
  the access log write fails (decision 221). The `audit_log` of approved changes, evidence files
  and bulk upload originals stay for the life of the programme and are scheduled for a 7-year
  post-programme FCDO archive. **[ASI: confirm retention for deactivated user accounts, notices
  and emails, and error records, and sign off the 24-month online / 7-year archive schedule.]**
- **Rights.** People can inspect their own last 10 sign-ins and security checks on `/account` and
  read "What we record and why" on `/help`. People can be deactivated by an administrator. There is
  no self-service export or deletion; requests would be handled by an administrator. **[ASI:
  confirm the process, and how a deletion is reconciled with the audit trail.]**
- **Transparency.** A plain-language recording notice is live on `/help` (English and French). The
  full privacy notice is not published yet: a draft is in `docs/compliance/privacy-notice.en.md`
  and `.fr.md`. Optional `SUPPORT_EMAIL` surfaces a clickable support contact on sign-in, `/help`
  and `/account` once configured.

## 5. Risks

Likelihood and severity are this draft's assessment before the extra measures in section 6.

| # | Risk to people | Likelihood | Severity | Overall |
|---|---|---|---|---|
| R1 | Someone gains access to an account and reads or changes records (personal Gmail accounts, phishing of sign-in links) | Possible | Significant | Medium |
| R2 | Politically sensitive content (risks, decisions, escalations naming officials) is disclosed, harming the people named or the reforms | Remote | Severe | Medium |
| R3 | Data sent to US processors is accessed under foreign law, without a valid transfer safeguard in place | Possible | Significant | Medium |
| R4 | Data is lost or unavailable (free hosting plan: no Supabase backups, only the dashboard's daily export to GitHub, so up to a day's changes could be lost; the project pausing after a week without use) | Possible | Significant | Medium |
| R5 | Loss of control at handover or if one person leaves (accounts held personally) | Probable | Significant | High |
| R6 | Data is kept longer than needed (no retention schedule for accounts, logs and records) | Probable | Minimal | Low |
| R7 | DRC law requirements (declaration to the data protection authority, transfers abroad) are not met | Possible | Significant | Medium |
| R8 | Programme data was processed with AI tools during development (code assistant, and AI narration for the videos), outside an agreed policy | Possible | Minimal | Low |
| R9 | People do not know what is held about them or how to exercise their rights (no privacy notice yet) | Probable | Minimal | Medium |

## 6. Measures

**In place:**

- Row-level security on every table; every change through the quality check, someone else's
  approval and the audit trail (CLAUDE.md rules 1 and 2).
- Two-step sign-in required for administrators; sign-in only for listed email addresses; sessions
  expire; sign-in attempts and codes are rate-limited per account and per address.
- Penetration test (8 November 2026) and full security review (9 November 2026): no critical
  findings, one high (fixed), 47 of 55 findings fixed (docs/09_SECURITY_REVIEW_2026-11-09.md).
- Strict Content Security Policy; restricted evidence through short-lived links only; uploads
  checked for type and size.
- Hosting in London for the database, files and app functions.
- Encrypted backups; a documented restore.
- Errors logged without request bodies, cookies, query strings, emails or tokens.
- Append-only access logging (`access_events`, fail-closed on sensitive reads and exports) with
  configurable 24-month online retention, self-service sign-in history on `/account`, and
  automated 30-day review alerts on `/admin/activity` (decisions 215 to 223).
- Confirmation guards before Approve and Withdraw apply live changes, and real scheduled-job
  cadence health with missed-slot alerts (decisions 224 and 225).

**Proposed (for ASI to decide):**

| Risk | Measure | Owner | Status |
|---|---|---|---|
| R1 | Consider two-step sign-in for reform leads and approvers too, not only administrators; brief users on sign-in link phishing | **[ASI]** | Open |
| R2 | Agree the classification of the data (OFFICIAL, or OFFICIAL-SENSITIVE for parts); review whether every internal role should read every reform's risk and escalation text | **[ASI / FCDO]** | Open |
| R3 | Sign the providers' DPAs; check each US provider's DPF listing, else put an IDTA in place; record a transfer risk assessment | **[ASI]** | Open |
| R4 | Move Supabase to a paid plan with its own daily backups as a second copy; test a restore each quarter | **[ASI]** | Open |
| R5 | Move GitHub, Vercel, Supabase and the domain to organisation-owned accounts with at least two administrators | **[ASI]** | Open |
| R6 | Adopt a retention schedule and a yearly clean-up | **[ASI]** | Open |
| R7 | Take local advice on the Code du numérique: declaration or authorisation, and transfers outside the DRC, before handover | **[ASI]** | Open |
| R8 | Confirm the use of AI tools against ASI's and FCDO's policies; keep source data out of AI tools from now on unless allowed | **[ASI]** | Open |
| R9 | Publish the privacy notice (English and French) once confirmed, linked from the sign-in page and the footer | Dashboard team, after ASI | Draft ready |

## 7. Related compliance points (not data protection, for the same review)

- **Open-source copy.** From 5 November 2026 a public copy of the code (fictional demo data only;
  an automatic check refuses it if any wording from the source data appears) was at
  github.com/appiahobeng-akwasi/policy-reform-dashboard under the MIT licence, and the dashboard's
  footer and About page said the software was open source. Decision 95 made publishing it
  conditional on written confirmation from the owner of the code under the contract (FCDO / ASI).
  Decision 96 records the Project Lead's confirmation; no written confirmation from FCDO or ASI is
  on file. On 2 December 2026 the copy was made private, and the dashboard no longer says it is
  open source unless a setting is turned on (decision 199). Copies anyone made while it was public
  cannot be recalled. **[ASI: confirm in writing whether the code may be published, and under which
  licence and copyright holder; or confirm it stays private.]**
- **Branding.** FCDO's guidance for ODA-funded programmes makes the UK International Development
  logo the primary brand; the dashboard shows only the Croissance Verte logo, at the client's
  request. **[ASI / FCDO senior responsible owner: agree an exception or add the logo.]**
- **Cyber Essentials.** **[ASI: whether the contract requires Cyber Essentials (or Plus) of the
  delivery chain, and whether TBI holds it.]**
- **Digital spend controls.** **[ASI: confirm the dashboard is below FCDO's thresholds (£100,000
  for public-facing services, £1,000,000 otherwise) or has been assured.]**
- **Accessibility.** A draft accessibility statement is in
  `docs/compliance/accessibility-statement.en.md` and `.fr.md`.

## 8. Sign-off

| Item | Name and date | Notes |
|---|---|---|
| Measures approved by | **[ASI]** | |
| Residual risks approved by | **[ASI]** | |
| Data protection advice given by | **[ASI DPO or adviser]** | |
| Review date | **[ASI]** | At least yearly, and before handover to counterparts |
