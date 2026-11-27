# Fills a copy of Mike's Quality Gate Tracker with the results of 6 Nov 2026.
# Mike's original is not changed. Run with the scratchpad venv (openpyxl):
#   python -I deliverables/quality-gate/fill_tracker.py <original.xlsx> <output.xlsx>
import json
import sys
from datetime import date
from pathlib import Path

import openpyxl

src, out = sys.argv[1], sys.argv[2]
here = Path(__file__).resolve().parent
recon = {c["id"]: c for c in json.loads((here / "reconciliation.json").read_text())["checks"]}
wb = openpyxl.load_workbook(src)
TODAY = date(2026, 11, 6)
ME = "Akwasi Appiah Obeng"
SHOTS = "deliverables/quality-gate/screenshots/"
REPLICA = "Run on an exact local copy of the live database (backup 2026-11-06 12:08 UTC) and the live code (c5c249d)."

# --- Gate Summary ---------------------------------------------------------------
gs = wb["Gate Summary"]
gs["B3"] = "Build c5c249d (live since 5 Nov 2026), labelled RA1 sample loaded 6 Nov"
gs["E3"] = TODAY
gs["B4"] = "Mike Nkongolo"
gs["E4"] = ME
# The original formula counted every empty row in column D (result 1,048,575). Count rows 2 to 13 only.
gs["B12"] = "=COUNTIF('Demo Readiness'!$D$2:$D$13,\"<>Complete\")-COUNTIF('Demo Readiness'!$D$2:$D$13,\"Not Applicable\")"
gs["E12"] = "Formula corrected: it counted every empty row in the column (showed 1,048,575)."
gs["E15"] = ("Recommendation from the Specialist: CONDITIONAL GO now, GO once the live refresh test (QG-ISS-03) "
             "and the evidence link (QG-ISS-02) pass in the joint session. Decision is for the Project Lead and Pillar 1 Lead.")

# --- Checklist --------------------------------------------------------------------
checklist = {
    # id: (owner, status, evidence, issue, comments)
    "QG-01": (ME, "Pass", "About page and footer show the build; /healthz ok", "", "Live build c5c249d. Every page footer links to About, which names the build and date."),
    "QG-02": (ME, "Pass", "Demo pack section 4; docs/prototype-note.md", "QG-ISS-12", "Prototype note updated 6 Nov: hosted trial, real email, what is sample, what is not built."),
    "QG-03": (ME, "Pass", "DR-01; " + SHOTS + "ST-01-executive.png", "", "Titles match the pack exactly: Land Governance and Territorial Planning; Agricultural Finance and Risk-Sharing; Professionalisation of Value Chains."),
    "QG-04": ("Reform leads", "Pass with Observation", "DR-02 to DR-04", "QG-ISS-11", "Stages trace exactly to the stage records. But all three reforms have identical stage records and dates, and the reform sheet's own stage column differs for RA1 and RA2. Reform leads to confirm."),
    "QG-05": ("Reform leads", "Pass with Observation", SHOTS + "ST-04-pathway-RA1.png", "QG-ISS-01; QG-ISS-09", "Milestones, dates and statuses populated. Owners are recorded as organisations (e.g. ANAT / MINAGRI), not named people, so each shows 'Assign owner'. RA1 structure below milestones is a labelled sample."),
    "QG-06": (ME, "Pass", "DR-01", "", "3 = 3."),
    "QG-07": (ME, "Pass", "DR-06, DR-07; " + SHOTS + "ST-05-risks.png", "", "Active 14 = 14; high (inherent score 15+) 3 = 3."),
    "QG-08": (ME, "Pass", "DR-08", "", "4 = 4, counted by decision, not by reform link."),
    "QG-09": (ME, "Pass with Observation", "DR-05", "QG-ISS-05", "Overdue logic reconciles (14 = 14). The Executive tile 'Due in 30 days' also counts overdue items, so it reads the same as overdue."),
    "QG-10": (ME, "Pass", "User guide; legend on Pathway; docs/01_SPEC.md", "", "RAG is computed, never typed; a manual override needs a reason. Same rule on every view."),
    "QG-11": (ME, "Pass with Observation", SHOTS, "QG-ISS-04; QG-ISS-08", "All pages open with no errors in the browser console. Two display defects: MERL header message, RA3 title clipped on Executive."),
    "QG-12": (ME, "Pass", "ST-10", "", "Every main navigation link and the Executive to Pathway to item route."),
    "QG-13": (ME, "Pass", "ST-02, ST-03; " + SHOTS, "", "Reform filter on Portfolio, Pathway, Risks, MERL and Governance for RA1, RA2, RA3."),
    "QG-14": (ME, "Pass", SHOTS + "ST-10-item-MS-901.png", "", "Executive card > See the pathway > item detail; risk and indicator side panels."),
    "QG-15": (ME, "Pass with Observation", "ST-08; " + SHOTS + "ST-08-applied.png", "QG-ISS-03", "'Refresh' here means: update sent, checked by the quality gate, approved by a second person, shown on the dashboard. Passed on the live copy; repeat live in the joint session."),
    "QG-16": (ME, "Pass", "ST-09; automated role tests (tests/db/rls-roles.test.ts)", "", "Read-only user sees data, no update form, no admin data. Live read-only test account created for the session."),
    "QG-17": (ME, "Pass", "Automated security and role tests; security review", "", "Database row-level security decides access; counterparts see only their reform; evidence served by short-lived links only."),
    "QG-18": (ME, "Pass with Observation", "Demo pack section 7", "", "Uses reform, milestone, evidence, review. French text still needs a check by a French speaker. RA2/RA3 names to be confirmed by the Pillar 1 Lead."),
    "QG-19": (ME, "Pass with Observation", SHOTS, "QG-ISS-04; QG-ISS-05", "Plain labels throughout; two labels mislead (MERL header, 'Due in 30 days')."),
    "QG-20": (ME, "Pass", "Demo pack section 4", "", ""),
    "QG-21": (ME, "Pass with Observation", "Backup 2026-11-06T12-08-04Z (49 tables)", "", "Frozen copy taken. Live data must not be edited before the demo except the planned refresh test."),
    "QG-22": (ME, "Not Tested", "Demo pack section 5", "", "Script drafted; rehearse in the joint session."),
    "QG-23": ("Mike Nkongolo", "Pass", "Internal Feedback Log sheet; demo pack section 6", "", "Questions from the pack; capture in this tracker's feedback log."),
    "QG-24": (ME, "Pass with Observation", "Issue Log", "", "No open Critical defect. Two defects found today were fixed (QG-ISS-06, QG-ISS-07). Open High items have workarounds and owners."),
}
ws = wb["Quality Gate Checklist"]
for row in ws.iter_rows(min_row=2, max_row=25):
    cid = row[0].value
    if cid in checklist:
        owner, status, evidence, issue, comments = checklist[cid]
        row[4].value, row[5].value, row[6].value, row[7].value, row[8].value = owner, status, evidence, issue, comments

# --- Smoke tests ------------------------------------------------------------------
smoke = {
    "ST-01": ("Pass", SHOTS + "ST-01-executive.png", "", "All KPIs load for RA1 to RA3 and programme-wide milestones. " + REPLICA),
    "ST-02": ("Pass", SHOTS + "ST-02-*-RA1.png", "", "Portfolio, Pathway, Risks, MERL, Governance show RA1 only."),
    "ST-03": ("Pass", SHOTS + "ST-03-*-RA3.png", "", "Same for RA2 and RA3."),
    "ST-04": ("Pass with Observation", SHOTS + "ST-04-pathway-RA1.png", "QG-ISS-09", "Stages 3 and 4 of 8 in progress; milestones and owners shown. Real owners are organisations."),
    "ST-05": ("Pass", SHOTS + "ST-05-risks.png", "", "High 3; RA1 filter shows RK-001, 002, 006, 101, 102."),
    "ST-06": ("Pass with Observation", SHOTS + "ST-06-merl.png", "QG-ISS-04", "Codes and values match (DR-09, DR-10). Header wrongly says no value has been approved."),
    "ST-07": ("Fail", "DR-11", "QG-ISS-02", "No evidence item has a file yet. One sample file to be attached in the joint session."),
    "ST-08": ("Pass with Observation", SHOTS + "ST-08-sent.png; ST-08-applied.png", "QG-ISS-03", "On the live copy: MS-902 next action sent, gate passed, approved by a second admin, shown on the item. Repeat live with Mike approving."),
    "ST-09": ("Pass", SHOTS + "ST-09-viewer-item.png; ST-09-viewer-admin.png", "", "Viewer: no update form; admin page shows 'not allowed' and no data. Live viewer account: appiahk4+viewer@gmail.com."),
    "ST-10": ("Pass", SHOTS + "ST-10-about.png", "", "All main navigation links, Executive > Pathway > item, Reviews, About. No console errors."),
}
ws = wb["Smoke Tests"]
for row in ws.iter_rows(min_row=2, max_row=11):
    sid = row[0].value
    if sid in smoke:
        result, evidence, issue, comments = smoke[sid]
        row[4].value, row[5].value, row[6].value, row[7].value, row[8].value = ME, result, evidence, issue, comments

# --- Reconciliation ----------------------------------------------------------------
labels = {"DR-09": "MERL O1.1 (latest approved value)", "DR-10": "MERL O1.2 (latest approved value)", "DR-11": "Evidence link sample (EV-001)"}
notes = {
    "DR-02": "Both in-progress stage records shown on Pathway. Reform sheet column says technical design: reform lead to confirm.",
    "DR-03": "As RA1. Reform sheet column says technical design: reform lead to confirm.",
    "DR-04": "As RA1. Reform sheet column says consultation, which matches the Executive headline.",
}
ws = wb["Data Reconciliation"]
for row in ws.iter_rows(min_row=2, max_row=12):
    cid = row[0].value
    c = recon.get(cid)
    if not c:
        continue
    if cid in labels:
        row[1].value = labels[cid]
    row[2].value, row[3].value = c["source"], c["dashboard"]
    row[4].value = 0 if c["result"] == "Pass" else "File missing"
    row[6].value = c["result"]
    row[7].value = notes.get(cid, c["notes"]) + " Source: seed/*.csv (cleaned from the Master Data workbook, changes in seed/_transformation_log.csv). Script: deliverables/quality-gate/reconcile.mts."

# --- Issue log -----------------------------------------------------------------------
issues = [
    ("QG-ISS-01", "QG-05", "No workstreams, deliverables or activities in the live data: the RA1 structure has not been provided.", "High", "The Reform > Workstream > Deliverable > Activity > Milestone chain cannot be shown with real data.", "Labelled sample RA1 structure loaded 6 Nov ('Sample' on every screen); removable in one command.", "RA1 lead", date(2026, 11, 12), "In Progress", None, "Not Retested", ""),
    ("QG-ISS-02", "ST-07; DR-11", "No evidence item has a file or link, so no evidence can be opened.", "High", "Evidence traceability cannot be shown.", "Attach one sample PDF (marked SAMPLE) through the normal update and approval in the joint session.", ME, date(2026, 11, 13), "Open", None, "Not Retested", ""),
    ("QG-ISS-03", "QG-15; ST-08", "The update > quality gate > approval path has not yet been run on the live site (0 submissions).", "High", "Refresh proven only on the live copy.", "Run live in the joint session: Akwasi submits, Mike approves (approver must not be submitter).", ME, date(2026, 11, 13), "Open", None, "Not Retested", ""),
    ("QG-ISS-04", "ST-06; QG-11", "MERL page header says 'No indicator value has been approved yet' while 12 indicators show approved values.", "High", "Contradicts the table; undermines trust in the MERL view.", "Seeded values are approved but have no approval date. Fix: base the message on approval status. Say so if asked in the demo.", ME, date(2026, 11, 10), "Open", None, "Not Retested", ""),
    ("QG-ISS-05", "QG-09; QG-19", "Executive tile 'Due in 30 days' also counts overdue items, so it shows the same number as overdue.", "High", "Users may read overdue items as upcoming.", "Rename to 'Due in 30 days or overdue', or count only items not yet due. Decision for the Project Lead.", ME, date(2026, 11, 10), "Open", None, "Not Retested", ""),
    ("QG-ISS-06", "Ops", "Database backups of the hosted site always failed: the tool read the server version wrongly.", "Critical", "No backup could be taken of live data.", "", ME, TODAY, "Closed", TODAY, "Pass", "Fixed in commit 3c59d5a with a test; live backups taken 6 Nov 12:05 and 12:08 UTC."),
    ("QG-ISS-07", "Ops", "After restoring a backup, nobody could sign in (the sign-in check lost access to the database).", "High", "A move to another host or a disaster recovery would lock everyone out.", "", ME, TODAY, "Closed", TODAY, "Pass", "Fixed in commit faf2489 with a test; restore and sign-in checked on the local copy."),
    ("QG-ISS-08", "QG-11", "RA3 title is clipped by the rating badge on the Executive card ('Professionalisatior').", "Low", "Cosmetic.", "Title wraps fully in the Pathway view.", ME, date(2026, 11, 10), "Open", None, "Not Retested", ""),
    ("QG-ISS-09", "QG-05; ST-04", "Owners of real milestones, stages and risks are recorded as organisations, not named people.", "High", "Reminders and escalations cannot reach a person; every row shows 'Assign owner'.", "The 'Recorded as' text is shown; admins assign owners from the row.", "Reform leads", date(2026, 11, 12), "Open", None, "Not Retested", ""),
    ("QG-ISS-10", "QG-21", "All source data was last confirmed on 29 Jul 2026, so most items show red as stale or overdue.", "Medium", "The demo looks worse than reality.", "Correct behaviour; state it at the start of the demo. Reform leads to confirm or update their items.", "Reform leads", date(2026, 11, 12), "Open", None, "Not Retested", ""),
    ("QG-ISS-11", "QG-04; DR-02 to DR-04", "RA1, RA2 and RA3 have identical stage records and dates (technical design and consultation, both in progress); the reform sheet's own column differs for RA1 and RA2.", "Medium", "Stages may not be plausible per reform.", "Dashboard follows the stage records (agreed rule). Reform leads confirm the current stage.", "Reform leads", date(2026, 11, 12), "Open", None, "Not Retested", ""),
    ("QG-ISS-12", "QG-02", "Prototype note was out of date (said not hosted, test mailbox).", "Medium", "Scope unclear to reviewers.", "", ME, TODAY, "Closed", TODAY, "Pass", "docs/prototype-note.md updated 6 Nov."),
    ("QG-ISS-13", "Tracker", "Gate Summary 'Demo readiness incomplete' formula counted every empty row (1,048,575).", "Low", "Summary misleading.", "", ME, TODAY, "Closed", TODAY, "Pass", "Formula limited to rows 2 to 13 in this copy."),
]
ws = wb["Issue Log"]
for i, it in enumerate(issues):
    r = 2 + i
    iid, related, desc, sev, impact, workaround, owner, target, status, retest_date, retest, closure = it
    values = [iid, TODAY, ME, related, desc, sev, impact, workaround, owner, target, status, retest_date, retest, closure]
    for col, v in enumerate(values, start=1):
        ws.cell(row=r, column=col).value = v

# --- Demo readiness ------------------------------------------------------------------
demo = {
    "DR-01": (ME, "Complete", "About page; Gate Summary B3", "Build c5c249d."),
    "DR-02": (ME, "Complete", "Backup 2026-11-06T12-08-04Z", "Copy kept outside the repository, under programme control."),
    "DR-03": (ME, "Complete", "Demo pack section 4", ""),
    "DR-04": (ME, "Complete", "Issue Log", "13 issues: 3 closed today; no open Critical."),
    "DR-05": ("Mike Nkongolo", "In Progress", "https://ggp-pillar1-dashboard.vercel.app", "Works for the Specialist; Mike to sign in before the session."),
    "DR-06": (ME, "In Progress", "Viewer test account", "Each participant must be added before the demo; read-only role for most."),
    "DR-07": (ME, "Complete", "Demo pack section 5", "Five parts, 18 minutes."),
    "DR-08": (ME, "Not Started", "", "Rehearse in the joint session."),
    "DR-09": ("Mike Nkongolo", "Complete", "Demo pack section 6", "From the Quality Gate Pack."),
    "DR-10": (ME, "Complete", "Internal Feedback Log sheet", ""),
    "DR-11": ("Mike Nkongolo", "Not Started", "", "Proposed: Akwasi presents; Mike as backup."),
    "DR-12": ("Mike Nkongolo", "Not Started", "Gate Summary B15", ""),
}
ws = wb["Demo Readiness"]
for row in ws.iter_rows(min_row=2, max_row=13):
    did = row[0].value
    if did in demo:
        owner, status, evidence, comments = demo[did]
        row[2].value, row[3].value, row[4].value, row[5].value = owner, status, evidence, comments

# Dates show as dates, not serial numbers.
gs["E3"].number_format = "d mmm yyyy"
for row in wb["Issue Log"].iter_rows(min_row=2, max_row=1 + len(issues)):
    for idx in (1, 9, 11):
        row[idx].number_format = "d mmm yyyy"

wb.calculation.fullCalcOnLoad = True
wb.save(out)
print("saved", out)
