// Builds the walkthrough guide: guide.html beside the screenshots, and the PDF from it.
// GUIDE_LANG=fr builds the French edition: guide-fr.html and its PDF, from content-fr.ts and shots-fr.
//   npx tsx docs/manuals/walkthrough/tools/build.ts
// It stops if any page's content does not fit its page.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { pages as pagesEn } from './content';
import { pages as pagesFr } from './content-fr';
import { AUTHOR, CSS, DATE, GOV_LOCKUP, GOV_STRIP, RUN_EMBLEM, RUNNING_TITLE, SHOTS_DIR, VERSION, WORDS } from './layout';
import { HERE, LANG } from './lib';

const OUT = join(HERE, '..');
const PDF = LANG === 'fr' ? 'GGP_Tableau_de_bord_Guide_utilisateur_FR.pdf' : 'GGP_Dashboard_User_Guide.pdf';
const HTML = LANG === 'fr' ? 'guide-fr.html' : 'guide.html';
const content = LANG === 'fr' ? pagesFr() : pagesEn();
const FIRST = 3; // the cover is page 1 and the contents page 2

const run = (where: string) => `<div class="run">${RUN_EMBLEM}<span class="title">${RUNNING_TITLE}</span><span class="where">${where}</span><span class="pill">${LANG === 'fr' ? 'GGP Composante 1' : 'GGP Component 1'}</span></div>`;
const foot = (n: number) => `<div class="foot"><span>${WORDS.footer} · Version ${VERSION} · ${DATE}</span><span>${n}</span></div>${GOV_STRIP}`;

const cover = `<section class="page cover">
  <div class="top">${GOV_LOCKUP}<span class="pill">${LANG === 'fr' ? 'GGP Composante 1' : 'GGP Component 1'}</span></div>
  <p class="running">${RUNNING_TITLE}</p>
  <p class="kicker">${WORDS.coverKicker}</p>
  <h1>${WORDS.coverTitle}</h1>
  <p class="sub">${WORDS.coverSub}</p>
  <p class="meta">${WORDS.coverMeta.replace('{version}', VERSION).replace('{date}', DATE)}</p>
  <div class="card">${WORDS.coverCard}</div>
  <figure><div class="frame"><img src="${SHOTS_DIR}/00-cover.jpg" alt="${WORDS.coverAlt}"></div></figure>
  <p class="by">${AUTHOR} &nbsp;|&nbsp; ${DATE}</p>
  ${GOV_STRIP}
</section>`;

const parts: { part: string; items: { title: string; n: number }[] }[] = [];
content.forEach((page, i) => {
  const last = parts[parts.length - 1];
  const item = { title: page.title, n: FIRST + i };
  if (last && last.part === page.part) last.items.push(item);
  else parts.push({ part: page.part, items: [item] });
});
const half = Math.ceil(parts.reduce((sum, part) => sum + part.items.length + 1.6, 0) / 2);
let count = 0;
const columns: string[][] = [[], []];
for (const part of parts) {
  const column = count < half ? 0 : 1;
  count += part.items.length + 1.6;
  columns[column]!.push(`<li class="part">${part.part}</li>${part.items.map((item) => `<li><span>${item.title}</span><span class="fill"></span><span class="n">${item.n}</span></li>`).join('')}`);
}
const contents = `<section class="page">${run(WORDS.contentsKicker)}<div class="body"><p class="kicker">${WORDS.contentsKicker}</p><h1>${WORDS.contentsTitle}</h1>
  <div class="cols"><ul class="toc">${columns[0]!.join('')}</ul><ul class="toc">${columns[1]!.join('')}</ul></div></div>${foot(2)}</section>`;

const body = content
  .map((page, i) => `<section class="page" data-title="${page.title.replaceAll('"', '&quot;')}">${run(page.part)}<div class="body"><p class="kicker">${page.part}</p><h1>${page.title}</h1>${page.blocks.join('\n')}</div>${foot(FIRST + i)}</section>`)
  .join('\n');

const html = `<!doctype html>
<html lang="${LANG}">
<head>
<meta charset="utf-8">
<title>${WORDS.title}</title>
<style>${CSS}</style>
</head>
<body>
${cover}
${contents}
${body}
</body>
</html>
`;
writeFileSync(join(OUT, HTML), html);

const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto(pathToFileURL(join(OUT, HTML)).href, { waitUntil: 'load' });
const report = await page.evaluate(() =>
  [...document.querySelectorAll('.page')].map((section, i) => {
    const box = section.querySelector('.body');
    const broken = [...section.querySelectorAll('img')].filter((img) => !(img as HTMLImageElement).naturalWidth).map((img) => img.getAttribute('src'));
    if (!box) return { n: i + 1, title: 'cover', over: section.scrollHeight - section.clientHeight, spare: 0, broken };
    const last = box.lastElementChild as HTMLElement | null;
    const used = last ? last.offsetTop + last.offsetHeight : 0;
    return { n: i + 1, title: section.getAttribute('data-title') ?? 'contents', over: box.scrollHeight - box.clientHeight, spare: Math.round(box.clientHeight - used), broken };
  }),
);
await page.pdf({ path: join(OUT, PDF), width: '210mm', height: '297mm', printBackground: true, margin: { top: '0', right: '0', bottom: '0', left: '0' } });
await browser.close();

for (const row of report) console.log(`${String(row.n).padStart(2)}  ${row.over > 1 ? `OVER by ${row.over}px` : `spare ${String(row.spare).padStart(4)}px`}  ${row.title}${row.broken.length ? `  MISSING ${row.broken.join(', ')}` : ''}`);
const bad = report.filter((row) => row.over > 1 || row.broken.length);
console.log(`${report.length} pages -> ${PDF}`);
if (bad.length) {
  console.error(`${bad.length} page(s) need attention.`);
  process.exitCode = 1;
}
