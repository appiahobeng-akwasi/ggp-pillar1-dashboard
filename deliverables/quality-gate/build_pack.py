# Builds the Quality Gate demo pack (Word) and the sample evidence PDF for the joint session.
#   python -I deliverables/quality-gate/build_pack.py
from pathlib import Path

from docx import Document
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.shared import Pt, RGBColor

HERE = Path(__file__).resolve().parent
GREEN = RGBColor(0x1F, 0x4D, 0x3A)

doc = Document()
style = doc.styles["Normal"]
style.font.name = "Calibri"
style.font.size = Pt(10.5)


def h(text, level=1):
    p = doc.add_heading(text, level=level)
    for r in p.runs:
        r.font.color.rgb = GREEN


def para(text, bold=False):
    p = doc.add_paragraph()
    r = p.add_run(text)
    r.bold = bold
    return p


def bullets(items):
    for it in items:
        doc.add_paragraph(it, style="List Bullet")


def table(header, rows, widths=None):
    t = doc.add_table(rows=1, cols=len(header))
    t.style = "Light Grid Accent 1"
    t.alignment = WD_TABLE_ALIGNMENT.LEFT
    for i, c in enumerate(header):
        t.rows[0].cells[i].text = c
        for r in t.rows[0].cells[i].paragraphs[0].runs:
            r.bold = True
    for row in rows:
        cells = t.add_row().cells
        for i, c in enumerate(row):
            cells[i].text = c
    doc.add_paragraph()


doc.add_heading("Policy Reform Dashboard: Prototype Quality Gate", 0)
para("Results, demo pack and plan for the joint review. Prepared 6 November 2026 by Akwasi Appiah Obeng for Mike Nkongolo.")
para("Read with the Quality Gate Tracker of the same date, which holds every check, the evidence and the issue log.")

h("1. Summary")
para("Recommendation: CONDITIONAL GO now, GO once two checks pass live in our joint session. The decision is yours and the Pillar 1 Lead's.", bold=True)
bullets([
    "All 11 reconciliation checks ran against the live database: 10 match the source data exactly; the evidence link cannot be opened because no evidence file exists yet.",
    "9 of the 10 smoke tests pass. The tenth (open an evidence link) needs a file, which we attach in the session.",
    "No open Critical defect. Two defects found during the gate were fixed the same day: backups of the live site always failed, and nobody could sign in after restoring a backup.",
    "Open High items all have a workaround and an owner: RA1 structure (sample shown), owners recorded as organisations, the live refresh test, the MERL header message, and the 'Due in 30 days' label.",
])

h("2. Build and frozen dataset")
table(["Item", "Value"], [
    ["Live address", "https://ggp-pillar1-dashboard.vercel.app"],
    ["Build", "c5c249d, live since 5 November 2026 (shown on the About page)"],
    ["Rule set", "1.3.0"],
    ["Data", "Master Data workbook, last confirmed 29 July 2026; labelled RA1 sample structure added 6 November"],
    ["Frozen copy", "Database backup 2026-11-06 12:08 UTC (49 tables), kept outside the code repository"],
    ["Test account", "Read-only test account for the access check (Akwasi's address with '+viewer')"],
])

h("3. Results at a glance")
table(["Area", "Result", "Notes"], [
    ["Scope (QG-01, 02)", "Pass", "Build shown on About; prototype note updated"],
    ["Content (QG-03 to 05)", "Pass with observations", "Titles exact; stages identical across reforms; owners are organisations"],
    ["Data (QG-06 to 10)", "Pass, one observation", "All counts reconcile; 'Due in 30 days' includes overdue items"],
    ["Technical (QG-11 to 15)", "Pass with observations", "No errors; MERL header message; RA3 title clipped; refresh to repeat live"],
    ["Security (QG-16, 17)", "Pass", "Read-only user cannot update or reach admin data; access decided by the database"],
    ["UX (QG-18, 19)", "Pass with observations", "French check pending; two misleading labels"],
    ["Demo (QG-20 to 23)", "Mostly ready", "Rehearsal in the joint session"],
])

h("4. Known limitations to state at the start of the demo")
bullets([
    "The data was last confirmed on 29 July 2026, so most items show red as stale or overdue. That is the system working: it shows what has not been confirmed.",
    "RA1's workstreams, deliverables and activities are a sample, marked 'Sample' on every screen, until the RA1 lead provides the real ones. RA2 and RA3 show milestones only.",
    "Owners in the source are organisations, not people, so reminders cannot reach anyone yet.",
    "No evidence file has been uploaded yet, apart from the sample attached in the session.",
    "Baselines are mostly 'TBC', so progress to target shows for some indicators only. Life-of-programme targets are not confirmed and not shown.",
    "This is a trial on temporary hosting. Production hosting is still to be decided.",
    "French text needs a check by a French speaker.",
])

h("5. Demo script (18 minutes)")
para("Follows the storyline in the Quality Gate Pack. Present from a laptop signed in as an administrator; a second person signed in as a read-only user is useful for part 3.")
table(["Part", "Time", "Show", "Say"], [
    ["1. Why", "3 min", "Executive page: the three reform cards, overdue count, stage, high risks, decisions pending; programme-wide milestones", "This is a delivery tool, not only a report. Each card answers: where is the reform, what is late, what could stop it, what needs a decision."],
    ["2. What", "4 min", "Portfolio (what each reform delivers and needs), then Pathway for RA1: the eight stages, the stage gates, the workstream tree (sample)", "Each reform moves through agreed stages. Below them sit workstreams, deliverables, activities and milestones, each with an owner and a date."],
    ["3. How", "5 min", "My items and the Exceptions tab; open a milestone, show 'Assign owner' and 'Request a new date'; Risks register and heatmap; switch to French", "Teams see what is theirs, what is late and what is blocked. A new date needs a reason and someone else's approval, and the original plan is kept."],
    ["4. Evidence", "4 min", "The live update from the session: the item, its change history, the quality score, the approval, the sample evidence; then Governance (decisions) and MERL", "Every claim of progress is traceable: who changed what, who approved it, on what evidence. Nothing reaches the dashboard without a check and a second person."],
    ["5. Next", "2 min", "The prototype note: limitations and decisions needed", "We are validating before formal UAT. Your feedback today decides what we build next."],
])

h("6. Feedback questions")
bullets([
    "Does the prototype answer the operational questions you need to manage reform delivery?",
    "Is anything essential missing from the Reform, Workstream, Deliverable, Activity, Milestone flow?",
    "Are the status, stage, risk and decision views understandable without explanation?",
    "Which page would you expect to use most frequently and why?",
    "Which information should be editable, and by whom?",
    "Are there any duplicated, confusing or low-value indicators or visuals?",
    "What should be prioritised before formal UAT and controlled go-live?",
])
para("Capture each point in the Internal Feedback Log sheet of the tracker, one row per point, with category, priority and owner.")

h("7. Terms in the Quality Gate Pack and what they mean here")
table(["Pack term", "In this dashboard"], [
    ["Source feed", "The Master Data workbook, cleaned into the seed files; every change made to source data is logged"],
    ["Refresh", "An update sent by an owner, checked by the data quality gate, approved by a second person and applied in one step; the views change at once"],
    ["Filter / slicer", "The reform tabs and filters at the top of Portfolio, Pathway, Risks, MERL and Governance"],
    ["Drill-down", "Executive card > Pathway > item detail; side panels for risks, stages and indicators"],
    ["Read-only role", "Viewer (internal) or counterpart; the database itself refuses changes, not only the screen"],
])

h("8. Joint session plan (about 60 minutes)")
table(["Step", "What we do", "Closes"], [
    ["1", "Walk through the tracker and the issue log", "QG-01 to QG-24 review"],
    ["2", "Live refresh: Akwasi updates a milestone and attaches the sample evidence PDF; Mike approves; we check the Executive and item pages", "QG-ISS-02, QG-ISS-03, ST-07, ST-08, DR-11"],
    ["3", "Mike signs in; the read-only test account signs in and tries to update", "DR-05, DR-06, ST-09 live"],
    ["4", "Rehearse the 18-minute script once", "QG-22, DR-08"],
    ["5", "Agree the decisions below, then record GO, CONDITIONAL GO or NO-GO", "DR-12, Gate Summary"],
])

h("9. Decisions needed from you")
table(["Decision", "Options", "Recommendation"], [
    ["'Due in 30 days' tile (QG-ISS-05)", "Rename to 'Due in 30 days or overdue', or count only items not yet due", "Count only items not yet due; overdue already has its own figure"],
    ["MERL header message (QG-ISS-04)", "Fix before the demo, or explain it", "Fix before the demo (small change, with a test)"],
    ["Presenter and backup", "Akwasi presents, Mike backs up, or the reverse", "Akwasi presents, Mike backs up"],
    ["Participants and roles", "Who attends, and who gets read-only or update access", "Read-only for everyone except reform leads"],
    ["Sample RA1 structure", "Keep for the demo, or remove", "Keep, clearly marked, until the RA1 lead provides the real one"],
])

out = HERE / "GGP_Policy_Reform_Dashboard_Quality_Gate_Results_and_Demo_Pack_2026-11-06.docx"
doc.save(out)
print("saved", out)

# --- Sample evidence PDF (one page, marked SAMPLE) ---------------------------------------
lines = [
    "SAMPLE EVIDENCE - NOT A REAL DOCUMENT",
    "Green Growth Programme, Pillar 1 Policy Reform Dashboard",
    "Used only to test the evidence link in the prototype Quality Gate, 6 Nov 2026.",
    "Remove after the test.",
]
content = "BT /F1 16 Tf 60 760 Td (" + lines[0] + ") Tj /F1 11 Tf 0 -30 Td (" + lines[1] + ") Tj 0 -18 Td (" + lines[2] + ") Tj 0 -18 Td (" + lines[3] + ") Tj ET"
objs = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>",
    f"<< /Length {len(content)} >>\nstream\n{content}\nendstream",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
]
pdf = b"%PDF-1.4\n"
offsets = []
for i, o in enumerate(objs, start=1):
    offsets.append(len(pdf))
    pdf += f"{i} 0 obj\n{o}\nendobj\n".encode()
xref = len(pdf)
pdf += f"xref\n0 {len(objs) + 1}\n0000000000 65535 f \n".encode()
for off in offsets:
    pdf += f"{off:010d} 00000 n \n".encode()
pdf += f"trailer\n<< /Size {len(objs) + 1} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n".encode()
(HERE / "SAMPLE_evidence_Quality_Gate_test.pdf").write_bytes(pdf)
print("saved sample PDF")
