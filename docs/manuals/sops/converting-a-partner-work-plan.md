# SOP: Converting a partner work plan

Use this when a partner sends a final or monthly work plan in the programme's Excel template. A reform lead for the reform or the Technical Secretariat converts, checks and uploads the file. Monitoring & Evaluation officers and super administrators can also convert and upload it. A different person with approval rights for the rows approves the upload.

## From work plan to approved upload

1. Check that the partner sent the final `.xlsx` workbook. Check **Calendrier** for draft or sample rows. Ask the partner to put deliverable IDs in **Livrable** and email addresses in **Responsable** where they can. Confirm any missing details with the partner.
2. Open **Bulk upload** and, under **Get your template**, follow the work plan link to **Convert a work plan**. Choose the workbook under **Work plan file (.xlsx)**. If the blank **Livrable** cells all belong to one deliverable, choose it under **Deliverable for rows with an empty Livrable column**. Select **Convert**.
3. Open the download on **Work_plan_check**. Compare the row numbers and results with **Calendrier**. A named row with the same start and end date becomes a milestone. Other named rows become activities. For a row marked **Not converted**, check whether the missing activity name was intentional. If it represents real work, ask the partner for the name, correct the plan and convert it again. Leave unused rows out. If there are no named rows, the converter returns no file. Where two items under one deliverable share a name on the dashboard, the sheet says which one each row was matched to. Check that each match is right.
4. Read **About the file** and review **On the dashboard but not in the work plan** if it appears. Check whether any row marked new is already on the dashboard under a different name. On the first Fisheries and Aquaculture upload, agree with the reform lead which French names refer to existing items under `DL-RA3-001`. Agree which existing items to rename or archive through the usual approval process before uploading.
5. Finish the **Activities** and **Milestones** sheets before upload.
   - Put the correct deliverable ID in **deliverable_id**. For an activity without an ID, take a free **activity_id** from **About the file**. For a milestone with a missing deliverable, also fill in **reform_id**. Use each free ID only once. Conversion does not reserve IDs.
   - Verify **owner_email** against the dashboard's list of people. If the plan gives a name or a team, confirm the person's email or enter the responsible institution in **owner_institution**. An open item needs an owner (B08).
   - Fix flagged dates and progress. If a date correction changes an activity into a milestone or the other way round, fix the plan and convert it again. Check that each status fits the corrected dates and progress. For completed items, enter **actual_date** and check that the item has evidence: already linked on the dashboard, or a row on **Evidence_Register** with the item's ID in **linked_objects** (B09). For new milestones, pick **milestone_type** and **pathway_stage**.
6. Save and send the file through **Bulk upload** and **Upload and check**. You can leave **Work_plan_check** in place. Fix every blocking problem and make sure the score is at least 80. The file then goes for approval as one package.
7. The approver opens **Approvals**, checks the proposed changes and approves or returns the upload. If it comes back, address their note and send it again. Check that the upload shows **Applied** and that the items appear under the intended deliverables.

## Each month

1. Ask for the latest plan in the same template. Keep names, deliverables and item types consistent so the converter uses the same IDs.
2. Convert the latest work plan and review the results. Resolve any renamed, moved or unlisted items with the reform lead before sending. Then repeat the upload and approval steps.
