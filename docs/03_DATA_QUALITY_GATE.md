# Data quality gate

Akwasi's design: every upload is checked against the master template; a quality score of 80 or more passes, below 80 rejects and shows where the gaps are so the user can fix and retry; the whole process is logged so the admin can track data quality and rejects per user and give targeted training. This document turns that into a buildable specification. The machine-readable rule set is `rules/dq_rules.v1.json`; the full rule table is at the end of this file.

## 1. Pass rule

A submission passes only if all three hold:

1. **File rules** (bulk upload only): all pass. A file failure stops the run before rows are read.
2. **Blocking rules: zero failures.** A single blocking failure rejects the submission, whatever the score.
3. **Quality score ≥ 80.** Configurable by super_admin per rule set version; the threshold used is stored on each run.

Why two tiers: an average alone can pass a file with one row that breaks the dashboard (39 good rows and one unknown Reform ID scores about 97), and can reject a file over trivial gaps.

## 2. Score formula

For every (row, scored rule) pair where the rule applies:

```
quality_score = 100 × Σ(weight × passed) / Σ(weight × applicable)
```

- Rounded to one decimal place. 79.95 rounds to 80.0 and passes.
- A submission with no applicable scored checks scores 100.
- Weights: 3 = matters for management decisions (next action, blocker, risk mitigation, decision follow-up, indicator evidence, overdue-but-on-track); 2 = matters for trust (forecast date, progress/status agreement, override reason, placeholders, residual risk, confidence, staleness); 1 = nice to have (evidence confidence, dependency hygiene, proxy comment, units).
- Auto-fixes (X rules: trimming spaces, normalising case) are applied, logged as severity `fixed`, and never cost score.

Worked example: 10 milestone rows, all active. Q01 (w3) passes 8 of 10, Q04 (w3) passes 10, Q05 (w2) passes 9, Q08 (w2) passes 10, Q23 (w2) passes 4.
Applicable = 10×3 + 10×3 + 10×2 + 10×2 + 10×2 = 120. Passed = 8×3 + 10×3 + 9×2 + 10×2 + 4×2 = 100. Score = 83.3. Passes if there are no blocking failures.

## 3. Same gate on all three routes

| Route | When the gate runs | What the user sees |
|---|---|---|
| Web form | Field-level as they type (instant), full run on submit | Red field messages for blocking rules; amber hints and a live score for scored rules |
| Bulk upload | On upload, again on every resubmit from the preview | Preview grid: red cells (blocking), amber cells (scored), score, list of gaps with row and column, download of the gap list |
| On behalf | Same as web form | Same, plus the on-behalf person is recorded on the run |

Because every route is scored the same way, nobody avoids the gate by switching route.

## 4. Fix and retry

- Rejected submissions are kept in staging (`submissions.status = rejected_by_gate`, payload intact). Nothing touches live tables.
- Bulk upload: the user can edit flagged cells in the preview and resubmit without re-uploading. Re-upload is also allowed.
- Each retry creates a new `dq_runs` row with `attempt_no + 1` and `previous_run_id`, so the chain is visible.
- A passing submission becomes `proposed` and goes to the approver.

## 5. Logging (what is stored per attempt)

`dq_runs`: submission, attempt number, previous run, rule set version, route, run by, on-behalf person, start time, duration, rows total, rows with blocking errors, file failures, blocking failures, weighted applicable and passed, score, threshold, outcome, reject reason.

`dq_findings`: one row per failed or fixed check: rule ID, tier, severity, entity, sheet, row, field, cell, value seen, message in English and French, weight.

`upload_batches`: original file (stored), name, SHA-256, size, template version, sheets found, uploader, on-behalf person.

## 6. Approval after the gate

Approval is a separate human step. On approve, the server re-runs B03 (references exist), B11 (scope) and B12 (period lock) against live data, because things can change between gate and approval. Then it applies the rows in one transaction with the audit context set (actor, on-behalf, submission). Four-eyes: approver ≠ submitter.

## 7. Admin data quality page

| Metric | Definition | Source |
|---|---|---|
| First-time pass rate | Passes on attempt 1 ÷ all attempt-1 runs | v_dq_user_metrics |
| Average score | Mean quality_score of runs | v_dq_user_metrics |
| Rejects | Runs with outcome reject | v_dq_user_metrics |
| Top failing rules | Error findings by rule per month, with users affected and % of active users | v_dq_rule_failures |
| Time to fix | Hours from first attempt to pass in a chain; attempts per chain | v_dq_time_to_fix |
| Trend | Monthly average score and first-time pass rate, all users and per reform | dq_runs |
| Stale items | Active items not confirmed in 30 days, by owner | v_delivery_flags |

Filters: month, route, reform, user (admin only).

## 8. Training loop

1. **Fix the system before the people.** If a rule fails for more than 30% of active users in a month, review the rule wording, the template or the form first. Log the decision.
2. **Targeted training.** If a user's first-time pass rate is under 60% over their last 5 submissions, the admin page suggests training on that user's top three failing rules, and can send a `training_suggested` notice with a short how-to (one per rule, in FR and EN, written as part of D6 and D7).
3. **Privacy.** Per-user figures are visible to the user (their own) and admins only. No league tables, no public rankings. A visible ranking pushes people to stop uploading and route everything through the Secretariat.
4. **Use in ToT (D7, D8).** The most common failing rules over the first two months become the core exercises in the Training of Trainers package.

## 9. Versioning

- Rules, weights and the threshold live in `dq_rulesets` with a version, effective date, checksum and approver. Exactly one is current.
- Every run stores the version it used, so scores from different months can be compared fairly.
- Template and rule set versions move together (template 1.0.0 ↔ rules 1.0.0, template 1.1.0 ↔ rules 1.3.0, template 1.2.0 ↔ rules 1.4.0 to 1.6.1). The current and previous template versions are accepted (F03): today 1.2.0 and 1.1.0. A workbook must have the headings of the version its README states (F05); a CSV has no README and may have the headings of either. Which version the dashboard offers for download is a separate setting, `offered_version` in `templates/template_manifest.v1.json` (decision 148): 1.1.0 until the Project Lead agrees to the new columns.
- Changing a rule: draft new version → test against the last month of submissions (how many would have passed?) → Project Lead approves → set current. Record the change in docs/07.
- A rule set may give a rule settings (`params` in the rules file, from 1.4.0): who counts as an owner for B08, a shorter text limit for B14. The engine reads them and refuses a setting it does not know. A rule with no setting behaves as it did before, so the rule set a run names is the rule set it was checked under, and an earlier run is never re-read under later rules. `dq_rulesets` keeps every version.
- A new field that the existing rules already cover does not change the rule set. The institutional owner (`owner_institution`, on workstreams, deliverables, activities and milestones) is free text, so B14 checks it; the kind of instrument (`instrument_type`, on deliverables) is a choice from a list, so B04 checks it and X02 reads it whatever its capitals. Both were added on 18 Nov 2026 (decision 143) with the rule set still at 1.3.0. Both are optional fields: the kind of instrument may always be empty, and the institution may be empty where the item has a named person or takes an institution from above (B08, rule set 1.4.0). `tests/dq/instrument-fields.test.ts` holds a passing and a failing case for each. Upload template 1.2.0 has a column for each (decision 148); 1.1.0 has none.
- A list is not part of the rule set. B04 checks a controlled value against the active values of `lookup_values`, so adding a value (the six newer workstream types, migration 0034) changes what the gate accepts without a new rule set version. The template's Lists sheet and the manifest must be brought into line by hand; template 1.2.0 did that for `workstream_type` and `instrument_type`.

### Rule set 1.4.0 (18 Nov 2026, draft for Project Lead approval; decision 147)

Effective 18 Nov 2026. The pass rule, the score formula, the threshold (80), the weights and the list of rules are those of 1.3.0. The check of exactly two rules changes (below), and eleven rules, themselves unchanged, apply to one more record: a reform's own details (the next part).

| Rule | Rule set 1.3.0 | Rule set 1.4.0 | Why |
|---|---|---|---|
| B08 (blocking), check | An owner is set on every active item. Owner must be a registered person, not free text | An owner is set on every active item: an institutional owner or a named person. For a workstream, deliverable, activity or milestone the institution may be its own, or the one it takes from its deliverable, then from its workstream, in the same submission or already stored. A risk or an action carries no institution in a submission, so it needs a named person. A named person is a registered person, not free text | The Revised Scope of Work makes the institution the owner a reader sees; the revised workbook names no person |
| B08, setting | none | `owner: institution_or_person` | |
| B08, message (EN) | Row {row}: no owner. Every open item needs a named person responsible. | Row {row}: no owner. Give the institution that owns this item, or a named person. A risk or an action needs a named person. | |
| B08, message (FR) | Ligne {row} : aucun responsable. Chaque élément en cours doit avoir une personne nommée. | Ligne {row} : aucun responsable. Indiquez l'institution responsable de cet élément, ou une personne nommée. Un risque ou une action doit avoir une personne nommée. | |
| B08, where the problem is shown | The owner (owner_person_id; in an upload, owner_email) | The institutional owner (owner_institution) for a workstream, deliverable, activity or milestone; in a 1.1.0 upload, which has no such column, owner_email. The owner, as before, for a risk or an action | The cell that can put it right |
| B14 (blocking), check | Text cells contain no line of HTML or script and are 2,000 characters or fewer | The same, and the institutional owner (owner_institution) is 200 characters or fewer | A name, not a paragraph; the update card already stopped at 200 (open question 58) |
| B14, setting | none | `max_length: { owner_institution: 200 }` | |
| B14, messages | unchanged | unchanged | |

What B08 counts as the institution, in order: the item's own `owner_institution`; if it is empty, its deliverable's; if that is empty, its workstream's. A milestone under no deliverable has only its own. A parent that is a row of the same submission counts as it will be after the change; otherwise the stored record is read. Spaces alone name nobody. This is the rule the pages use to show an owner (decision 143).

What does not change: nobody is asked for less than before. A row that passed 1.3.0 passes 1.4.0, except an institution name over 200 characters. (A reform's details could not be sent at all under 1.3.0.) Scored rules are untouched; Q13 still asks an open decision for a follow-up owner who is a person. The exceptions list on My items ("No named owner") is not a gate rule: it still lists open items with no named person, because someone has to be able to send the update.

Tests: one passing and one failing fixture for each change, in `tests/dq/fixtures/B08.json` (an institution of the item's own) and `tests/dq/fixtures/1.4.0/` (an institution from the same upload, one from a stored parent, and the 200-character limit); `tests/dq/ruleset-1-4-0.test.ts` (every case above, and the same rows under 1.3.0), `tests/db/revised-upload.test.ts` (on the database, with approval) and `tests/e2e/bulk-upload.spec.ts` (in the browser). Still to do before approval: the check against last month's submissions, which needs the live database (open question 67).

### Rule set 1.4.0 also covers a reform's own details (18 Nov 2026; decision 152)

A reform's names, lead institutions and scope note became something a submission may change in migration 0039. The engine checks a row only with the rules whose `applies_to` names its record, and until now the only rule naming `reform` was Q06 (on stored records), so a reform's details would have passed the gate unchecked. Draft rule set 1.4.0 was therefore changed in one more way before anyone was given it: eleven rules apply to a reform as well.

| Rule | Rule set 1.3.0, and 1.4.0 as first drafted | Rule set 1.4.0 | What it checks on a reform |
|---|---|---|---|
| B01 (blocking) | every record a submission can carry, bar a reform | the same, and `reform` | The code is a reform code (RA1). A new reform with no code is refused: the system never gives one |
| B02 (blocking) | as above | and `reform` | One change to a reform in one submission |
| B03 (blocking) | as above | and `reform` | The reform exists |
| B04 (blocking) | as above | and `reform` | Nothing today: a reform has no choice from a list that a submission may change |
| B05 (blocking) | as above | and `reform` | Nothing today: no date |
| B10 (blocking) | as above | and `reform` | Nothing today: no number |
| B11 (blocking) | as above | and `reform` | The sender, and the person entered for, may change that reform |
| B14 (blocking) | as above | and `reform` | The two names, the lead institutions and the scope note hold no markup and are 2,000 characters or fewer |
| X01 (auto-fix) | as above | and `reform` | Spaces around the code are removed |
| X02 (auto-fix) | as above | and `reform` | Nothing today: no choice from a list |
| Q08 (scored, weight 2) | as above | and `reform` | The English name says what the reform is; the French name is checked only when filled in |

Nothing else about these rules changes: not the check, the messages, the weight, the routes or a setting, and no other record is checked differently. The threshold and the pass rule are untouched. B04, B05, B10 and X02 are listed with the others so that a choice, a date or a number added to a reform later is checked from the first day. Because a reform change is usually one row, Q08 is its only scored rule: a name that says nothing ("TBC") scores 0 and is sent back.

The checksum of the rules is now `75c02f7382e87172b0afde91952788aba6fd7bbdaac33a332ebedbf7997e79c8` (it was `75b337c1…2ab0` as first drafted), and `db/seed/0110_rule_set_1_4_0.sql` was regenerated with `npm run build:ruleset-seed`. Rule set 1.4.0 had not been published to any hosted database, so this is the same draft, not a new version; a local database that already holds the first draft must be rebuilt with `npm run db:reset`, because the runner refuses a seed file that changed after it was applied.

What does not change for anyone else: an upload has no sheet for reforms, so no upload row is checked differently, and the figures for the revised workbook in docs/06 are as they were (`tests/db/revised-upload.test.ts`). Rule sets 1.0.0 to 1.3.0, all still stored, name no reform in a blocking rule and are read as they always were.

**The safeguard.** A record the code knows but no blocking rule names would pass unchecked, so the engine refuses such a row outright (an error, not a pass and not a score), and `ruleSetCovers()` in `src/lib/gate/engine.ts` answers the question for pages: is there a blocking rule for this record on this route? The form for a reform's details, and the link to it, appear only while the database's current rule set covers a reform. If an earlier rule set is ever made current again, the route closes by itself and says why.

Tests: one passing and one failing fixture for each of the seven rules that have something of a reform's to check, in `tests/dq/fixtures/reform/` (the four with nothing to check are shown to run and find nothing); `tests/dq/reform-details.test.ts` (each field, each rule, the comparison showing only the lists changed, and the safeguard); `tests/db/single-record.test.ts` (on the database with approval, and with rule set 1.3.0 as stored made current); `tests/e2e/single-record.spec.ts` (in the browser, both states).

Adding a workstream, instrument, activity or milestone on screen, and the fields the update card gained (decisions 153 and 154), needed no rule change: they send the same rows a workbook does, checked by the same rules (`tests/dq/single-record-fields.test.ts`).

### Rule set 1.5.0 (2 Dec 2026, approved by the Project Lead with 1.6.0 on 4 Dec 2026; decision 191)

The stages of a reform are taken in order. Rule set 1.5.0 is 1.4.0 with two blocking rules added, both on stage records (`reform_stage`) and on every route. No other rule, weight, threshold or setting changes.

| Rule | What it refuses | Message (English) |
|---|---|---|
| B18 (blocking) | A stage that starts (in progress) or finishes (complete) while a stage before it in the same reform is not complete. A row earlier in the same update that completes a stage counts, because rows are applied in order. | Row {row}: stage {stage} cannot start until the stages before it are complete. Still open: stage {stages}. Complete them first. |
| B19 (blocking) | A stage marked complete while its gate checklist (decision 109) is open: evidence linked and validated, the reform's open risks reviewed on time, every open item owned, the next stage's lead named (or named by a row of the same update), and a go decision recorded for the stage. | Row {row}: stage {stage} cannot be marked complete until its gate checklist is met: validated evidence, risks reviewed, owners named, the next stage's lead named and a go decision. Open the stage to see what is missing. |

Both apply only when a row moves a stage's status; a row that changes a stage's lead, dates or notes is not checked by them, and neither runs on stored records. The gate reads the stage records from `stage_order_state()` (migration 0052); while an approved update is applied, the trigger `reform_stages_in_order` checks the same through the same function, so a stage that was ready when the update was sent but is not by approval goes back to the sender (decision 190). The messages give stage numbers, which read the same in English and French; the Pathway panel lists what is missing in words.

An earlier rule set is run without the rules it does not name: a run under 1.4.0 is checked as 1.4.0 meant. Tests: `tests/dq/fixtures/B18.json` and `B19.json`, `tests/dq/ruleset-1-5-0.test.ts`, `tests/db/stages-in-order.test.ts` (at approval) and `tests/e2e/stages-in-order.spec.ts` (the snag on Pathway).

### Rule set 1.6.0 (4 Dec 2026, approved by the Project Lead on 4 Dec 2026; decision 205)

The pre-filled template locks the cells that say which item a row is (decision 203), but the lock is Excel's, and some other spreadsheet apps ignore it. Rule set 1.6.0 is 1.5.0 with one blocking rule added, on bulk uploads only. No other rule, weight, threshold or setting changes.

| Rule | What it refuses | Message (English) |
|---|---|---|
| B20 (blocking) | In a pre-filled template, a row of an item listed in the file whose locked cells differ from the file's hidden copy of the row (its Baseline sheet): the reform (workstreams and milestones), the parent (workstream_id on deliverables, deliverable_id on activities and milestones) or the name. Spaces around a value do not count. | Row {row}: {field} is locked (grey) in your template and cannot be changed. Put back what the file had when you downloaded it. To rename the item, use its update card. To move it, use the blank template. |

What is locked is the rule's `locked_columns` setting, by kind of item. It matches the columns the template locks, bar the ID: the ID is how a row finds its copy as downloaded, so a changed ID makes the row another listed item's (checked against that item's copy) or a new item. B20 checks only rows that have a copy as downloaded. New rows, the blank template, CSV files, the web form and the update card are not checked, so every change the lock stops can still be made the intended way: rename an item on its update card (decision 154) and move it to another parent with the blank template. A fix made in the upload's preview is checked the same way, against the same copy. B20 does not run again at approval: the file cannot change after the gate.

An earlier rule set is run without the rules it does not name: a run under 1.5.0 is checked as 1.5.0 meant, so the code can go live before the database publishes 1.6.0. Seed `0110_rule_set_1_6_0.sql` makes 1.6.0 current; updates already waiting for approval then go back to their senders to be sent again (W03). Tests: `tests/dq/fixtures/B20.json` and `tests/dq/ruleset-1-6-0.test.ts` (each locked column, what B20 leaves alone, the settings matching the template, and a real pre-filled workbook edited outside Excel's lock).

### Rule set 1.6.1 (4 Dec 2026, approved by the Project Lead on 4 Dec 2026; decision 211)

Rule set 1.6.0 gave B09 one message for an item marked complete without its evidence, without its completion date, or without both, so a person who had attached the evidence was told "no evidence or completion date". Rule set 1.6.1 is 1.6.0 with B09's messages changed and nothing else: the same rows pass and fail, on the same field, with the same weights, threshold and settings.

| B09 finds | Field | Message (English) |
|---|---|---|
| No evidence, and the date is there | evidence | Row {row}: marked complete with no evidence. Attach the evidence (minute, letter, report). |
| Evidence, and no date | the completion date (`actual_date`, or `exit_date` for a stage) | Row {row}: marked complete with no completion date. Give the date it was completed. |
| Neither | evidence | Row {row}: marked complete with no evidence and no completion date. Attach the evidence (minute, letter, report) and give the date it was completed. |

A rule may now carry messages for particular failures (`message_variants` in the rules file, by name, each in English and French). The check names the one that says what is wrong; a failure that names none, or a run under a rule set without it, gets the rule's own message, so a run under 1.6.0 says what 1.6.0 said. B09 is still one failure per row, so the counts of blocking failures do not change. Testing against the last month: by construction nothing passes or fails differently. In the 30 days to 4 Dec 2026 the live site logged five B09 findings, all with no evidence; the case with the evidence attached and no date came from the update card's own check, which is not logged.

The code can go live before the database publishes 1.6.1: the update card's check uses the file's rule set, so it says what is missing at once, while the gate, on the database's current rule set, keeps 1.6.0's message until 1.6.1 is current. Seed `0110_rule_set_1_6_1.sql` makes 1.6.1 current; updates already waiting for approval then go back to their senders to be sent again (W03), as for every new rule set. Tests: `tests/dq/fixtures/B09.json` and `tests/dq/ruleset-1-6-1.test.ts` (each message in both languages, the same results as 1.6.0, and the checks on the new messages).

## 10. What the gate cannot do

A file can score 100 and still be wrong: "on track" on a milestone that slipped. The gate checks format, completeness and internal consistency. Truth depends on the approval step, evidence validation, the staleness rule (Q23) and the overdue-but-on-track rule (Q04).

## 11. Testing requirements

For each rule: one fixture that passes and one that fails, in `tests/dq/fixtures`, with the expected finding. Plus: score formula (including the worked example above and the 79.95 rounding case), file rules on real Excel files (macro file, renamed header, formula cell, 2,001 rows), and the full chain (reject → fix → pass → approve → applied → audit row).

## 12. Full rule table (v1.0.0, draft for approval)

This table is rule set 1.0.0. Later versions are listed in docs/07 (decisions 107, 110, 114 and 147) and, for 1.4.0, in section 9 above; `rules/dq_rules.v1.json` always holds the current rules in full.

| ID | Tier | Weight | Applies to | Field | Check | Message (EN) |
|---|---|---|---|---|---|---|
| F01 | file |  | file |  | Extension is .xlsx or .csv. Reject .xlsm, .xls and anything with macros. | This file type is not accepted. Save it as .xlsx from the official template and upload again. |
| F02 | file |  | file |  | File size is 5 MB or less. | The file is larger than 5 MB. Split it into smaller files or remove unused sheets. |
| F03 | file |  | file | README!B2 | Template version cell equals a supported version (current and the one before). | This template version is out of date. Download the current template and copy your rows into it. |
| F04 | file |  | file |  | At least one data sheet with a known name is present (Workstreams, Deliverables, Activities, Milestones, Stage_Updates, Risks, Decisions, Actions, Indicator_Values, Evidence_Register). | No recognised data sheet was found. Do not rename the template sheets. |
| F05 | file |  | file |  | Header row of every data sheet matches the template exactly (names and order). | The column headings on sheet {sheet} were changed. Restore them from the template. |
| F06 | file |  | file |  | No formulas in data cells. Values only. | Sheet {sheet} contains formulas (for example cell {cell}). Paste values only. |
| F07 | file |  | file |  | At least one data row in total; no more than 2,000 rows per sheet. | The file has no data rows, or a sheet has more than 2,000 rows. |
| F08 | file |  | file |  | SHA-256 of the file does not match an upload already accepted in the last 90 days. | This exact file was already accepted on {date}. Nothing new to load. |
| B01 | blocking |  | workstream, deliverable, activity, milestone, reform_stage, risk, decision, action, indicator_value, evidence_item, adaptation, readiness_assessment | <id> | ID present and matches the pattern for the entity (see id_patterns). Blank ID is allowed only on a new row in the web form, where the system assigns it. | Row {row}: the ID "{value}" is missing or in the wrong format. Expected something like {example}. |
| B02 | blocking |  | workstream, deliverable, activity, milestone, reform_stage, risk, decision, action, indicator_value, evidence_item, adaptation, readiness_assessment | <id> | ID is unique within the submission. | Row {row}: ID {value} appears more than once in this file. |
| B03 | blocking |  | workstream, deliverable, activity, milestone, reform_stage, risk, decision, action, indicator_value, evidence_item, adaptation, readiness_assessment | <parent_id> | Every parent or reference ID exists (reform_id, workstream_id, deliverable_id, milestone_id, indicator_code, linked object IDs). | Row {row}: {field} "{value}" does not exist. Check the spelling or create it first. |
| B04 | blocking |  | workstream, deliverable, activity, milestone, reform_stage, risk, decision, action, indicator_value, evidence_item, adaptation, readiness_assessment | <controlled> | Every controlled field holds a value from its active list (status, RAG, stage, type, category, confidence, priority, treatment, decision type, trigger type, frequency, unit). | Row {row}: "{value}" is not an accepted value for {field}. Choose one of: {allowed}. |
| B05 | blocking |  | workstream, deliverable, activity, milestone, reform_stage, risk, decision, action, indicator_value, evidence_item, adaptation, readiness_assessment | <date> | Date fields are real dates (ISO or Excel date cells, not text and not bare numbers) between 2026-01-01 and 2031-12-31. | Row {row}: {field} "{value}" is not a valid date between 2026 and 2031. |
| B06 | blocking |  | workstream, deliverable, activity, milestone, reform_stage, action | start_date,due_date,entry_date,exit_date | Start or entry date is on or before due or exit date. | Row {row}: the start date is after the due date. |
| B07 | blocking |  | workstream, deliverable, activity, milestone, reform_stage | actual_date | Actual or exit date is not in the future. | Row {row}: the actual date {value} is in the future. |
| B08 | blocking |  | workstream, deliverable, activity, milestone, risk, action | owner | An owner is set on every active item (status not in (complete, cancelled)). Owner must be a registered person, not free text. | Row {row}: no owner. Every open item needs a named person responsible. |
| B09 | blocking |  | workstream, deliverable, activity, milestone, reform_stage | evidence | Status complete requires at least one linked evidence item (existing EV- ID or an uploaded file) and an actual or exit date. | Row {row}: marked complete with no evidence or completion date. Attach the evidence (minute, letter, report) and the date. |
| B10 | blocking |  | workstream, deliverable, activity, milestone, reform_stage, risk, decision, action, indicator_value, evidence_item, adaptation, readiness_assessment | <number> | Numeric fields are numbers in range: progress_pct 0 to 100; likelihood and impact 1 to 5; readiness score 0 to 100; indicator value not negative unless the indicator allows it. | Row {row}: {field} "{value}" must be a number between {min} and {max}. |
| B11 | blocking |  | workstream, deliverable, activity, milestone, reform_stage, risk, decision, action, indicator_value, evidence_item, adaptation, readiness_assessment | <reform_id> | Uploader may write to the row's reform (user_reform_scope). For on-behalf entry, the subject person must also be in scope. | Row {row}: you do not have permission to update {value}. Ask the administrator. |
| B12 | blocking |  | indicator_value | period_end | The reporting period is open. Values for a closed (locked) period cannot be changed by upload or form; use a change request. | Row {row}: the period ending {value} is closed. Submit a change request instead. |
| B13 | blocking |  | workstream, deliverable, activity, milestone | actual_date | Actual date is empty when status is not_started. | Row {row}: an item that has not started cannot have an actual completion date. |
| B14 | blocking |  | workstream, deliverable, activity, milestone, reform_stage, risk, decision, action, indicator_value, evidence_item, adaptation, readiness_assessment | <text> | Text cells contain no line of HTML or script and are 2,000 characters or fewer. | Row {row}: {field} is too long or contains code. |
| B15 | blocking |  | evidence_item | file | Evidence file: type is pdf, jpg, jpeg, png, docx or xlsx; size 10 MB or less after compression; not a duplicate (SHA-256) of an existing file. | The evidence file is the wrong type, too large, or already uploaded as {existing}. |
| B16 | blocking |  | evidence_item | links | Evidence is linked to at least one object (reform, workstream, deliverable, activity, milestone, stage, decision, risk or indicator value). | This evidence is not linked to anything. Say which milestone, decision or indicator it supports. |
| X01 | autofix |  | workstream, deliverable, activity, milestone, reform_stage, risk, decision, action, indicator_value, evidence_item, adaptation, readiness_assessment | <id>,<code> | Trim leading and trailing spaces in IDs and codes. | Row {row}: removed extra spaces in {field}. |
| X02 | autofix |  | workstream, deliverable, activity, milestone, reform_stage, risk, decision, action, indicator_value, evidence_item, adaptation, readiness_assessment | <controlled> | Case-insensitive match to a list value is normalised to the canonical value (for example "In Progress" to in_progress). | Row {row}: "{value}" read as "{canonical}". |
| Q01 | scored | 3 | workstream, deliverable, activity, milestone | next_action | Next action filled on active items. | Row {row}: add the next action so the team knows what happens next. |
| Q02 | scored | 3 | workstream, deliverable, activity, milestone, reform_stage | blocker | Blocker or comment filled when status is at_risk, delayed or blocked. | Row {row}: explain what is blocking or delaying this item. |
| Q03 | scored | 2 | workstream, deliverable, activity, milestone | forecast_date | Forecast date given when status is delayed, or when due date has passed and status is not complete. | Row {row}: give a new expected date. |
| Q04 | scored | 3 | workstream, deliverable, activity, milestone | status,due_date | Status is not on_track when due date has passed and item is not complete. | Row {row}: the due date has passed but the status says on track. Update the status. |
| Q05 | scored | 2 | workstream, deliverable, activity, milestone | progress_pct | Progress agrees with status: complete is 100, not_started is 0, otherwise 1 to 99. | Row {row}: progress {value}% does not match status {status}. |
| Q06 | scored | 2 | workstream, deliverable, reform | rag_override_reason | If a manual RAG differs from the computed RAG, a reason is given. | Row {row}: you set RAG to {value}. Add the reason for overriding the calculated rating. |
| Q07 | scored | 1 | milestone, deliverable, indicator_value | evidence_confidence | Evidence confidence (high, medium, low) given. | Row {row}: rate how confident you are in the evidence. |
| Q08 | scored | 2 | workstream, deliverable, activity, milestone, reform_stage, risk, decision, action, indicator_value, evidence_item, adaptation, readiness_assessment | name,description | Names and descriptions are at least 10 characters and are not placeholders (TBC, TBD, N/A, x, test, "POC placeholder", copied header names). | Row {row}: {field} looks like a placeholder. Write what it actually is. |
| Q09 | scored | 1 | workstream, deliverable, activity, milestone | depends_on | Dependencies, when given, point to existing items and do not create a loop. | Row {row}: dependency {value} not found or creates a loop. |
| Q10 | scored | 3 | risk | mitigation,trigger,review_date | Open risks have mitigation, trigger and review date. | Row {row}: an open risk needs a mitigation, a trigger and a review date. |
| Q11 | scored | 2 | risk | residual_likelihood,residual_impact | Residual score is not higher than inherent score. | Row {row}: residual risk is higher than inherent risk. Check the scores. |
| Q12 | scored | 2 | risk | review_date | Review date for an open risk is not in the past. | Row {row}: this risk was due for review on {value}. Review it and set the next date. |
| Q13 | scored | 3 | decision | follow_up_action,follow_up_owner,follow_up_due | Open decisions have a follow-up action, owner and due date. | Row {row}: a decision needs a follow-up action, an owner and a due date. |
| Q14 | scored | 3 | indicator_value | evidence_basis | Evidence basis given for every value. | Row {row}: say where this number comes from. |
| Q15 | scored | 2 | indicator_value | confidence | Confidence level given. | Row {row}: rate your confidence in this value. |
| Q16 | scored | 1 | indicator_value | comment | Proxy values carry a comment explaining the proxy. | Row {row}: explain what the proxy measures. |
| Q17 | scored | 2 | indicator_value | comment | A change of more than 50% from the previous approved value carries a comment. | Row {row}: the value moved from {prev} to {value}. Explain the change. |
| Q18 | scored | 2 | indicator | target_type | Each target states whether it is Year 1 or life of programme. | Indicator {value}: say whether the target is Year 1 or life of programme. |
| Q19 | scored | 2 | evidence_item | source_institution,evidence_date,evidence_type | Evidence has source institution, date and type. | Add the source institution, date and type of this evidence. |
| Q20 | scored | 2 | reform_stage | escalation_to | Escalation target given when escalation_needed is true. | Row {row}: escalation is needed. Say to whom. |
| Q21 | scored | 2 | readiness_assessment | <dimensions>,assessor | All six readiness dimensions rated and assessor named. | Rate all six readiness dimensions and name the assessor. |
| Q22 | scored | 2 | adaptation | rationale,approved_by,approval_date | Approved adaptations carry rationale, approver and date. | Row {row}: an approved change needs the reason, who approved it and when. |
| Q23 | scored | 2 | workstream, deliverable, activity, milestone | last_update | Item updated within the last 30 days (staleness). Checked on the stored record at each submission and nightly. | Row {row}: not updated since {value}. Confirm it is still accurate. |
| Q24 | scored | 1 | indicator | unit | Indicators whose name starts with "Percentage" use unit %. | Indicator {value}: a percentage indicator must use the unit %. |
