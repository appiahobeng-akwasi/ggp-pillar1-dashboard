// Work plan import (decision 202): reading the programme's work plan template, turning its rows
// into activities and milestones, and writing a bulk upload file that the upload reads like any
// other. The work plan is made up (tests/support/workplan.ts).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import manifest from '../../templates/template_manifest.v1.json';
import { readUpload } from '../../src/lib/bulk/read';
import { setCell, textCell } from '../../src/lib/bulk/personal-template';
import { runGate } from '../../src/lib/gate/engine';
import { convertWorkplan, inSampleRange, nextId, statusFor, type WorkplanContext } from '../../src/lib/workplan/convert';
import { convertWorkplanFile, uploadFileName } from '../../src/lib/workplan/pipeline';
import { readWorkplan } from '../../src/lib/workplan/read';
import type { Workplan, WorkplanConversion } from '../../src/lib/workplan/types';
import { CHECK_SHEET } from '../../src/lib/workplan/write';
import { baseContext } from '../dq/harness';
import { workbook } from '../support/workbooks';
import { SAMPLE_ROWS, WORKPLAN_HEADINGS, workplanWorkbook } from '../support/workplan';

const TEMPLATE = new Uint8Array(readFileSync(`templates/Bulk_Upload_Template_v${manifest.version}.xlsx`));

/** The dashboard as the seed has it, for the parts the converter needs. */
const context = (over: Partial<WorkplanContext> = {}): WorkplanContext => ({
  today: '2026-12-03',
  deliverables: [
    { id: 'DL-RA2-001', name: 'Revised microinsurance regulatory texts', reformId: 'RA2' },
    { id: 'DL-RA3-001', name: 'Fisheries and aquaculture norms and standards package', reformId: 'RA3' },
    { id: 'DL-RA3-002', name: 'Fisheries standards adoption and implementation roadmap', reformId: 'RA3' },
  ],
  activities: [
    { id: 'AC-RA3-0001', name: 'Scope priority fisheries and aquaculture norms and standards', deliverableId: 'DL-RA3-001' },
    { id: 'AC-RA3-0002', name: 'Draft priority fisheries standards package', deliverableId: 'DL-RA3-001' },
    { id: 'AC-RA3-0003', name: 'Map fisheries standards approval and implementation route', deliverableId: 'DL-RA3-002' },
  ],
  milestones: [
    { id: 'MS-009', name: 'Fisheries norms and standards scope agreed', deliverableId: 'DL-RA3-001' },
    { id: 'MS-011', name: 'Fisheries standards package institutionally validated', deliverableId: 'DL-RA3-001' },
  ],
  nextActivityIds: { RA2: 'AC-RA2-0005', RA3: 'AC-RA3-0004' },
  nextMilestoneId: 'MS-015',
  defaultDeliverableId: 'DL-RA3-001',
  ...over,
});

const plan = (bytes = workplanWorkbook()): Workplan => {
  const read = readWorkplan(new Uint8Array(bytes));
  if (!read.ok) throw new Error(read.error);
  return read.workplan;
};
const codes = (issues: { code: string }[]) => issues.map((i) => i.code);
const okFile = (result: WorkplanConversion) => {
  if (!result.ok) throw new Error(result.error);
  return result;
};

describe('reading a work plan', () => {
  it('finds the Calendrier headings and reads each row that says what is done or when', () => {
    const { rows, sampleNote } = plan();
    expect(sampleNote).toBe(true);
    // Ten rows in the made-up plan; every one has a name or a date.
    expect(rows).toHaveLength(SAMPLE_ROWS.length);
    expect(rows[0]).toMatchObject({
      row: 8,
      number: '1',
      axis: 'Workstream 1 - Test',
      activity: 'Revue documentaire (test)',
      deliverable: 'DL-RA3-001',
      responsible: 'Personne Test',
      start: '2026-11-01',
      end: '2027-01-31',
      progress: 50,
      notes: 'Note de test',
      issues: [],
    });
    expect(rows[3]).toMatchObject({ row: 11, activity: null, start: '2026-11-30' });
  });

  it('reads dates typed as text and percentages typed with a sign, and flags what it cannot read', () => {
    const row = plan().rows.find((r) => r.activity === 'Dates en texte (test)')!;
    expect(row).toMatchObject({ start: '2027-03-15', end: null, progress: 80 });
    expect(row.issues).toEqual([{ code: 'bad_date', params: { column: 'Fin', value: 'bientôt' } }]);
    const odd = plan(workplanWorkbook([{ activity: 'A', start: '31/02/2027', end: '2027-03-01', progress: 'beaucoup' }])).rows[0]!;
    expect(odd.start).toBeNull();
    expect(codes(odd.issues)).toEqual(['bad_date', 'bad_progress']);
  });

  it('reads Avancement as the template keeps it (0 to 1) or as a typed percentage', () => {
    const rows = plan(workplanWorkbook([1, 0.25, 0, 50, '30 %', '0,5'].map((progress, i) => ({ activity: `A${i}`, start: '2026-12-01', end: '2026-12-31', progress })))).rows;
    // The fixture shows numbers as percentages, as the template does: 50 there is 5,000 %, not 50 %.
    expect(rows.map((r) => r.progress)).toEqual([100, 25, 0, null, 30, 50]);
    expect(codes(rows[3]!.issues)).toEqual(['bad_progress']);
  });

  it('takes a plain number above 1 as the percentage someone typed', () => {
    const book = XLSX.read(workplanWorkbook(SAMPLE_ROWS.slice(0, 1)), { type: 'buffer', cellNF: true });
    book.Sheets['Calendrier']!['I8'] = { t: 'n', v: 50 };
    expect(plan(XLSX.write(book, { type: 'buffer', bookType: 'xlsx' })).rows[0]!.progress).toBe(50);
  });

  it('skips the rows the template fills in ahead (axis, owner, status) when nothing else is there', () => {
    const rows = plan(workplanWorkbook([{ axis: 'Workstream 2', responsible: 'Chef de projet' }, { activity: 'Réelle', start: '2026-12-01', end: '2026-12-02' }])).rows;
    expect(rows.map((r) => r.activity)).toEqual(['Réelle']);
  });

  it('finds the headings wherever they are and notices when the sample note is gone', () => {
    const moved = workplanWorkbook(SAMPLE_ROWS.slice(0, 1), { sampleNote: false, headings: ['Observations', 'Fin', 'Début', 'Activité', 'Livrable', 'Responsable', 'Avancement', 'Axe', 'Statut', 'N°'] });
    const read = plan(moved);
    expect(read.sampleNote).toBe(false);
    // The fixture writes values in the template's order, so the moved headings take other values.
    expect(read.rows[0]!.activity).toBe('DL-RA3-001');
  });

  it('reads dates as the workbook counts them, in the 1904 date system too', () => {
    // A workbook saved with the 1904 date system counts 1,462 fewer days to the same date.
    const book = XLSX.read(workplanWorkbook(SAMPLE_ROWS.slice(0, 1)), { type: 'buffer', cellNF: true });
    const sheet = book.Sheets['Calendrier']!;
    for (const ref of ['G8', 'H8']) sheet[ref]!.v = (sheet[ref]!.v as number) - 1462;
    book.Workbook = { ...book.Workbook, WBProps: { ...book.Workbook?.WBProps, date1904: true } };
    const row = plan(XLSX.write(book, { type: 'buffer', bookType: 'xlsx' })).rows[0]!;
    expect([row.start, row.end]).toEqual(['2026-11-01', '2027-01-31']);
  });

  it('says when the sheet goes on past the rows it reads', () => {
    expect(plan().cutAfterRow).toBeNull();
    // Headings in row 7, so 2,000 rows run to row 2007; the reader stops at row 2001.
    const rows = Array.from({ length: 2000 }, (_, i) => ({ activity: `Activité ${i + 1} (test)`, start: '2026-12-01', end: '2026-12-31' }));
    const long = plan(workplanWorkbook(rows));
    expect(long.cutAfterRow).toBe(2001);
    expect(long.rows.at(-1)!.row).toBe(2001);
    expect(codes(convertWorkplan(long, context()).notes)).toContain('rows_not_read');
  });

  it('refuses a file that is not a workbook and a workbook without the work plan headings', () => {
    expect(readWorkplan(new TextEncoder().encode('N°,Axe,Activité'))).toEqual({ ok: false, error: 'unreadable' });
    expect(readWorkplan(new Uint8Array(workbook({ sheets: {} })))).toEqual({ ok: false, error: 'not_a_workplan' });
    expect(readWorkplan(new Uint8Array(workplanWorkbook([], { headings: WORKPLAN_HEADINGS.filter((h) => h !== 'Fin') })))).toEqual({ ok: false, error: 'not_a_workplan' });
  });
});

describe('converting a work plan', () => {
  const converted = convertWorkplan(plan(), context());
  const line = (name: string | null) => converted.lines.find((l) => l.name === name)!;
  const activity = (name: string) => converted.activities.find((a) => a.name === name)!;

  it('makes each named row an activity, or a milestone when it starts and ends on one day', () => {
    expect(converted.counts).toEqual({ activities: 8, milestones: 1, skipped: 1 });
    expect(activity('Revue documentaire (test)')).toEqual({
      activity_id: 'AC-RA3-0004',
      deliverable_id: 'DL-RA3-001',
      name: 'Revue documentaire (test)',
      owner_email: null,
      start_date: '2026-11-01',
      due_date: '2027-01-31',
      status: 'on_track',
      progress_pct: 50,
      comments: 'Note de test',
    });
    expect(converted.milestones).toEqual([
      {
        milestone_id: 'MS-015',
        reform_id: 'RA3',
        deliverable_id: 'DL-RA3-001',
        name: 'Atelier de validation (test)',
        owner_email: null,
        planned_date: '2027-02-15',
        status: 'not_started',
        comments: null,
      },
    ]);
    expect(line('Atelier de validation (test)')).toMatchObject({ outcome: 'new_milestone', id: 'MS-015' });
    expect(codes(line('Atelier de validation (test)').issues)).toEqual(['owner_needed', 'milestone_details']);
    expect(line(null)).toEqual({ row: 11, name: null, outcome: 'skipped', id: null, deliverableId: null, issues: [{ code: 'no_name' }] });
  });

  it('finds the deliverable by ID or exact name in Livrable, else takes the chosen one', () => {
    expect(activity('Priorisation des normes (test)').deliverable_id).toBe('DL-RA3-001');
    expect(line('Livrable inconnu (test)')).toMatchObject({ id: null, deliverableId: null });
    expect(codes(line('Livrable inconnu (test)').issues)).toEqual(['deliverable_unknown', 'owner_missing', 'needs_parent_activity']);
    expect(line('Livrable inconnu (test)').issues[0]!.params).toEqual({ value: 'DL-RA9-999' });
  });

  it('never guesses a deliverable: without a choice the row says what to fill in', () => {
    const none = convertWorkplan(plan(), context({ defaultDeliverableId: null }));
    const milestone = none.milestones[0]!;
    expect(milestone).toMatchObject({ milestone_id: 'MS-015', reform_id: null, deliverable_id: null });
    expect(codes(none.lines.find((l) => l.id === 'MS-015')!.issues)).toEqual(['deliverable_missing', 'owner_needed', 'needs_parent_milestone', 'milestone_details']);
  });

  it('updates an item already under that deliverable with the same name, keeping its ID and spelling', () => {
    const lower = convertWorkplan(plan(workplanWorkbook([{ activity: 'draft priority fisheries standards package.', deliverable: 'DL-RA3-001', start: '2026-10-01', end: '2026-12-31', progress: 0.6 }])), context());
    expect(lower.activities[0]).toMatchObject({ activity_id: 'AC-RA3-0002', name: 'Draft priority fisheries standards package', progress_pct: 60 });
    expect(lower.lines[0]!.outcome).toBe('update_activity');
    // A second row with the same name is a new item, not a second update of the same one.
    const twice = convertWorkplan(plan(workplanWorkbook([0, 1].map(() => ({ activity: 'Draft priority fisheries standards package', deliverable: 'DL-RA3-001', start: '2026-10-01', end: '2026-12-31' })))), context());
    expect(twice.activities.map((a) => a.activity_id)).toEqual(['AC-RA3-0002', 'AC-RA3-0004']);
    const milestone = convertWorkplan(plan(workplanWorkbook([{ activity: 'Fisheries norms and standards scope agreed', start: '2026-08-31', end: '2026-08-31', progress: 1 }])), context());
    expect(milestone.milestones[0]).toMatchObject({ milestone_id: 'MS-009', status: 'complete' });
    expect(codes(milestone.lines[0]!.issues)).toEqual(['completion_date']);
  });

  it('takes owners only from email addresses and names the Responsable otherwise', () => {
    expect(activity('Responsable par e-mail (test)').owner_email).toBe('personne.test@example.org');
    expect(codes(line('Responsable par e-mail (test)').issues)).toEqual([]);
    expect(line('Revue documentaire (test)').issues).toEqual([{ code: 'owner_needed', params: { name: 'Personne Test' } }]);
  });

  it('flags finished rows without a completion date, missing dates and dates the wrong way round', () => {
    expect(activity('Activité terminée (test)')).toMatchObject({ status: 'complete', progress_pct: 100 });
    // These rows name no Responsable, so they also ask for an owner (check B08).
    expect(codes(line('Activité terminée (test)').issues)).toEqual(['completion_date', 'owner_missing']);
    expect(codes(line('Dates inversées (test)').issues)).toEqual(['end_before_start', 'owner_missing']);
    expect(codes(line('Dates en texte (test)').issues)).toEqual(['bad_date', 'owner_missing']);
  });

  it('lists the free IDs left and the items of the deliverables used that the plan does not mention', () => {
    expect(converted.notes).toEqual([
      { code: 'sample_note' },
      { code: 'free_ids', params: { ids: 'AC-RA2-0005, AC-RA3-0010, MS-016' } },
      { code: 'not_in_plan', params: { id: 'AC-RA3-0001', name: 'Scope priority fisheries and aquaculture norms and standards', deliverable: 'DL-RA3-001' } },
      { code: 'not_in_plan', params: { id: 'MS-009', name: 'Fisheries norms and standards scope agreed', deliverable: 'DL-RA3-001' } },
      { code: 'not_in_plan', params: { id: 'MS-011', name: 'Fisheries standards package institutionally validated', deliverable: 'DL-RA3-001' } },
    ]);
  });

  it('works out status as the work plan does', () => {
    const today = '2026-12-03';
    expect(statusFor('2026-01-01', '2026-02-01', 100, today)).toBe('complete');
    expect(statusFor('2026-11-01', '2026-12-02', 40, today)).toBe('delayed');
    expect(statusFor('2026-12-03', '2027-01-31', 0, today)).toBe('on_track');
    expect(statusFor('2026-12-04', '2027-01-31', null, today)).toBe('not_started');
    expect(statusFor(null, null, 30, today)).toBeNull();
    expect(nextId('AC-RA3-0099')).toBe('AC-RA3-0100');
    expect(nextId('MS-999')).toBe('MS-1000');
  });
});

describe('the upload file', () => {
  const convert = (lang: 'en' | 'fr' = 'en') =>
    okFile(convertWorkplanFile({ bytes: new Uint8Array(workplanWorkbook()), fileName: 'Plan de travail Pêche (test).xlsx', context: context(), template: TEMPLATE, lang }));

  it('uploads like any bulk upload file: the newest template, the rows on their sheets, the check sheet skipped', () => {
    const result = convert();
    expect(result.fileName).toBe('plan_de_travail_peche_test_upload_2026-12-03.xlsx');
    const read = readUpload(new Uint8Array(result.file), result.fileName, 'f'.repeat(64));
    expect(read.workbook.templateVersion).toBe(manifest.version);
    expect(read.workbook.prefilled).toBeUndefined();
    expect(read.workbook.sheets.map((s) => s.name)).not.toContain(CHECK_SHEET);
    const activities = read.sheets['Activities']!;
    expect(activities).toHaveLength(8);
    expect(activities[0]).toMatchObject({
      row: 2,
      cells: expect.objectContaining({ activity_id: 'AC-RA3-0004', deliverable_id: 'DL-RA3-001', name: 'Revue documentaire (test)', start_date: '2026-11-01', due_date: '2027-01-31', status: 'on_track', progress_pct: 50, owner_institution: null }),
    });
    expect(read.sheets['Milestones']![0]!.cells).toMatchObject({ milestone_id: 'MS-015', reform_id: 'RA3', planned_date: '2027-02-15', milestone_type: null });
    // The file rules find nothing (the blank template itself has F07: no rows).
    const fileRules = (bytes: Uint8Array) => {
      const info = readUpload(bytes, 'upload.xlsx', 'f'.repeat(64)).workbook;
      return runGate({ route: 'bulk_upload', rows: [], workbook: info }, baseContext(0)).findings.map((f) => f.ruleId);
    };
    expect(fileRules(TEMPLATE)).toEqual(['F07']);
    expect(fileRules(new Uint8Array(result.file))).toEqual([]);
  });

  it('opens on the check sheet, in the person’s language', () => {
    for (const [lang, title, outcome] of [
      ['en', 'What happened to each row of the work plan', 'New activity'],
      ['fr', 'Ce qui a été fait de chaque ligne du plan de travail', 'Nouvelle activité'],
    ] as const) {
      const book = XLSX.read(convert(lang).file, { type: 'buffer', bookSheets: false });
      const index = book.SheetNames.indexOf(CHECK_SHEET);
      expect(index).toBe(book.SheetNames.length - 1);
      // SheetJS reads the workbook view but does not type it.
      const views = (book.Workbook as { WBView?: { activeTab?: number }[] } | undefined)?.WBView;
      expect(views?.[0]?.activeTab).toBe(index);
      const rows = XLSX.utils.sheet_to_json<(string | number)[]>(book.Sheets[CHECK_SHEET]!, { header: 1, blankrows: false });
      expect(rows[0]).toEqual([title]);
      const text = rows.flat().join('\n');
      expect(text).toContain(outcome);
      expect(text).toContain('AC-RA3-0004');
      expect(text).toContain('MS-016');
    }
  });

  it('says why nothing came out of a file with no named rows, or one that is not a work plan', () => {
    const context_ = context();
    expect(convertWorkplanFile({ bytes: new Uint8Array(workplanWorkbook([{ start: '2026-12-01', end: '2026-12-31' }])), fileName: 'x.xlsx', context: context_, template: TEMPLATE, lang: 'en' })).toEqual({ ok: false, error: 'nothing_to_convert' });
    expect(convertWorkplanFile({ bytes: new Uint8Array(workbook({ sheets: {} })), fileName: 'x.xlsx', context: context_, template: TEMPLATE, lang: 'en' })).toEqual({ ok: false, error: 'not_a_workplan' });
    expect(uploadFileName('???.xlsx', '2026-12-03')).toBe('work_plan_upload_2026-12-03.xlsx');
  });
});

describe('awkward cells and values', () => {
  it('flags a mistyped year and a percentage over 100 instead of guessing', () => {
    // 0206 for 2026; 1.5 shown as 150 % (the fixture writes numbers with a percentage format).
    const row = plan(workplanWorkbook([{ activity: 'Année tapée de travers (test)', start: '15/03/0206', end: '2027-01-31', progress: 1.5 }])).rows[0]!;
    expect([row.start, row.end, row.progress]).toEqual([null, '2027-01-31', null]);
    expect(codes(row.issues)).toEqual(['bad_date', 'bad_progress']);
  });

  it('reports a formula error or an impossible day number rather than reading it as empty', () => {
    const book = XLSX.read(workplanWorkbook(SAMPLE_ROWS.slice(0, 1)), { type: 'buffer', cellNF: true });
    const sheet = book.Sheets['Calendrier']!;
    sheet['G8'] = { t: 'n', v: 3_000_000, z: 'dd/mm/yyyy' };
    sheet['I8'] = { t: 'e', v: 0x07, w: '#DIV/0!' };
    const row = plan(XLSX.write(book, { type: 'buffer', bookType: 'xlsx' })).rows[0]!;
    expect([row.start, row.progress]).toEqual([null, null]);
    expect(row.issues).toEqual([
      { code: 'bad_date', params: { column: 'Début', value: '3000000' } },
      { code: 'bad_progress', params: { value: '#DIV/0!' } },
    ]);
  });

  it('takes a deliverable ID only when it stands alone and is the only one', () => {
    const rows = ['DL-RA3-0010', 'DL-RA3-001, DL-RA3-002', 'dl-ra3-002 (feuille de route)'].map((deliverable, i) => ({ activity: `Livrable ${i} (test)`, deliverable, start: '2026-12-01', end: '2026-12-31' }));
    const { lines } = convertWorkplan(plan(workplanWorkbook(rows)), context());
    expect(lines.map((l) => l.deliverableId)).toEqual([null, null, 'DL-RA3-002']);
    expect(codes(lines[0]!.issues)).toContain('deliverable_unknown');
    expect(codes(lines[1]!.issues)).toContain('deliverable_unknown');
  });

  it('never hands out an ID from the range kept for sample data', () => {
    expect([inSampleRange('MS-899'), inSampleRange('MS-900'), inSampleRange('AC-RA3-8999'), inSampleRange('AC-RA3-9001')]).toEqual([false, true, false, true]);
    const rows = [1, 2, 3].map((i) => ({ activity: `Jalon ${i} (test)`, responsible: 'chef@example.org', start: '2026-12-15', end: '2026-12-15' }));
    const near = convertWorkplan(plan(workplanWorkbook(rows)), context({ nextMilestoneId: 'MS-899', nextActivityIds: { RA3: 'AC-RA3-8999' } }));
    expect(near.milestones.map((m) => m.milestone_id)).toEqual(['MS-899', null, null]);
    expect(codes(near.lines[1]!.issues)).toContain('no_free_id');
    expect(near.notes.find((n) => n.code === 'free_ids')!.params!.ids).toBe('AC-RA3-8999');
  });

  it('matches two items of one name one row each, and asks the person to check which is which', () => {
    const activities = [
      { id: 'AC-RA3-0005', name: 'Revue', deliverableId: 'DL-RA3-001' },
      { id: 'AC-RA3-0006', name: 'Revue', deliverableId: 'DL-RA3-001' },
    ];
    const rows = [0, 1, 2].map(() => ({ activity: 'Revue', responsible: 'chef@example.org', start: '2026-12-01', end: '2026-12-31' }));
    const { lines } = convertWorkplan(plan(workplanWorkbook(rows)), context({ activities }));
    expect(lines.map((l) => [l.outcome, l.id])).toEqual([
      ['update_activity', 'AC-RA3-0005'],
      ['update_activity', 'AC-RA3-0006'],
      ['new_activity', 'AC-RA3-0004'],
    ]);
    expect(lines[0]!.issues).toEqual([{ code: 'same_name', params: { ids: 'AC-RA3-0005, AC-RA3-0006', id: 'AC-RA3-0005' } }]);
    expect(codes(lines[2]!.issues)).toEqual([]);
  });

  it('reads only the Calendrier sheet when there is one, even with its headings broken', () => {
    const book = XLSX.read(workplanWorkbook(SAMPLE_ROWS.slice(0, 1), { headings: WORKPLAN_HEADINGS.filter((h) => h !== 'Début') }), { type: 'buffer' });
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([['Activité', 'Début', 'Fin'], ['Ligne du Gantt', '2026-12-01', '2026-12-31']]), 'Gantt 2');
    expect(readWorkplan(new Uint8Array(XLSX.write(book, { type: 'buffer', bookType: 'xlsx' })))).toEqual({ ok: false, error: 'not_a_workplan' });
  });

  it('never rounds an unfinished item up to 100 %', () => {
    const rows = ['99,5 %', 0.996, '100 %'].map((progress, i) => ({ activity: `Presque fini ${i} (test)`, start: '2026-11-01', end: '2026-12-31', progress }));
    expect(plan(workplanWorkbook(rows)).rows.map((r) => r.progress)).toEqual([99, 99, 100]);
  });

  it('writes text that looks like an Excel character code so that Excel shows it as typed', () => {
    // Excel reads _x0041_ in a cell as A, decoding once; a literal one keeps its underscore coded.
    const cell = textCell('A1', 'Code _x0041_ & _x005F_ (test)', 0);
    const stored = /<t[^>]*>(.*)<\/t>/.exec(cell)![1]!;
    expect(stored).toBe('Code _x005F_x0041_ &amp; _x005F_x005F_ (test)');
    const excelShows = stored.replace(/&amp;/g, '&').replace(/_x([0-9A-Fa-f]{4})_/g, (_, code: string) => String.fromCharCode(parseInt(code, 16)));
    expect(excelShows).toBe('Code _x0041_ & _x005F_ (test)');
  });

  it('puts text holding $ signs into a sheet as written', () => {
    // String.replace reads $& and $' in replacement text as patterns.
    const cell = textCell('A3', "Audit $& revue $' (test)", 0);
    expect(setCell('<worksheet><sheetData><row r="1"/></sheetData></worksheet>', 'A3', cell)).toBe(`<worksheet><sheetData><row r="1"/><row r="3">${cell}</row></sheetData></worksheet>`);
    expect(setCell('<worksheet><sheetData/></worksheet>', 'A3', cell)).toBe(`<worksheet><sheetData><row r="3">${cell}</row></sheetData></worksheet>`);
  });
});
