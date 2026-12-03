// The bulk upload template, pre-filled for one person (decision 177, action A11 of the alignment
// meeting of 24 Nov 2026). Built from the offered template file itself, so its drop-down lists,
// notes, frozen headings and date formats stay as they are:
//   - the person's workstreams, deliverables, activities and milestones fill the first rows of
//     their sheets, with the ID, reform, parent and name cells locked and shaded: people update an
//     item without being able to change which item it is;
//   - every other cell, and every row below, stays open, and rows can be added at the bottom;
//   - a New_IDs sheet lists the next free IDs, so a new item is never given a made-up ID (rule B01
//     refuses a blank one in an upload);
//   - the README says how, and carries the "pre-filled" mark the upload reads: in such a file a
//     row left exactly as it was is not sent, so uploading it never confirms items nobody checked;
//   - the decision status list has In progress and On hold (decision 175).
//   - the stage list has the seven stages: Institutionalised, merged into stage 7, is left out
//     (decision 184).
// Hardened (3 Dec 2026), with no macros (an upload refuses a file with macros, rule F01):
//   - colours: yellow cells are for the person to fill in, grey cells are locked;
//   - every sheet is protected and the workbook's structure is locked, with a password nobody
//     holds, so sheets cannot be added, renamed, deleted or unhidden (the Baseline stays hidden);
//   - drop-downs are linked to the person's own lists: the deliverables and workstreams they
//     work on, and the free IDs for new items; every check has a prompt and an alert in the
//     person's language.
// Excel's protection stops slips and casual edits, not someone who edits the file's XML: the
// upload's checks and the approval by someone else stay the real safeguard. Pure: the route that
// serves it reads the data.
import { t, type Lang, type MessageKey } from '../../i18n';
import { readZip, writeZip } from './xlsx-zip';

export const PREFILLED_SHEETS = ['Workstreams', 'Deliverables', 'Activities', 'Milestones'] as const;
export type PrefilledSheet = (typeof PREFILLED_SHEETS)[number];

/** Columns that say which item a row is: locked in the pre-filled rows. */
export const LOCKED_COLUMNS: Record<PrefilledSheet, readonly string[]> = {
  Workstreams: ['workstream_id', 'reform_id', 'name'],
  Deliverables: ['deliverable_id', 'workstream_id', 'name'],
  Activities: ['activity_id', 'deliverable_id', 'name'],
  Milestones: ['milestone_id', 'reform_id', 'deliverable_id', 'name'],
};

const DATE_COLUMNS = new Set(['start_date', 'due_date', 'forecast_date', 'actual_date', 'planned_date']);

/** Stage codes the template files still list but the pathway no longer has (decision 184). */
export const RETIRED_STAGES: readonly string[] = ['institutionalised'];

/** The mark in README!A4 that the upload looks for (bulk/read.ts). */
export const PREFILLED_MARK = 'Pre-filled for';
export const NEW_IDS_SHEET = 'New_IDs';
/**
 * A hidden sheet with each pre-filled row as it was downloaded: its sheet, ID, version and values.
 * The upload compares rows with it, not with the database as it is by then, so a row left as it
 * was never undoes someone else's change, and an edited row carries the version it was based on
 * (approval refuses it if the item changed since, rule W10).
 */
export const BASELINE_SHEET = 'Baseline';
/** The key of a row's version in the pre-filled values (not a column). */
export const VERSION_KEY = '__version';

/** The ID column of each pre-filled sheet. */
export const ID_COLUMNS: Record<PrefilledSheet, string> = {
  Workstreams: 'workstream_id',
  Deliverables: 'deliverable_id',
  Activities: 'activity_id',
  Milestones: 'milestone_id',
};

export type PrefillValue = string | number | boolean | null;
export type PersonalTemplateInput = {
  template: Uint8Array;
  rows: Partial<Record<PrefilledSheet, Record<string, PrefillValue>[]>>;
  /** The next free IDs: per kind of item, and per reform where IDs carry the reform. */
  nextIds: { sheet: string; reform: string | null; ids: string[] }[];
  preparedFor: string;
  /** YYYY-MM-DD */
  preparedOn: string;
  /** The language of the prompts and alerts on the drop-downs and checks; the README has both. */
  lang?: Lang;
};

// The characters XML 1.0 allows (section 2.2): tab, line feed, carriage return and the rest of
// Unicode except lone surrogates, U+FFFE and U+FFFF. Anything else makes the sheet unreadable.
const allowedInXml = (ch: string) => {
  const code = ch.codePointAt(0)!;
  return code === 0x09 || code === 0x0a || code === 0x0d || (code >= 0x20 && code <= 0xd7ff) || (code >= 0xe000 && code <= 0xfffd) || code >= 0x10000;
};
export const esc = (s: string) =>
  [...s]
    .filter(allowedInXml)
    .join('')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const columnNumber = (letters: string) => [...letters].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);
const splitRef = (ref: string) => {
  const m = /^([A-Z]+)(\d+)$/.exec(ref);
  if (!m) throw new Error(`Bad cell reference ${ref}`);
  return { col: m[1]!, row: Number(m[2]) };
};

/** Excel's day number for a date (days since 30 Dec 1899). */
export function excelDate(iso: string): number {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number) as [number, number, number];
  return (Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 86_400_000;
}

/**
 * Text as Excel stores it: Excel reads _x0041_ in a cell as the character it codes (here A), so a
 * literal one is written with its underscore coded as _x005F_.
 */
const excelText = (s: string) => esc(s).replace(/_(x[0-9A-Fa-f]{4}_)/g, '_x005F_$1');
export const textCell = (ref: string, value: string, style: number) => `<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${excelText(value)}</t></is></c>`;
export const numberCell = (ref: string, value: number, style: number) => `<c r="${ref}" s="${style}"><v>${value}</v></c>`;
const emptyCell = (ref: string, style: number) => `<c r="${ref}" s="${style}"/>`;

/** Puts a cell into a sheet's XML, replacing the one there or adding it (and its row) in order. */
export function setCell(sheet: string, ref: string, cellXml: string): string {
  const { col, row } = splitRef(ref);
  const rowRe = new RegExp(`<row r="${row}"[^>]*?(?:/>|>([\\s\\S]*?)</row>)`);
  const found = rowRe.exec(sheet);
  if (!found) {
    // Add the row before the first row with a higher number, or at the end of sheetData.
    const rows = [...sheet.matchAll(/<row r="(\d+)"/g)];
    const next = rows.find((m) => Number(m[1]) > row);
    const rowXml = `<row r="${row}">${cellXml}</row>`;
    if (next) return sheet.slice(0, next.index) + rowXml + sheet.slice(next.index);
    // Replacer functions: a value holding $& or $' must go in as written.
    return sheet.replace('</sheetData>', () => `${rowXml}</sheetData>`).replace('<sheetData/>', () => `<sheetData>${rowXml}</sheetData>`);
  }
  const open = found[0].replace(/\/>$/, '>').replace(/>[\s\S]*$/, '>');
  const cells = [...(found[1] ?? '').matchAll(/<c r="([A-Z]+)\d+"[^>]*?(?:\/>|>[\s\S]*?<\/c>)/g)].map((m) => ({ col: m[1]!, xml: m[0] }));
  const kept = cells.filter((c) => c.col !== col);
  kept.push({ col, xml: cellXml });
  kept.sort((a, b) => columnNumber(a.col) - columnNumber(b.col));
  return sheet.slice(0, found.index) + `${open}${kept.map((c) => c.xml).join('')}</row>` + sheet.slice(found.index + found[0].length);
}

/** The headings of row 1, by column letter, in order. */
export function headings(sheet: string): { col: string; name: string }[] {
  const row = /<row r="1"[^>]*>([\s\S]*?)<\/row>/.exec(sheet)?.[1] ?? '';
  return [...row.matchAll(/<c r="([A-Z]+)1"[^>]*>[\s\S]*?<t[^>]*>([^<]*)<\/t>/g)].map((m) => ({ col: m[1]!, name: m[2]! }));
}

/** Where each sheet's XML is, by sheet name. */
export function sheetPaths(files: Map<string, Buffer>): Map<string, string> {
  const workbook = files.get('xl/workbook.xml')!.toString('utf8');
  const rels = files.get('xl/_rels/workbook.xml.rels')!.toString('utf8');
  const targets = new Map([...rels.matchAll(/<Relationship\b[^>]*?Id="([^"]+)"[^>]*?Target="([^"]+)"/g)].map((m) => [m[1]!, m[2]!.replace(/^\//, '')]));
  for (const m of rels.matchAll(/<Relationship\b[^>]*?Target="([^"]+)"[^>]*?Id="([^"]+)"/g)) targets.set(m[2]!, m[1]!.replace(/^\//, ''));
  const out = new Map<string, string>();
  for (const m of workbook.matchAll(/<sheet\b[^>]*?name="([^"]+)"[^>]*?r:id="([^"]+)"/g)) {
    const target = targets.get(m[2]!);
    if (target) out.set(m[1]!, target.startsWith('xl/') ? target : `xl/${target}`);
  }
  return out;
}

/** The workbook's colours: yellow to fill in, grey locked (shown in the key on the upload page). */
export const OPEN_FILL = 'FFFFF2CC';
export const LOCKED_FILL = 'FFD9D9D9';

type Styles = { open: number; openDate: number; locked: number };

/** Adds the styles the pre-filled file needs; returns their numbers. */
function addStyles(styles: string): { xml: string } & Styles {
  const fills = /<fills count="(\d+)">/.exec(styles);
  const borders = /<borders count="(\d+)">/.exec(styles);
  const xfs = /<cellXfs count="(\d+)">/.exec(styles);
  if (!fills || !borders || !xfs) throw new Error('The template has no fills, borders or cell formats');
  const yellow = Number(fills[1]);
  const grey = yellow + 1;
  // A filled cell hides Excel's grid, so filled cells get a light grid of their own.
  const border = Number(borders[1]);
  const first = Number(xfs[1]);
  const added = [
    // Open text and numbers, on yellow.
    `<xf numFmtId="0" fontId="0" fillId="${yellow}" borderId="${border}" xfId="0" applyFill="1" applyBorder="1" applyProtection="1"><protection locked="0"/></xf>`,
    // Open dates (the template's yyyy-mm-dd), on yellow.
    `<xf numFmtId="164" fontId="0" fillId="${yellow}" borderId="${border}" xfId="0" applyNumberFormat="1" applyFill="1" applyBorder="1" applyProtection="1"><protection locked="0"/></xf>`,
    // Locked, on grey, so people see at once what they cannot change.
    `<xf numFmtId="0" fontId="0" fillId="${grey}" borderId="${border}" xfId="0" applyFill="1" applyBorder="1" applyProtection="1"><protection locked="1"/></xf>`,
  ];
  const solid = (rgb: string) => `<fill><patternFill patternType="solid"><fgColor rgb="${rgb}"/><bgColor indexed="64"/></patternFill></fill>`;
  const side = (name: string) => `<${name} style="thin"><color rgb="FFBFBFBF"/></${name}>`;
  const xml = styles
    .replace(/<fills count="\d+">([\s\S]*?)<\/fills>/, (_m, inner: string) => `<fills count="${grey + 1}">${inner}${solid(OPEN_FILL)}${solid(LOCKED_FILL)}</fills>`)
    .replace(/<borders count="\d+">([\s\S]*?)<\/borders>/, (_m, inner: string) => `<borders count="${border + 1}">${inner}<border>${['left', 'right', 'top', 'bottom'].map(side).join('')}<diagonal/></border></borders>`)
    .replace(/<cellXfs count="\d+">([\s\S]*?)<\/cellXfs>/, (_m, inner: string) => `<cellXfs count="${first + added.length}">${inner}${added.join('')}</cellXfs>`);
  return { xml, open: first, openDate: first + 1, locked: first + 2 };
}

/**
 * The protection's password was made at random, hashed (SHA-512, as Excel does) and thrown away
 * on 3 Dec 2026: nobody holds it, so nobody can lift the protection in Excel. A fresh copy comes
 * from Bulk upload.
 */
const LOCK = { algorithm: 'SHA-512', hash: 'FZ0QjsaNcXIY3M7f8sAlJJVAPIuMNF/ljIfgPv/FQwVKxRM7AXYJ04MZYVzmdlj3FfoODBqhGtHoVsyWFXc4PQ==', salt: 'S8XLkQR9QWdY1Xzj85BqCA==', spin: 100000 };

/**
 * Every sheet: protected, with column widths and row heights free to change, and sorting and
 * filtering allowed. Cells, rows and columns cannot be formatted, inserted or deleted, so the
 * colours and the headings stay as they are.
 */
export const PROTECT = `<sheetProtection algorithmName="${LOCK.algorithm}" hashValue="${LOCK.hash}" saltValue="${LOCK.salt}" spinCount="${LOCK.spin}" sheet="1" objects="1" scenarios="1" formatColumns="0" formatRows="0" sort="0" autoFilter="0"/>`;
/** The workbook: no sheet added, removed, renamed, moved, hidden or shown. */
export const LOCK_WORKBOOK = `<workbookProtection workbookAlgorithmName="${LOCK.algorithm}" workbookHashValue="${LOCK.hash}" workbookSaltValue="${LOCK.salt}" workbookSpinCount="${LOCK.spin}" lockStructure="1"/>`;

/** Puts the sheet's protection in its place: straight after the cell data. */
const protect = (sheet: string) => sheet.replace(/<sheetProtection\b[^>]*\/>/, '').replace('</sheetData>', () => `</sheetData>${PROTECT}`);

/**
 * Prepares one data sheet: the person's rows on top, locked where they name the item; every other
 * cell under a heading open, on yellow; the rest of the sheet locked.
 */
function fillSheet(sheet: string, name: PrefilledSheet | null, rows: Record<string, PrefillValue>[], s: Styles): string {
  const heads = headings(sheet);
  const dateStyle = /<c r="[A-Z]+2" s="(\d+)"/.exec(sheet)?.[1];
  // Empty cells below stay open: columns default to the open style, and the template's date
  // cells keep their format but open.
  let xml = sheet.replace(/<col\b([^>]*?)\/>/g, (m, attrs: string) => (attrs.includes(' style=') ? m : `<col${attrs} style="${s.open}"/>`));
  if (dateStyle !== undefined) xml = xml.replace(new RegExp(`(<c r="[A-Z]+(?:[2-9]|\\d{2,})" )s="${dateStyle}"`, 'g'), `$1s="${s.openDate}"`);
  const locked = new Set(name ? LOCKED_COLUMNS[name] : []);
  rows.forEach((values, i) => {
    const r = i + 2;
    const cells = heads.map(({ col, name: column }) => {
      const ref = `${col}${r}`;
      const value = values[column];
      const isDate = DATE_COLUMNS.has(column);
      if (value === null || value === undefined || value === '') return emptyCell(ref, locked.has(column) ? s.locked : isDate ? s.openDate : s.open);
      if (isDate && typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value)) return numberCell(ref, excelDate(value), s.openDate);
      if (typeof value === 'number') return numberCell(ref, value, locked.has(column) ? s.locked : s.open);
      return textCell(ref, asCellText(value), locked.has(column) ? s.locked : s.open);
    });
    const rowXml = `<row r="${r}">${cells.join('')}</row>`;
    const existing = new RegExp(`<row r="${r}"[^>]*?(?:/>|>[\\s\\S]*?</row>)`);
    xml = existing.test(xml) ? xml.replace(existing, () => rowXml) : xml.replace('</sheetData>', () => `${rowXml}</sheetData>`);
  });
  return protect(xml);
}

/** The New_IDs sheet: what it is for, in both languages, then the next free IDs. */
function newIdsSheet(input: PersonalTemplateInput, headerStyle: number): string {
  const rows: string[] = [];
  const line = (r: number, a: string, b = '', c = '', style = 0) =>
    rows.push(`<row r="${r}">${[a, b, c].map((v, i) => (v ? textCell(`${'ABC'[i]}${r}`, v, style) : '')).join('')}</row>`);
  line(1, 'Next free IDs / Prochains identifiants libres');
  line(2, `For a new item, add a row at the bottom of its sheet and use one of these IDs. They were free on ${input.preparedOn}; if the preview shows a row as an update of someone else's item, take the next ID.`);
  line(3, `Pour un nouvel élément, ajoutez une ligne en bas de sa feuille et utilisez l'un de ces identifiants. Ils étaient libres le ${input.preparedOn} ; si l'aperçu montre la ligne comme une mise à jour d'un autre élément, prenez l'identifiant suivant.`);
  line(5, 'Sheet / Feuille', 'Reform / Réforme', 'Next IDs / Prochains identifiants', headerStyle);
  input.nextIds.forEach((n, i) => line(6 + i, n.sheet, n.reform ?? 'All / Toutes', n.ids.join(', ')));
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"/></sheetViews><cols><col min="1" max="1" width="22" customWidth="1"/><col min="2" max="2" width="18" customWidth="1"/><col min="3" max="3" width="70" customWidth="1"/></cols><sheetData>${rows.join('')}</sheetData>${PROTECT}</worksheet>`;
}

/** A value as the sheet shows it: yes and no as the template's list has them. */
function asCellText(value: PrefillValue): string {
  return typeof value === 'boolean' ? (value ? 'yes' : 'no') : String(value);
}

/** The hidden Baseline sheet: one row per pre-filled item, with its values as JSON. */
function baselineSheet(input: PersonalTemplateInput, headingsBySheet: Map<PrefilledSheet, string[]>): string {
  const rows: string[] = [`<row r="1">${textCell('A1', 'sheet', 0)}${textCell('B1', 'id', 0)}${textCell('C1', 'version', 0)}${textCell('D1', 'cells', 0)}</row>`];
  let r = 2;
  for (const sheet of PREFILLED_SHEETS) {
    const columns = headingsBySheet.get(sheet) ?? [];
    for (const values of input.rows[sheet] ?? []) {
      const id = values[ID_COLUMNS[sheet]];
      if (id === null || id === undefined) continue;
      const cells = Object.fromEntries(columns.filter((c) => values[c] !== null && values[c] !== undefined && values[c] !== '').map((c) => [c, typeof values[c] === 'boolean' ? asCellText(values[c]) : values[c]]));
      rows.push(`<row r="${r}">${textCell(`A${r}`, sheet, 0)}${textCell(`B${r}`, String(id), 0)}${textCell(`C${r}`, String(values[VERSION_KEY] ?? ''), 0)}${textCell(`D${r}`, JSON.stringify(cells), 0)}</row>`);
      r += 1;
    }
  }
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rows.join('')}</sheetData>${PROTECT}</worksheet>`;
}

const columnLetters = (n: number): string => (n <= 0 ? '' : columnLetters(Math.floor((n - 1) / 26)) + String.fromCharCode(65 + ((n - 1) % 26)));

type CheckText = { promptTitle: string; prompt: string; errorTitle: string; error: string };
const checkText = (lang: Lang, kind: 'list' | 'date' | 'whole' | 'parent' | 'new_id', params: Record<string, string> = {}): CheckText => {
  const key = (part: string) => t(lang, `bulk.workbook.${kind}_${part}` as MessageKey, params);
  return { promptTitle: key('title'), prompt: key('prompt'), errorTitle: key('error_title'), error: key('error') };
};
const checkAttrs = (text: CheckText) =>
  ` showInputMessage="1" showErrorMessage="1" promptTitle="${esc(text.promptTitle)}" prompt="${esc(text.prompt)}" errorTitle="${esc(text.errorTitle)}" error="${esc(text.error)}"`;

/** The template's own checks, each with a prompt and an alert in the person's language. */
function explainChecks(sheet: string, lang: Lang): string {
  return sheet.replace(/<dataValidation\b([^>]*)>([\s\S]*?)<\/dataValidation>/g, (whole, attrs: string, body: string) => {
    const type = /\btype="(\w+)"/.exec(attrs)?.[1];
    const min = /<formula1>([^<]*)<\/formula1>/.exec(body)?.[1] ?? '';
    const max = /<formula2>([^<]*)<\/formula2>/.exec(body)?.[1] ?? '';
    const text = type === 'list' ? checkText(lang, 'list') : type === 'date' ? checkText(lang, 'date') : type === 'whole' ? checkText(lang, 'whole', { min, max }) : null;
    if (!text) return whole;
    const kept = attrs.replace(/\s(?:showInputMessage|showErrorMessage|errorTitle|error|promptTitle|prompt|errorStyle)="[^"]*"/g, '');
    return `<dataValidation${kept}${checkAttrs(text)}>${body}</dataValidation>`;
  });
}

/** Adds a drop-down to a column of a sheet, for the rows the template has. */
function addListCheck(sheet: string, column: string, listName: string, text: CheckText, warning: boolean): string {
  const col = headings(sheet).find((h) => h.name === column)?.col;
  if (!col) return sheet;
  const last = /<dimension ref="[A-Z]+\d+:[A-Z]+(\d+)"/.exec(sheet)?.[1] ?? '2001';
  const check = `<dataValidation type="list"${warning ? ' errorStyle="warning"' : ''} allowBlank="1"${checkAttrs(text)} sqref="${col}2:${col}${last}"><formula1>${listName}</formula1></dataValidation>`;
  if (/<dataValidations\b/.test(sheet)) {
    return sheet.replace(/<dataValidations count="(\d+)">/, (_m, n: string) => `<dataValidations count="${Number(n) + 1}">`).replace('</dataValidations>', () => `${check}</dataValidations>`);
  }
  return sheet.replace(/<pageMargins\b/, (m) => `<dataValidations count="1">${check}</dataValidations>${m}`);
}

/** The person's own lists behind the new drop-downs: on the Lists sheet, each with a name. */
type OwnList = { name: string; heading: MessageKey; values: string[] };
function ownLists(input: PersonalTemplateInput): OwnList[] {
  const ids = (sheet: PrefilledSheet) => (input.rows[sheet] ?? []).map((r) => r[ID_COLUMNS[sheet]]).filter((v): v is string => typeof v === 'string' && v !== '');
  const free = (sheet: string) => input.nextIds.filter((n) => n.sheet === sheet).flatMap((n) => n.ids);
  const lists: OwnList[] = [
    { name: 'L_my_workstream_id', heading: 'bulk.workbook.lists_my_workstream_id', values: ids('Workstreams') },
    { name: 'L_my_deliverable_id', heading: 'bulk.workbook.lists_my_deliverable_id', values: ids('Deliverables') },
    { name: 'L_free_workstream_id', heading: 'bulk.workbook.lists_free_workstream_id', values: free('Workstreams') },
    { name: 'L_free_deliverable_id', heading: 'bulk.workbook.lists_free_deliverable_id', values: free('Deliverables') },
    { name: 'L_free_activity_id', heading: 'bulk.workbook.lists_free_activity_id', values: free('Activities') },
    { name: 'L_free_milestone_id', heading: 'bulk.workbook.lists_free_milestone_id', values: free('Milestones') },
  ];
  return lists.filter((l) => l.values.length > 0);
}

/**
 * Which column of which sheet each list is for. Both kinds only warn: a parent may be a workstream
 * or deliverable added further up the same file, and a new ID may be typed. The upload checks the
 * parent and the person's reforms (B03, B11) whatever Excel let through.
 */
const OWN_CHECKS: { sheet: PrefilledSheet; column: string; list: string; kind: 'parent' | 'new_id'; of?: PrefilledSheet }[] = [
  { sheet: 'Deliverables', column: 'workstream_id', list: 'L_my_workstream_id', kind: 'parent', of: 'Workstreams' },
  { sheet: 'Activities', column: 'deliverable_id', list: 'L_my_deliverable_id', kind: 'parent', of: 'Deliverables' },
  { sheet: 'Milestones', column: 'deliverable_id', list: 'L_my_deliverable_id', kind: 'parent', of: 'Deliverables' },
  { sheet: 'Workstreams', column: 'workstream_id', list: 'L_free_workstream_id', kind: 'new_id' },
  { sheet: 'Deliverables', column: 'deliverable_id', list: 'L_free_deliverable_id', kind: 'new_id' },
  { sheet: 'Activities', column: 'activity_id', list: 'L_free_activity_id', kind: 'new_id' },
  { sheet: 'Milestones', column: 'milestone_id', list: 'L_free_milestone_id', kind: 'new_id' },
];

/** Adds a sheet at the end of the workbook. */
export function addSheet(files: Map<string, Buffer>, name: string, xml: string, relId: string, hidden: boolean): void {
  const text = (path: string) => files.get(path)!.toString('utf8');
  const put = (path: string, content: string) => files.set(path, Buffer.from(content, 'utf8'));
  const workbook = text('xl/workbook.xml');
  const next = Math.max(...[...workbook.matchAll(/sheetId="(\d+)"/g)].map((m) => Number(m[1]))) + 1;
  const path = `xl/worksheets/sheet${next}.xml`;
  put(path, xml);
  put('xl/workbook.xml', workbook.replace('</sheets>', `<sheet xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" name="${name}" sheetId="${next}" state="${hidden ? 'hidden' : 'visible'}" r:id="${relId}"/></sheets>`));
  put('xl/_rels/workbook.xml.rels', text('xl/_rels/workbook.xml.rels').replace('</Relationships>', `<Relationship Id="${relId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="/${path}"/></Relationships>`));
  put('[Content_Types].xml', text('[Content_Types].xml').replace('</Types>', `<Override PartName="/${path}" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`));
}

export function buildPersonalTemplate(input: PersonalTemplateInput): Buffer {
  const files = readZip(input.template);
  const paths = sheetPaths(files);
  const text = (path: string) => files.get(path)!.toString('utf8');
  const put = (path: string, xml: string) => files.set(path, Buffer.from(xml, 'utf8'));

  const lang = input.lang ?? 'en';
  const styles = addStyles(text('xl/styles.xml'));
  put('xl/styles.xml', styles.xml);

  // Every data sheet: the person's rows on the four pre-filled ones, open yellow cells under the
  // headings, the rest locked; the template's checks explained in the person's language.
  const headingsBySheet = new Map<PrefilledSheet, string[]>();
  for (const [name, path] of paths) {
    if (name === 'README' || name === 'Lists') continue;
    const prefilled = (PREFILLED_SHEETS as readonly string[]).includes(name) ? (name as PrefilledSheet) : null;
    if (prefilled) headingsBySheet.set(prefilled, headings(text(path)).map((h) => h.name));
    put(path, explainChecks(fillSheet(text(path), prefilled, prefilled ? (input.rows[prefilled] ?? []) : [], styles), lang));
  }

  // README: the title, how IDs work in this file, and the mark the upload reads.
  const readme = paths.get('README');
  if (readme) {
    let xml = text(readme);
    xml = setCell(xml, 'A1', textCell('A1', 'GGP Component 1 Policy Reform Dashboard: bulk upload template, pre-filled', 1));
    xml = setCell(xml, 'A4', textCell('A4', PREFILLED_MARK, 0));
    xml = setCell(xml, 'B4', textCell('B4', `${input.preparedFor}, ${input.preparedOn}`, 0));
    xml = setCell(xml, 'A7', textCell('A7', '2. Your items are already listed. Their ID, reform, parent and name are locked (grey). Change what has changed; a row you leave exactly as it is is not sent. For a new item, add a row at the bottom with an ID from the New_IDs sheet.', 0));
    xml = setCell(xml, 'A15', textCell('A15', "2. Vos éléments sont déjà listés. L'identifiant, la réforme, l'élément parent et le nom sont verrouillés (en gris). Modifiez ce qui a changé ; une ligne laissée telle quelle n'est pas envoyée. Pour un nouvel élément, ajoutez une ligne en bas avec un identifiant de la feuille New_IDs.", 0));
    // The colours and the protection, in both languages, under each part.
    xml = setCell(xml, 'A12', textCell('A12', t('en', 'bulk.workbook.legend'), 0));
    xml = setCell(xml, 'A20', textCell('A20', t('fr', 'bulk.workbook.legend'), 0));
    put(readme, protect(xml));
  }

  // Decision statuses In progress and On hold (decision 175), in the list behind the drop-down.
  const lists = paths.get('Lists');
  const workbookXml = text('xl/workbook.xml');
  const statusRange = /<definedName name="L_decision_status">Lists!\$([A-Z]+)\$2:\$[A-Z]+\$(\d+)<\/definedName>/.exec(workbookXml);
  let workbook = workbookXml;
  if (lists && statusRange) {
    const col = statusRange[1]!;
    const last = Number(statusRange[2]);
    let xml = text(lists);
    const present = new Set([...xml.matchAll(new RegExp(`<c r="${col}\\d+"[^>]*><is><t>([^<]*)</t>`, 'g'))].map((m) => m[1]));
    let end = last;
    for (const code of ['in_progress', 'on_hold']) {
      if (present.has(code)) continue;
      end += 1;
      xml = setCell(xml, `${col}${end}`, `<c r="${col}${end}" t="inlineStr"><is><t>${code}</t></is></c>`);
    }
    put(lists, xml);
    workbook = workbook.replace(statusRange[0], `<definedName name="L_decision_status">Lists!$${col}$2:$${col}$${end}</definedName>`);
  }

  // The seven pathway stages (decision 184): the template files list eight, and the eighth,
  // institutionalised, is now part of implementation. The drop-down leaves it out.
  const stageRange = /<definedName name="L_pathway_stage">Lists!\$([A-Z]+)\$2:\$[A-Z]+\$(\d+)<\/definedName>/.exec(workbook);
  if (lists && stageRange) {
    const col = stageRange[1]!;
    const last = Number(stageRange[2]);
    const cellRe = (row: number) => new RegExp(`<c r="${col}${row}"[^>]*?(?:/>|>[\\s\\S]*?</c>)`);
    let xml = text(lists);
    const rows = Array.from({ length: last - 1 }, (_, i) => i + 2);
    // Only cells written as text in the cell itself, as the offered template has them; anything
    // else leaves the list as it is.
    const found = rows.map((row) => /<is><t[^>]*>([^<]*)<\/t><\/is>/.exec(cellRe(row).exec(xml)?.[0] ?? '')?.[1]);
    if (found.every((code) => code !== undefined) && found.some((code) => RETIRED_STAGES.includes(code!))) {
      const codes = found.filter((code) => !RETIRED_STAGES.includes(code!)) as string[];
      for (const row of rows) xml = xml.replace(cellRe(row), '');
      codes.forEach((code, i) => {
        xml = setCell(xml, `${col}${i + 2}`, `<c r="${col}${i + 2}" t="inlineStr"><is><t>${code}</t></is></c>`);
      });
      put(lists, xml);
      workbook = workbook.replace(stageRange[0], `<definedName name="L_pathway_stage">Lists!$${col}$2:$${col}$${codes.length + 1}</definedName>`);
    }
  }

  // The person's own lists, after the template's on the Lists sheet, and the drop-downs on them.
  if (lists) {
    let xml = text(lists);
    const used = Math.max(0, ...[...xml.matchAll(/<c r="([A-Z]+)\d+"/g)].map((m) => columnNumber(m[1]!)));
    const headerStyle = /<c r="A1" s="(\d+)"/.exec(xml)?.[1] ?? '0';
    const names: string[] = [];
    ownLists(input).forEach((list, i) => {
      const col = columnLetters(used + 1 + i);
      xml = setCell(xml, `${col}1`, textCell(`${col}1`, t(lang, list.heading), Number(headerStyle)));
      list.values.forEach((value, r) => {
        xml = setCell(xml, `${col}${r + 2}`, textCell(`${col}${r + 2}`, value, 0));
      });
      names.push(`<definedName name="${list.name}">Lists!$${col}$2:$${col}$${list.values.length + 1}</definedName>`);
      for (const check of OWN_CHECKS.filter((c) => c.list === list.name)) {
        const path = paths.get(check.sheet);
        if (!path) continue;
        const message = check.kind === 'parent' ? checkText(lang, 'parent', { sheet: check.of! }) : checkText(lang, 'new_id');
        put(path, addListCheck(text(path), check.column, list.name, message, true));
      }
    });
    // The used range grows to take the new columns, or readers that trust it miss them.
    const cells = [...xml.matchAll(/<c r="([A-Z]+)(\d+)"/g)];
    const lastCol = Math.max(1, ...cells.map((m) => columnNumber(m[1]!)));
    const lastRow = Math.max(1, ...cells.map((m) => Number(m[2])));
    xml = xml.replace(/<dimension ref="[^"]*"\s*\/>/, `<dimension ref="A1:${columnLetters(lastCol)}${lastRow}"/>`);
    if (names.length > 0) workbook = workbook.replace('</definedNames>', () => `${names.join('')}</definedNames>`);
    put(lists, protect(xml));
  }

  // The structure locked: no sheet added, removed, renamed or shown (the Baseline stays hidden).
  workbook = /<workbookProtection\b[^>]*\/>/.test(workbook)
    ? workbook.replace(/<workbookProtection\b[^>]*\/>/, LOCK_WORKBOOK)
    : workbook.replace(/(<workbookPr\b[^>]*\/>)/, (m) => `${m}${LOCK_WORKBOOK}`);
  put('xl/workbook.xml', workbook);
  // New_IDs and the hidden Baseline, last, so no other sheet moves.
  addSheet(files, NEW_IDS_SHEET, newIdsSheet(input, 3), 'rIdNewIds', false);
  addSheet(files, BASELINE_SHEET, baselineSheet(input, headingsBySheet), 'rIdBaseline', true);

  return writeZip(files);
}
