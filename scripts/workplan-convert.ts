// Converts a partner's work plan into a filled bulk upload file (decision 202), for administrators
// who prefer a terminal to the page (Bulk upload > Convert a work plan). Same result as the page.
//   npm run workplan:convert -- "<work plan>.xlsx"
//   npm run workplan:convert -- "<work plan>.xlsx" --deliverable DL-RA3-001 --lang fr --out upload.xlsx
// It reads the database in .env (ENV_FILE=.env.hosted for the live one) in a read-only
// transaction, writes the file next to the work plan unless --out says where, and prints the check
// sheet's summary. It reads everything the connection can see, so match the file against what
// the partner's reform lead can see before uploading. Nothing is written to the database: the
// file goes through Bulk upload, its checks and an approval like any other.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import manifest from '../templates/template_manifest.v1.json';
import { t, isLang, type MessageKey } from '../src/i18n';
import { kinshasaDay } from '../src/lib/time';
import { convertWorkplanFile, freeIds, visibleItems } from '../src/lib/workplan/pipeline';
import { connect, databaseUrl, loadEnv, ROOT } from './lib/db';

const fail = (message: string): never => {
  console.error(message);
  process.exit(1);
};

const args = process.argv.slice(2);
const option = (name: string): string | null => {
  const i = args.indexOf(name);
  if (i < 0) return null;
  const value = args[i + 1];
  if (value === undefined || value.startsWith('--')) fail(`${name} needs a value.`);
  args.splice(i, 2);
  return value!;
};
const deliverable = option('--deliverable');
const langOption = option('--lang') ?? 'en';
const out = option('--out');
const source = args[0];
if (!source || args.length > 1) fail('Usage: npm run workplan:convert -- "<work plan>.xlsx" [--deliverable DL-RA3-001] [--lang en|fr] [--out <file>.xlsx]');
if (!isLang(langOption)) fail('--lang is en or fr.');
const lang = langOption as 'en' | 'fr';

// Never over the partner's own file.
const target = out ? resolve(out) : null;
if (target !== null && target === resolve(source!)) fail('--out names the work plan itself. Choose another file name.');

let bytes: Uint8Array;
try {
  bytes = new Uint8Array(readFileSync(resolve(source!)));
} catch {
  fail(`Cannot read ${source}.`);
}
// The newest template version, as the page uses (see src/lib/workplan/index.ts).
const template = new Uint8Array(readFileSync(join(ROOT, `templates/Bulk_Upload_Template_v${manifest.version}.xlsx`)));

loadEnv();
const db = await connect(databaseUrl());
let items: Awaited<ReturnType<typeof visibleItems>>;
let ids: Awaited<ReturnType<typeof freeIds>>;
try {
  await db.query('begin transaction read only');
  items = await visibleItems(db);
  ids = await freeIds(db, items.reforms);
} finally {
  await db.query('rollback').catch(() => undefined);
  await db.end();
}
if (deliverable && !items.deliverables.some((d) => d.id === deliverable)) fail(`${deliverable} is not a live deliverable on this database.`);
const context = { ...items, ...ids, today: kinshasaDay(new Date().toISOString()), defaultDeliverableId: deliverable };

const result = convertWorkplanFile({ bytes: bytes!, fileName: source!.split(/[\\/]/).pop()!, context, template, lang });
if (!result.ok) {
  const key = { unreadable: 'workplan.error_unreadable', not_a_workplan: 'workplan.error_not_a_workplan', nothing_to_convert: 'workplan.error_nothing' }[result.error] as MessageKey;
  fail(t(lang, key));
} else {
  const written = target ?? join(dirname(resolve(source!)), result.fileName);
  if (written === resolve(source!)) fail('The file to write has the work plan\'s own name. Give another with --out.');
  writeFileSync(written, result.file);
  console.log(t(lang, 'workplan.report.summary', { ...result.counts }));
  for (const line of result.lines) {
    if (line.outcome === 'skipped') continue;
    const outcome = t(lang, `workplan.report.outcome.${line.outcome}`);
    const checks = line.issues.length;
    console.log(`  ${String(line.row).padStart(4)}  ${(line.id ?? '').padEnd(12)} ${outcome}: ${line.name}${checks ? `  (${t(lang, 'workplan.report.col_check')}: ${checks})` : ''}`);
  }
  // Rows not converted, as ranges: 22-40, 45.
  const skipped = result.lines.filter((l) => l.outcome === 'skipped').map((l) => l.row);
  const ranges: string[] = [];
  for (let i = 0; i < skipped.length; i += 1) {
    let j = i;
    while (j + 1 < skipped.length && skipped[j + 1] === skipped[j]! + 1) j += 1;
    ranges.push(j > i ? `${skipped[i]}-${skipped[j]}` : `${skipped[i]}`);
    i = j;
  }
  if (ranges.length > 0) console.log(`  ${t(lang, 'workplan.report.outcome.skipped')}: ${ranges.join(', ')}`);
  console.log(`\n${written}`);
}
