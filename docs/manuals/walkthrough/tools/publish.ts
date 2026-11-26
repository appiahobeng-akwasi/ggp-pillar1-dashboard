// Puts the built guides where the dashboard offers them (decision 174): copies both PDFs to
// public/guides/ under the names the User guide page and the tour link to, and records the
// edition date and file sizes in src/lib/guide-edition.json. Run after building both editions:
//   npx tsx docs/manuals/walkthrough/tools/build.ts
//   GUIDE_LANG=fr npx tsx docs/manuals/walkthrough/tools/build.ts
//   npx tsx docs/manuals/walkthrough/tools/publish.ts
import { copyFileSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { GUIDE_FILES } from '../../../../src/lib/tour';
import { HERE } from './lib';

const ROOT = join(HERE, '..', '..', '..', '..');
const BUILT = { en: 'GGP_Dashboard_User_Guide.pdf', fr: 'GGP_Tableau_de_bord_Guide_utilisateur_FR.pdf' } as const;
const date = process.argv[2] ?? new Date(Date.now() + 3_600_000).toISOString().slice(0, 10); // Kinshasa today

mkdirSync(join(ROOT, 'public', 'guides'), { recursive: true });
const sizes = {} as Record<'en' | 'fr', number>;
for (const lang of ['en', 'fr'] as const) {
  const target = join(ROOT, 'public', GUIDE_FILES[lang]);
  copyFileSync(join(HERE, '..', BUILT[lang]), target);
  sizes[lang] = statSync(target).size;
  console.log(`${GUIDE_FILES[lang]}: ${(sizes[lang] / 1_048_576).toFixed(1)} MB`);
}
writeFileSync(join(ROOT, 'src', 'lib', 'guide-edition.json'), `${JSON.stringify({ date, ...sizes })}\n`);
console.log(`Edition of ${date} recorded in src/lib/guide-edition.json`);
