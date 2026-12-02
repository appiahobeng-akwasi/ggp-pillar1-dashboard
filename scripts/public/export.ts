// Builds the open-source copy of the dashboard (decision 95). Stays in the private repository.
//   npx tsx scripts/public/export.ts [--out ~/ggp-public-export] [--copyright "Holder name"]
//
// It copies the tracked files minus everything programme-only, swaps the real seed for the
// fictional demo seed, replaces people's names, partner names and hosting IDs, adds the public
// README, licence, security policy and guides, then scans every file. If any wording from the
// real seed, a name, an ID or anything that looks like a secret is left, it stops and lists it.
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import * as XLSX from 'xlsx';
import { ROOT } from '../lib/db';
import { buildDemoSeed } from './demo-seed';
import { applyReplacements, IDENTITY, isExcluded, leakPhrases, scanText, TEXT_FILE, type Finding } from './rules';

const { values } = parseArgs({ options: { out: { type: 'string', default: '~/ggp-public-export' }, copyright: { type: 'string' } } });
// Build outside a synced folder (iCloud keeps conflict copies such as "env.d 2.ts" when a folder is
// deleted and rebuilt quickly), for example: --out ~/ggp-public-export
const OUT = resolve(values.out!.replace(/^~(?=\/)/, homedir()));
const HOLDER_PLACEHOLDER = '[COPYRIGHT HOLDER: confirm before publishing]';
const holder = values.copyright?.trim() || HOLDER_PLACEHOLDER;
const REAL_SEED = 'db/seed/0100_seed_from_source_workbooks.sql';
const DEMO_SEED = 'db/seed/0100_demo_seed.sql';

if (OUT === ROOT || ROOT.startsWith(OUT + '/') || OUT.startsWith(ROOT + '/')) throw new Error('Build the public copy in a folder outside this project, for example --out ~/ggp-public-export.');
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });

// 1. The demo seed, and the wording it replaced.
const demo = buildDemoSeed(readFileSync(join(ROOT, REAL_SEED), 'utf8'));
const seedReplacements: [string | RegExp, string][] = [...demo.mapping.entries()]
  .filter(([from]) => from.length >= 8 || /^[A-Z]{3,}$/.test(from))
  .sort((a, b) => b[0].length - a[0].length)
  .map(([from, to]) => [/^[A-Z]{3,}$/.test(from) ? new RegExp(`\\b${from}\\b`, 'g') : from, to]);

// 2. Copy the tracked files, minus programme-only ones, with names and IDs replaced.
const tracked = execFileSync('git', ['ls-files', '-z'], { cwd: ROOT, encoding: 'utf8' }).split('\0').filter(Boolean);
let copied = 0;
for (const file of tracked) {
  if (isExcluded(file) || !existsSync(join(ROOT, file))) continue;
  const target = join(OUT, file);
  mkdirSync(dirname(target), { recursive: true });
  if (TEXT_FILE.test(file)) {
    let text = readFileSync(join(ROOT, file), 'utf8');
    text = applyReplacements(text, IDENTITY);
    // Tests and docs quote seed wording; code never should (the scan checks it).
    if (/^(tests|docs)\//.test(file)) text = applyReplacements(text, seedReplacements);
    writeFileSync(target, text);
  } else {
    cpSync(join(ROOT, file), target);
  }
  copied += 1;
}

// 3. The demo seed, the public-only files, the licence, demo mode on by default.
mkdirSync(dirname(join(OUT, DEMO_SEED)), { recursive: true });
writeFileSync(join(OUT, DEMO_SEED), demo.sql);
const overlay = join(ROOT, 'scripts', 'public', 'overlay');
cpSync(overlay, OUT, { recursive: true });
writeFileSync(join(OUT, 'LICENSE'), mitLicence(holder));
const envExample = join(OUT, '.env.example');
writeFileSync(
  envExample,
  readFileSync(envExample, 'utf8').replace(/\n*$/, '\n') +
    '\n# The data in db/seed is fictional demo data. Every page says so while this is true.\n# Set it to false once you load your own data (docs/ADOPTING.md).\nDEMO_DATA=true\n' +
    '\n# This copy is open source: the footer and the About page say so, with the MIT licence.\nSOURCE_CODE_PUBLIC=true\n',
);

// 4. Scan everything that will be published.
const phrases = leakPhrases(demo.leaks);
const findings: Finding[] = [];
for (const file of walk(OUT)) {
  const rel = relative(OUT, file);
  if (isExcluded(rel) && !existsSync(join(overlay, rel))) findings.push({ file: rel, term: 'file should not be published' });
  if (/\.xlsx$/.test(rel)) {
    const wb = XLSX.read(readFileSync(file));
    const text = wb.SheetNames.map((n) => XLSX.utils.sheet_to_csv(wb.Sheets[n]!)).join('\n');
    findings.push(...scanText(rel, text, demo.leaks, phrases));
  } else if (TEXT_FILE.test(rel) || /^(LICENSE|\.[a-z]+rc|\.editorconfig|\.gitignore|\.nvmrc)$/.test(rel)) {
    findings.push(...scanText(rel, readFileSync(file, 'utf8'), demo.leaks, phrases));
  } else {
    findings.push({ file: rel, term: 'binary file not checked: remove it or add a check' });
  }
}

console.log(`Copied ${copied} files to ${OUT}, with the fictional demo seed (${demo.mapping.size} values replaced).`);
if (holder === HOLDER_PLACEHOLDER) console.log('LICENSE names no copyright holder yet: run again with --copyright "…" once the owner is confirmed.');
if (findings.length > 0) {
  console.error(`\nNot ready to publish: ${findings.length} problem(s).`);
  for (const f of findings.slice(0, 80)) console.error(`  ${f.file}: ${f.term}`);
  process.exit(1);
}
console.log('Scan: no source-data wording, names, hosting IDs or secrets found.');

function* walk(dir: string): Generator<string> {
  for (const name of readdirSync(dir)) {
    if (name === '.git' || name === 'node_modules') continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) yield* walk(full);
    else yield full;
  }
}

function mitLicence(who: string): string {
  return `MIT License

Copyright (c) 2026 ${who}

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
`;
}
