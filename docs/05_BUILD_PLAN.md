# Build plan

## 1. Days

Contract: up to 40 working days, 2 Nov 2026 to 31 Mar 2027, paid against monthly timesheets for actual days worked. The kickoff deck assumed an October start (Oct 8, Nov 13, Dec 7, Jan 5, Feb 5, Mar 2). October did not happen. Proposed re-baseline, to agree with Mike at the first weekly review and with Mariama (so the days come out of the MoCTI workload):

| Month | Deck | Proposed | Focus |
|---|---|---|---|
| Oct | 8 | 0 | Did not happen |
| Nov | 13 | 13 | Requirements, data refresh, schema, prototype; start hosting conversation |
| Dec | 7 | 10 | Production build, security, first training |
| Jan | 5 | 7 | UAT, deployment, refinement, refresher training |
| Feb | 5 | 6 | Adoption, administrator and ToT training, documentation |
| Mar | 2 | 4 | Handover, sustainability, Phase 2 roadmap |
| Total | 40 | 40 | |

Claude Code does most of the typing; Akwasi's days go to decisions, data refresh with reform leads, review of code and copy, testing, training and documentation.

## 2. Prototype sprint (to 13 Nov)

| Date | Work | Output |
|---|---|---|
| Mon 3 Nov | Review of Mike's files (done) | PoC data review page, issue log |
| Tue 4 Nov | Repo set up from this kit; migrations and seed run in a Supabase project; CI | Running database with seed |
| Wed 5 Nov | Ask RA1 lead for workstreams, deliverables, activities, owners; refresh RA1 milestones; ask Mike who will update data | RA1 structure (or a date for it) |
| Thu 6 Nov | First hosting conversation with Mike (questions in 04). The build does not wait for a decision | Shared list of hosting questions and owners; written confirmation that Power BI is not required |
| Fri 7 Nov | Auth (Google + magic link, allowlist), roles, layout shell, i18n | Sign-in works |
| Mon 10 Nov | Rule engine + web form + My items inbox | Owner can submit, gate scores |
| Tue 11 Nov | Bulk upload + preview + approvals queue + apply + audit | Upload fail → fix → pass → approve |
| Wed 12 Nov | Executive and Pathway views; data quality admin page; throttled test; one-page note | Demo-ready |
| Thu 13 Nov | Demo to Mike | Feedback, backlog for Phase 1 |

If the RA1 structure does not arrive by 7 Nov, build with clearly labelled sample workstreams and say so in the demo. Do not invent real-looking data.

## 3. Build order for Claude Code (each step ends with tests passing)

1. Repo scaffold, CI, environment config (.env.example), migrations 0001 to 0003, seed 0100, `npm run db:reset` script.
2. 0004 migration: `apply_submission()`, `approve_submission()`, `return_submission()` as specified in 0003 comments and 03 section 6; RLS tests per role.
3. Auth: Google and magic link, PKCE, allowlist check, MFA for admins, language preference.
4. i18n layer with the EN | FR switch (saved per user); design tokens; layout shell.
5. Rule engine (TypeScript) reading `rules/dq_rules.v1.json`; unit tests per rule (pass and fail fixture).
6. Web form + My items inbox + evidence upload (browser compression, resumable) + "nothing changed" confirm.
7. Bulk upload: file rules, parsing with SheetJS, row rules, preview grid with inline fix, resubmit chain.
8. On-behalf entry.
9. Approvals queue with side-by-side diff; apply; notifications to submitter.
10. Views: Executive, Pathway (prototype); then Portfolio, Risk and bottleneck, MERL, Governance and adaptation.
11. Data quality admin page (metrics in 03 section 7); users and access admin.
12. Scheduled jobs: daily reminders and escalations, Monday digest, month-end snapshot, nightly staleness.
13. Review pack generator (monthly review, QSR).
14. Hardening: CSP, rate limits, error logging, backup and restore script, load test on throttled network.

## 4. TOR deliverables and where they come from

| Deliverable | Content | Built from |
|---|---|---|
| D1 User needs and system requirements | Stakeholder map, personas, reporting, governance, data and functional requirements | 01_SPEC sections 3 to 11; interviews with Mike, reform leads, MERL, Secretariat |
| D2 Final technical architecture and hosting strategy | Stack, hosting, components, data architecture, security, backup, admin, scalability | 02, 04; hosting finalised with the team before go-live (target: December) |
| D3 Operational dashboard | Hosted, configured, core functionality | The app |
| D4 Data governance and management framework | Data ownership matrix, quality procedures, validation protocols, metadata, reporting standards | 03 (gate), 02 (metadata and vocabularies), RACI, ownership matrix per table |
| D5 UAT report | Process, users, issues, actions, recommendations | UAT in January; issue log from the app |
| D6 User and administrator manuals | Guides, admin guidance, SOPs | Written alongside each feature; SOPs for monthly cycle, user onboarding, rule changes, backup and restore |
| D7 ToT package | Admin, user and access management, data maintenance, indicator updates, reporting, troubleshooting | Built from top failing rules and real tasks |
| D8 ToT sessions | Delivery, participation, feedback | February |
| D9 Handover package | Documentation, admin procedures, knowledge transfer | Repo, runbooks, credentials handover plan |
| D10 Phase 2 roadmap | Functionality, sequencing, technical requirements, dependencies, resources | Backlog of out-of-scope items (01 section 12) and UAT findings |

Documentation starts now (Mike's point 5): every merged feature updates the user guide and admin guide in `docs/manuals/`.

## 5. Weekly review with Mike (agenda template)

1. What changed in the product this week (demo, 10 minutes).
2. Data: freshness, quality score trend, open data issues.
3. Decisions needed (from 07).
4. Days used this month vs plan.
5. Next week.
