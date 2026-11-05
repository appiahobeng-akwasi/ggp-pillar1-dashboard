"""Builds Bulk_Upload_Template_v1.1.0.xlsx from v1.0.0 (decision 114).

Adds an acceptance_criteria column at the end of the Deliverables and Milestones sheets, styled
like the header and the next_action column, and sets the README to template 1.1.0 and rule set
1.3.0. Appending at the end leaves every drop-down list where it was. openpyxl keeps the
drop-downs, frozen headers and styles. Run once from the project root:

    python3 scripts/templates/build_1_1_0.py
"""
from copy import copy
from pathlib import Path

import openpyxl
from openpyxl.utils import get_column_letter

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / "templates" / "Bulk_Upload_Template_v1.0.0.xlsx"
TARGET = ROOT / "templates" / "Bulk_Upload_Template_v1.1.0.xlsx"
NEW_COLUMN = "acceptance_criteria"

wb = openpyxl.load_workbook(SOURCE)
for sheet in ("Deliverables", "Milestones"):
    ws = wb[sheet]
    headers = [c.value for c in ws[1]]
    assert NEW_COLUMN not in headers, f"{sheet} already has {NEW_COLUMN}"
    like = headers.index("next_action") + 1
    col = ws.max_column + 1
    header = ws.cell(row=1, column=col, value=NEW_COLUMN)
    template_header = ws.cell(row=1, column=like)
    header._style = copy(template_header._style)
    if template_header.comment is not None:
        header.comment = None
    width = ws.column_dimensions[get_column_letter(like)].width
    ws.column_dimensions[get_column_letter(col)].width = width or 40
    # Body cells take the style of next_action's cells, so wrapping and borders match.
    for row in range(2, ws.max_row + 1):
        ws.cell(row=row, column=col)._style = copy(ws.cell(row=row, column=like)._style)

readme = wb["README"]
assert readme["A2"].value == "Template version"
readme["B2"] = "1.1.0"
readme["B3"] = "dq_rules v1.3.0"
wb.save(TARGET)
print(f"Wrote {TARGET.relative_to(ROOT)}")
