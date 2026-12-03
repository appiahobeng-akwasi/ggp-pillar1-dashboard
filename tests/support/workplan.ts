// A made-up work plan in the programme's template layout (decision 202): the Calendrier sheet
// with its title, the template's sample note, the summary line, the headings in row 7 (columns B
// to K) and data from row 8; and a Paramètres sheet. Every value is invented for tests. Dates are
// written as Excel stores them (serial numbers with a date format) unless given as text.
import * as XLSX from 'xlsx';

export const WORKPLAN_HEADINGS = ['N°', 'Axe', 'Activité', 'Livrable', 'Responsable', 'Début', 'Fin', 'Avancement', 'Statut (auto)', 'Observations'] as const;

export type FixtureRow = {
  number?: number | string;
  axis?: string;
  activity?: string;
  deliverable?: string;
  responsible?: string;
  /** YYYY-MM-DD is written as an Excel date; anything else as text. */
  start?: string;
  end?: string;
  progress?: number | string;
  notes?: string;
};

/** The sample rows used across the tests and the end-to-end check. */
export const SAMPLE_ROWS: FixtureRow[] = [
  { number: 1, axis: 'Workstream 1 - Test', activity: 'Revue documentaire (test)', deliverable: 'DL-RA3-001', responsible: 'Personne Test', start: '2026-11-01', end: '2027-01-31', progress: 0.5, notes: 'Note de test' },
  { number: 2, axis: 'Workstream 1 - Test', activity: 'Priorisation des normes (test)', deliverable: 'Fisheries and aquaculture norms and standards package', responsible: 'Personne Test', start: '2026-11-01', end: '2027-01-31', progress: 0 },
  { number: 3, axis: 'Workstream 1 - Test', activity: 'Atelier de validation (test)', responsible: 'Comité de pilotage', start: '2027-02-15', end: '2027-02-15', progress: 0 },
  { number: 4, axis: 'Workstream 1 - Test', responsible: 'Personne Test', start: '2026-11-30', end: '2027-01-15', progress: 0 },
  { number: 5, axis: 'Workstream 1 - Test', activity: 'Livrable inconnu (test)', deliverable: 'DL-RA9-999', start: '2026-12-01', end: '2027-03-31' },
  { number: 6, axis: 'Workstream 1 - Test', activity: 'Activité terminée (test)', deliverable: 'DL-RA3-001', start: '2026-10-01', end: '2026-10-31', progress: 1 },
  { number: 7, axis: 'Workstream 1 - Test', activity: 'Dates inversées (test)', deliverable: 'DL-RA3-001', start: '2027-03-31', end: '2027-01-31' },
  { number: 8, axis: 'Workstream 1 - Test', activity: 'Dates en texte (test)', deliverable: 'DL-RA3-001', start: '15/03/2027', end: 'bientôt', progress: '80 %' },
  { number: 9, axis: 'Workstream 1 - Test', activity: 'Responsable par e-mail (test)', deliverable: 'DL-RA3-001', responsible: 'personne.test@example.org', start: '2026-12-01', end: '2027-02-28', progress: 0.25 },
  { number: 10, axis: 'Workstream 1 - Test', activity: 'Draft priority fisheries standards package', deliverable: 'DL-RA3-001', start: '2026-10-01', end: '2026-12-31', progress: 0.6 },
];

const toExcelDate = (iso: string) => (Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10))) - Date.UTC(1899, 11, 30)) / 86_400_000;

function dateCell(value: string | undefined): XLSX.CellObject | undefined {
  if (value === undefined) return undefined;
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? { t: 'n', v: toExcelDate(value), z: 'dd/mm/yyyy' } : { t: 's', v: value };
}

/** A work plan workbook. `sampleNote: false` takes away the template's sample-data note. */
export function workplanWorkbook(rows: FixtureRow[] = SAMPLE_ROWS, options: { sampleNote?: boolean; headings?: readonly string[] } = {}): Buffer {
  const sheet: XLSX.WorkSheet = {};
  const put = (ref: string, cell: XLSX.CellObject | undefined) => {
    if (cell) sheet[ref] = cell;
  };
  put('B1', { t: 's', v: 'CALENDRIER DU PROJET' });
  if (options.sampleNote !== false) put('B2', { t: 's', v: 'MODÈLE — données fictives à remplacer.   Remplissez les cellules blanches.' });
  put('B4', { t: 's', v: 'PÉRIODE DU PROJET' });
  put('F4', { t: 's', v: 'ACTIVITÉS' });
  (options.headings ?? WORKPLAN_HEADINGS).forEach((heading, i) => put(XLSX.utils.encode_cell({ r: 6, c: 1 + i }), { t: 's', v: heading }));
  rows.forEach((row, i) => {
    const r = 7 + i;
    const at = (c: number) => XLSX.utils.encode_cell({ r, c });
    if (row.number !== undefined) put(at(1), typeof row.number === 'number' ? { t: 'n', v: row.number } : { t: 's', v: row.number });
    if (row.axis !== undefined) put(at(2), { t: 's', v: row.axis });
    if (row.activity !== undefined) put(at(3), { t: 's', v: row.activity });
    if (row.deliverable !== undefined) put(at(4), { t: 's', v: row.deliverable });
    if (row.responsible !== undefined) put(at(5), { t: 's', v: row.responsible });
    put(at(6), dateCell(row.start));
    put(at(7), dateCell(row.end));
    if (row.progress !== undefined) put(at(8), typeof row.progress === 'number' ? { t: 'n', v: row.progress, z: '0%' } : { t: 's', v: row.progress });
    // The template's status column is a formula; a reader must ignore it.
    put(at(9), { t: 's', v: 'En cours', f: 'IF(N(I8)>=1,"Terminé","En cours")' });
    if (row.notes !== undefined) put(at(10), { t: 's', v: row.notes });
  });
  sheet['!ref'] = `A1:K${Math.max(8, 7 + rows.length)}`;
  sheet['!merges'] = [XLSX.utils.decode_range('B1:K1'), XLSX.utils.decode_range('B2:K2')];

  const params = XLSX.utils.aoa_to_sheet([
    [null, 'PARAMÈTRES DU PROJET'],
    [],
    [],
    [null, 'Période du projet'],
    [null, 'Date de début du projet', { t: 'n', v: toExcelDate('2026-10-01'), z: 'dd/mm/yyyy' }],
    [null, 'Durée (mois)', 12],
  ]);
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, 'Calendrier');
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([['GANTT DU PROJET']]), 'Gantt');
  XLSX.utils.book_append_sheet(book, params, 'Paramètres');
  return XLSX.write(book, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}
