# Source data review

Sources (in `source/`): `Policy_Reform_Dashboard_Master_Data_populated.xlsx` (18 sheets), `Policy_Reform_Dashboard_MERL_Data.xlsx` (4 sheets), `Policy_Reform_Dashboard_PoC_Source_Feed.xlsx` (15 sheets), `Policy_Reform_Dashboard_Consultant_Kickoff_Deck.pptx`, the TOR and the secondment JD. Received from Mike Nkongolo on 2 Nov 2026.

Decision: the **Master Data** workbook is the source of record. Where the PoC feed has records the master lacks (operational milestones, some risks), they are imported with a `source` tag and must be verified with the reform lead. Every change made while building the seed is listed, row by row, in `seed/_transformation_log.csv` (138 entries).

## 1. Issues found

| # | Severity | Where | Issue | Handling in seed | Still to do |
|---|---|---|---|---|---|
| 1 | Breaks | PoC: Milestone_Feed, Risk_Feed, MERL_Feed | Formulas point three rows too high (row 5 calculates from row 2, e.g. `J5 =IF(F2="Completed",0,E2-TODAY())`, `G5 =E2*F2`). Never calculated. | Formulas dropped; values computed in the database (v_delivery_flags, generated risk scores) | None |
| 2 | Breaks | All | No Workstream, Deliverable or Activity tables. The five-level chain exists only on paper. | Empty CSVs with headers | Collect from reform leads, RA1 first |
| 3 | Breaks | Decision_Log, Evidence_Index, Risks | Reform_ID with stray spaces ("RA1 ", " RA2 ") | Trimmed (logged) | Gate rule X01 trims in future |
| 4 | Breaks | Decision_Log, Adaptive_Management_Log | Same ID repeated per reform (DC-001, DC-006, AD-003, AD-004 ×3) | One record + link rows | None |
| 5 | Breaks | Master: Disaggregation_Fact | Copy of MERL_Snapshots, not disaggregated data | Real 37 rows loaded from MERL Data workbook | None |
| 6 | Misleads | Milestones, Reform_Register, Risks | Stale since 29 Jul. Milestones due Jul to Sep still "On track" with no actual date; all risk reviews (30 Sep) overdue | Loaded as-is with needs_refresh = true and last_confirmed_at = 2026-07-29, so the app shows them red and stale | Refresh with each owner |
| 7 | Misleads | Reform_Status_Snapshot | August rows: all reforms at Validation, Green, 80%, contradicting Pathway_Tracker. July progress % equals readiness score | Kept as history with trust_note; not displayed as fact | Agree a progress method or drop % |
| 8 | Misleads | MERL_Indicators vs Logframe | Targets differ (O1.1 3 vs 2; O2.1 90 vs 8; P1.1 85 vs 10; P1.3 40 vs 16; P2.1 100 vs 10 ...). Likely life-of-programme vs Year 1 | target_y1 from logframe; larger figure as target_lop, unconfirmed | MERL lead to confirm |
| 9 | Misleads | Master vs PoC | Two versions of the truth: RA2 stage "Technical design" vs "Reform agreed"; RA3 Amber vs Green; pathway dates differ by months | Master used; PoC pathway not loaded | None |
| 10 | Misleads | Names | RA2 has three names; RA3 differs from the TOR | Register name in name_en; TOR name in name_tor | Pillar 1 to agree one name (and the French name) |
| 11 | Misleads | Readiness_Assessment | RA1 and RA2 have identical ratings but scores 72 vs 68; no method | Stored as overall_score_source; method v1 proposed in 02 | Mike to approve method |
| 12 | Tidy | Lists vs data | Values outside the lists: "Completed/In Progress", "Verified", risk categories "Political economy", "Delivery capacity", "Regulatory", "Stakeholder alignment", "Data quality", evidence types "Matrix", "Tool", "Tracker", "Strategy", "Policy" | Mapped; originals kept (source_type); PoC risk categories mapped or added | Confirm final lists |
| 13 | Tidy | Evidence_Index, Milestones | Same document entered up to three times; RA3 milestones MS-013 to MS-020 copy programme-wide milestones; RA2 has no copies | Evidence merged (17 → 10 records, 17 links); programme milestones rescoped (scope = programme), copies dropped | None |
| 14 | Tidy | Several | Stray header text in data cells ("Indicator_Code" as RA1 next milestone; "Metric", "Learning_Date", "Snapshot_Date", "Stage_name" in spare columns) | RA1 next milestone replaced from snapshot; stray cells ignored | None |
| 15 | Tidy | Dates | Evidence dates stored as Excel serial numbers (46203); Learning_Log next action dates as text | Converted | None |
| 16 | Tidy | MERL_Indicators | Five indicators with no Reform_ID; P5.x with no target or unit; percentage indicators with unit "count" | Units corrected to %; flagged | MERL lead |

Additional points found while building the seed:
- Evidence "File_Link" holds document titles, not files or URLs. All evidence loaded as **pending** until the file is uploaded, even where the source said "Verified".
- EV-008 (PECA report) lists TBI as source in one copy and ASI in another.
- Snapshot value vs MERL_Indicators "current" disagree for O1.2 (4 vs 0), P1.3 (6 vs 10), P2.1 (0 vs 4), P4.2 (0 vs 1). Snapshot (30 Jun, approved) loaded.
- The PoC MERL_Feed has six reform-level indicators without logframe codes (its own check DQ08 would fail). Held in `seed/_review_unmapped_poc_indicators.csv` for the MERL lead.
- RK-001 says "across RA1 to RA3" but was tagged RA1 only; linked to all three.
- Decision_Body is blank for all three reforms.
- Owners are institutions or roles in free text ("ANAT / MINAGRI", "RA1 lead", "TBI / Christina"). Kept in owner_text; the app needs named people.

## 2. What the PoC already does well (keep)

- Clear reform register with constraint, hypothesis, champion, bottleneck.
- An 8-stage pathway with evidence required per stage and an escalation field.
- Risk register with inherent and residual scoring and treatment.
- Decision log with follow-up owner and date; adaptive management log; RACI with approval gates and forums.
- A data quality checks sheet (DQ01 to DQ08). All eight are covered by the gate rules: DQ01/02 → B02; DQ03 → B04; DQ04 → B05; DQ05 → B08; DQ06 → B09; DQ07 → Q10; DQ08 → B03 on indicator_code.

## 3. Seed load result (tested on PostgreSQL 16)

3 reforms, 24 pathway stage records, 24 milestones (12 master after de-duplication, 12 PoC), 14 risks with 16 links, 6 decisions with 10 links, 4 adaptations with 8 links, 10 evidence items with 17 links, 21 indicators, 13 indicator values, 37 disaggregation facts, 3 readiness assessments, 18 RACI rows, 19 institutions, 7 learning entries, 6 historical snapshots, 1 publication, 1 rule set, 1 locked period. All three reforms show red on load because their milestones are overdue and stale. That is correct and is the first thing to fix with the data refresh.

## 4. The revised seed workbook through the upload gate (18 Nov 2026)

The programme issued `GGP_Policy_Reform_Dashboard_Revised_Seed_Data_v1.xlsx` in the format of upload template 1.1.0. Step 1 of the reset loaded it through `npm run seed:revised` (decision 138), not through the upload page. This section records what the upload gate says about it, so the Project Lead can see what is missing before anyone uploads data in this shape. Nothing was changed in the data and no rule was bent to pass it.

How it was measured: `tests/db/revised-upload.test.ts` reads each workbook with the real upload reader, maps the rows and runs the gate on the database, as a first upload into an empty programme (the programme's records are taken away inside a transaction that is rolled back). "Cleaned records" are `seed/revised_2026_11/*.csv` put back into a workbook by `tests/support/revised-workbook.ts`. The test fails if any figure below changes. The workbook as issued is Restricted and not in git, so its test runs only where the file is present.

### Result

| Workbook | Template | Rule set | Rows | Blocking failures | Rows blocked | Score | Outcome |
|---|---|---|---|---|---|---|---|
| As issued | 1.1.0 | 1.3.0 | 75 | 116 | 67 | 81.2 | Refused |
| As issued | 1.1.0 | 1.4.0 | 75 | 116 | 67 | 81.2 | Refused |
| Cleaned records | 1.1.0 | 1.3.0 | 93 | 54 | 54 | 81.2 | Refused |
| Cleaned records | 1.1.0 | 1.4.0 | 93 | 54 | 54 | 81.2 | Refused |
| Cleaned records | 1.2.0 | 1.3.0 | 93 | 54 | 54 | 81.2 | Refused |
| Cleaned records | 1.2.0 | 1.4.0 | 93 | 27 | 27 | 81.2 | Refused |

The cleaned records have 18 more rows than the workbook: the stage records step 1 added so each reform has all eight stages. No file rule fails in any run. The score is the same in every run (349 of 430 weighted points) and is above the pass mark of 80, so every refusal is for blocking failures alone.

**Since 30 Nov 2026 (decision 184).** The pathway has seven stages, so the cleaned records' three stage records for the eighth stage, Institutionalised (PT-008, PT-016, PT-024), now fail B04 (a value from its list). Each cleaned-records run above has three more blocking failures on three more rows: 57 instead of 54, and 30 instead of 27. The workbook as issued is unchanged: its stage rows do not name the eighth stage. The tables in this section record the run of 18 Nov 2026; the test holds the current figures.

### Blocking failures, by rule

| Rule | As issued | Cleaned, 1.1.0 file or rule set 1.3.0 | Cleaned, 1.2.0 file and rule set 1.4.0 | Why |
|---|---|---|---|---|
| B01 ID format | 44 | 0 | 0 | Data. The IDs are provisional (WS-001, DL-001, AC-001, ST-001, AT-001): 6 workstreams, 11 deliverables, 14 activities, 6 stage records, 7 actions. Step 1 renumbered them |
| B03 reference exists | 18 | 0 | 0 | Data. The evidence register links to those provisional IDs (DL-001 to DL-011, ST-002, ST-005), which name no kind of record |
| B08 owner | 51 | 51 | 24 | Rule and data. See below |
| B09 complete needs evidence | 3 | 3 | 3 | Data. AC-RA1-0001, AC-RA2-0001 and AC-RA3-0001 are complete with no evidence linked; AC-RA2-0001 also has no completion date |

**B08, the owner rule.** Under rule set 1.3.0 every open item needs a named person, and the workbook names nobody: 6 workstreams, 11 deliverables, 11 activities, 11 milestones, 5 risks and 7 actions. That is the rule predating the revised scope, which makes the institution the owner. The workbook writes "Institutional owner: BCC." in the comments column, because template 1.1.0 has no column for it; a comment is not read as an owner under any rule set.

Rule set 1.4.0 accepts an institution, and template 1.2.0 has a column for it. With both, 27 of the 51 pass. The 24 that remain are data:

- **12 rows under three workstreams with no institution.** The source says "Institutional owner to confirm with MINAGRI" for Cassava, Rice and Coffee (open question 50), so nothing under them has an institution either: WS-RA3-02, WS-RA3-03, WS-RA3-04; DL-RA3-003, DL-RA3-004, DL-RA3-005; AC-RA3-0004, AC-RA3-0005, AC-RA3-0006; MS-012, MS-013, MS-014. Naming one institution on each of the three workstreams clears all twelve.
- **5 risks with no named person:** RK-001 to RK-005. A risk has no institution field.
- **7 actions with no named person:** AN-0001 to AN-0007. The source names an institution for three of them (AN-0001 BCC, AN-0002 ARCA, AN-0003 MINAGRI / relevant fisheries services) and the database keeps it, but an upload cannot carry an action's institution and the rule does not count it (open question 66). AN-0004 to AN-0007 name no institution either.

### Amber findings (they lower the score, they do not block)

The same in every run:

- **Q01, no next action: 13.** AC-RA3-0003 to AC-RA3-0006; MS-004, MS-006, MS-007, MS-008, MS-010 to MS-014.
- **Q05, progress does not match status: 12.** Not started but with progress above zero: WS-RA3-02 to WS-RA3-04; DL-RA1-002, DL-RA1-003, DL-RA3-002 to DL-RA3-005; AC-RA1-0003, AC-RA1-0004, AC-RA3-0003.
- **Q25, no acceptance criteria: 9.** Decision-gate milestones MS-003, MS-004, MS-007, MS-008, MS-009, MS-011 to MS-014.

The score has little room: 81.2 against a pass mark of 80. A few more gaps would refuse the file on score as well.

### What does not fail

- **Workstream types.** The workbook's six newer types (regulatory_reform, policy_framework, standards_and_norms, institutional_reform, financing_instrument, implementation_support) pass rule B04 under both rule sets: the gate reads the list from the database, which has held them since migration 0034. Only the template's own Lists sheet and its drop-down lacked them, and template 1.2.0 adds them.
- **Evidence without a file or link.** No rule asks an evidence row in an upload for a link. The nine evidence items load as pending.
- **Dates and controlled values.** All valid.

### For the Project Lead

To get these records through the upload gate as they stand, the programme needs to supply: an institution (or a person) for Cassava, Rice and Coffee; a named person for each of the 5 risks and 7 actions, or a decision that risks and actions may answer to an institution too; and evidence for the three completed activities, with a completion date for AC-RA2-0001. The next actions, progress figures and acceptance criteria listed above would lift the score away from the pass mark.
