"""Builds Bulk_Upload_Template_v1.2.0.xlsx from v1.1.0 (decision 148).

The Revised Scope of Work (section 16) says existing worksheet names and headings must not be
changed, so nothing is renamed or moved. What is new goes at the end:

  - an owner_institution column at the end of Workstreams, Deliverables, Activities and Milestones;
  - an instrument_type column at the end of Deliverables, with a drop-down from a new
    instrument_type list at the end of the Lists sheet;
  - six more values at the end of the workstream_type list, and its drop-down made longer.

The columns and the list values are read from templates/template_manifest.v1.json, the one
description of the template, so the file cannot drift from it. The README says template 1.2.0 and
rule set 1.4.0; its instructions are not touched. openpyxl keeps the drop-downs, frozen headings
and styles. Run from the project root:

    python3 scripts/templates/build_1_2_0.py
"""
import json
from copy import copy
from pathlib import Path

import openpyxl
from openpyxl.utils import get_column_letter
from openpyxl.workbook.defined_name import DefinedName
from openpyxl.worksheet.datavalidation import DataValidation

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / "templates" / "Bulk_Upload_Template_v1.1.0.xlsx"
TARGET = ROOT / "templates" / "Bulk_Upload_Template_v1.2.0.xlsx"
VERSION = "1.2.0"

manifest = json.loads((ROOT / "templates" / "template_manifest.v1.json").read_text(encoding="utf-8"))
assert manifest["version"] == VERSION, "the manifest does not describe template 1.2.0"
RULE_SET = manifest["rule_sets"][VERSION]
ADDED = manifest["columns_added"][VERSION]
# The column each new one is styled like: free text like next_action, a choice like status.
STYLED_LIKE = {"owner_institution": "next_action", "instrument_type": "status"}
NEW_LISTS = ["instrument_type"]
LONGER_LISTS = ["workstream_type"]

wb = openpyxl.load_workbook(SOURCE)

# 1. Lists: longer and new lists, each a named range (L_<list>) the drop-downs point at.
lists = wb["Lists"]
list_headers = [c.value for c in lists[1]]


def write_list(name: str, column: int) -> None:
    values = manifest["lists"][name]
    for offset, value in enumerate(values):
        cell = lists.cell(row=2 + offset, column=column, value=value)
        cell._style = copy(lists.cell(row=2, column=1)._style)
    letter = get_column_letter(column)
    wb.defined_names[f"L_{name}"] = DefinedName(f"L_{name}", attr_text=f"Lists!${letter}$2:${letter}${1 + len(values)}")


for name in LONGER_LISTS:
    column = list_headers.index(name) + 1
    before = [lists.cell(row=r, column=column).value for r in range(2, lists.max_row + 1)]
    before = [v for v in before if v is not None]
    assert manifest["lists"][name][: len(before)] == before, f"{name}: the earlier values must stay, in their order"
    write_list(name, column)

for name in NEW_LISTS:
    assert name not in list_headers, f"Lists already has {name}"
    column = lists.max_column + 1
    header = lists.cell(row=1, column=column, value=name)
    header._style = copy(lists.cell(row=1, column=1)._style)
    write_list(name, column)

# 2. New columns, at the end of their sheets.
for sheet, columns in ADDED.items():
    ws = wb[sheet]
    headers = [c.value for c in ws[1]]
    assert headers + columns == manifest["sheets"][sheet], f"{sheet}: the manifest must be the 1.1.0 headings plus the new ones at the end"
    for name in columns:
        like = headers.index(STYLED_LIKE[name]) + 1
        col = ws.max_column + 1
        header = ws.cell(row=1, column=col, value=name)
        header._style = copy(ws.cell(row=1, column=like)._style)
        letter = get_column_letter(col)
        ws.column_dimensions[letter].width = ws.column_dimensions[get_column_letter(like)].width or 40
        for row in range(2, ws.max_row + 1):
            ws.cell(row=row, column=col)._style = copy(ws.cell(row=row, column=like)._style)
        if name in manifest["lists"]:
            choice = DataValidation(type="list", formula1=f"=L_{name}", allow_blank=True, showErrorMessage=True, errorTitle="Not in list", error="Choose a value from the list.")
            choice.add(f"{letter}2:{letter}{ws.max_row}")
            ws.add_data_validation(choice)

# 3. Every sheet the manifest names has exactly the manifest's headings.
for sheet, columns in manifest["sheets"].items():
    assert [c.value for c in wb[sheet][1]] == columns, f"{sheet}: headings differ from the manifest"

readme = wb["README"]
assert readme["A2"].value == "Template version" and readme["A3"].value == "Rule set"
readme["B2"] = VERSION
readme["B3"] = f"dq_rules v{RULE_SET}"
wb.save(TARGET)
print(f"Wrote {TARGET.relative_to(ROOT)}")
