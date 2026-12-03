// Work plan import (decision 202): the shapes shared by the reader, the converter, the page and
// the command-line script. A partner's work plan in the programme's Excel format (sheet
// Calendrier) becomes a filled bulk upload file. Nothing is written to the dashboard: the person
// checks the file, completes it and uploads it, so it goes through the checks and an approval
// like any other upload (non-negotiable 2).

/** One data row of the Calendrier sheet, as read. Dates are YYYY-MM-DD; progress is 0 to 100. */
export type WorkplanRow = {
  /** The row number in Excel, for the report. */
  row: number;
  number: string | null;
  axis: string | null;
  activity: string | null;
  /** The Livrable cell: a deliverable ID, a deliverable name, or empty. */
  deliverable: string | null;
  responsible: string | null;
  start: string | null;
  end: string | null;
  progress: number | null;
  notes: string | null;
  /** Problems found while reading the row's cells. */
  issues: WorkplanIssue[];
};

export type Workplan = {
  rows: WorkplanRow[];
  /** The template's note that its rows are sample data ("MODÈLE — données fictives") is still there. */
  sampleNote: boolean;
  /** The sheet goes on past the last row the reader reads: that row's number, so the check sheet can say so. */
  cutAfterRow: number | null;
};

export type WorkplanIssueCode =
  | 'sample_note'
  | 'rows_not_read'
  | 'no_name'
  | 'deliverable_unknown'
  | 'deliverable_missing'
  | 'needs_parent_activity'
  | 'needs_parent_milestone'
  | 'bad_date'
  | 'dates_missing'
  | 'end_before_start'
  | 'bad_progress'
  | 'owner_needed'
  | 'owner_missing'
  | 'same_name'
  | 'no_free_id'
  | 'completion_date'
  | 'milestone_details'
  | 'not_in_plan'
  | 'free_ids';

/** A problem, with the values its message needs (keys of workplan.report.issue in the catalogues). */
export type WorkplanIssue = { code: WorkplanIssueCode; params?: Record<string, string> };

export type WorkplanOutcome = 'new_activity' | 'update_activity' | 'new_milestone' | 'update_milestone' | 'skipped';

/** What happened to one row of the work plan. */
export type WorkplanLine = {
  row: number;
  name: string | null;
  outcome: WorkplanOutcome;
  /** The activity or milestone ID the row was given, or null when skipped. */
  id: string | null;
  deliverableId: string | null;
  issues: WorkplanIssue[];
};

export type WorkplanCounts = { activities: number; milestones: number; skipped: number };

export type WorkplanError = 'unreadable' | 'not_a_workplan' | 'nothing_to_convert';

export type WorkplanConversion =
  | { ok: false; error: WorkplanError }
  | {
      ok: true;
      /** The filled bulk upload file (.xlsx), with its Work_plan_check sheet. */
      file: Buffer;
      fileName: string;
      lines: WorkplanLine[];
      /** Issues about the whole file (sample_note) and dashboard items the plan does not mention (not_in_plan). */
      notes: WorkplanIssue[];
      counts: WorkplanCounts;
    };

/** A deliverable the person may choose as the default for rows with an empty Livrable column. */
export type WorkplanDeliverableChoice = { id: string; name: string; workstreamName: string; reformId: string };
