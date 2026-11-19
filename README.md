# GGP Pillar 1 Policy Reform Dashboard: build kit

Starting point for building the dashboard in Claude Code. Prepared 3 November 2026 from Mike Nkongolo's files (Master Data, MERL Data, PoC Source Feed, kickoff deck), the TOR, the call on 2 November, and the decisions taken since.

## What is in the kit

| Path | What it is |
|---|---|
| `CLAUDE.md` | Instructions Claude Code reads first: rules, stack, layout, pitfalls |
| `docs/01_SPEC.md` | Product spec: context, roles, three input routes, gate, approval, six views, escalation ladder, non-functional requirements, 13 Nov acceptance criteria |
| `docs/02_DATA_MODEL.md` | Entities, IDs, vocabularies, calculated values (RAG, readiness, risk) |
| `docs/03_DATA_QUALITY_GATE.md` | Gate design, score formula with worked example, logging, admin metrics, training loop, versioning, full rule table |
| `docs/04_ARCHITECTURE_AND_HOSTING.md` | Stack, production routes, hosting questions to settle with the team over time, security checklist, low-bandwidth rules |
| `docs/05_BUILD_PLAN.md` | Re-baselined 40 days, prototype sprint to 13 Nov, build order, TOR deliverables D1 to D10 mapping, weekly review agenda |
| `docs/06_SOURCE_DATA_REVIEW.md` | Every issue found in the source data and how the seed handled it |
| `docs/07_DECISIONS_AND_OPEN_QUESTIONS.md` | Decisions so far, 20 open questions with owners and dates, assignment risks |
| `db/migrations/0001-0003` | PostgreSQL schema, workflow, gate tables, audit, views, row-level security. Tested on PostgreSQL 16 |
| `db/seed/0100_seed_from_source_workbooks.sql` | Seed generated from the cleaned CSVs. Tested |
| `seed/*.csv` | Cleaned data, one file per table, plus `_transformation_log.csv` (138 logged changes) and files held for review |
| `db/seed/0120_revised_scope_2026_11.sql` | The revised seed of 18 Nov 2026 (decision 138): removes the earlier reform records and loads RA1 Agricultural Finance, RA2 Agricultural Insurance and RA3 Agricultural Value Chain Professionalisation. Generated; do not edit |
| `seed/revised_2026_11/*.csv` | The revised workbook's records, cleaned, with `_transformation_log.csv`. Rebuild with `npm run seed:revised` |
| `rules/dq_rules.v1.json` | Rule set 1.4.0. 53 rules: 8 file, 17 blocking, 2 auto-fix, 26 scored, with weights and messages in English and French |
| `templates/Bulk_Upload_Template_v1.2.0.xlsx`, `v1.1.0.xlsx` | Upload template: 10 data sheets, drop-downs, date checks, bilingual instructions. Uploads accept both versions; the dashboard offers 1.1.0 until 1.2.0 is agreed (decision 148). `v1.0.0.xlsx` is kept only as the file 1.1.0 was built from |
| `templates/template_manifest.v1.json` | The one description of the template's sheets, columns and lists, for both versions, and which version is offered |
| `source/` | Original files from Mike, unchanged |

## How to start in Claude Code

1. Create a new repo and copy the whole kit into it.
2. Open it in Claude Code and say: "Read CLAUDE.md and the docs, then start step 1 of the build order in docs/05_BUILD_PLAN.md."
3. Create a Supabase project (or a local one with `supabase start`), run the migrations then the seed.
4. Work through the build order. Each step ends with tests passing.

## Local database after a restart

Local development runs Docker containers through Colima (not Docker Desktop, which needs a paid licence for an organisation of TBI's size). Colima does not start by itself after the Mac restarts. Start it, then the local Supabase stack:

```bash
colima start
supabase start
```

`colima start` reuses the settings from the first start (2 CPUs, 4 GB memory). Check it works with `docker ps`.

## Hosting

Build now; hosting is finalised with the team over time. Start the conversation on 6 Nov with the questions in `docs/04` section 4, and ask open questions 1, 5, 6 and 17 in `docs/07` early because they shape the build.

## Before 13 Nov

Get RA1's workstreams, deliverables, activities and named owners from the RA1 lead, and refresh RA1's milestones. Without them the prototype uses labelled sample data.

Users switch the interface between EN and FR themselves. The French wording in the rules and template is a first draft.
