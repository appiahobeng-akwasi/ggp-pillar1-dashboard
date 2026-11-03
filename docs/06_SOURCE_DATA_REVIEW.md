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
