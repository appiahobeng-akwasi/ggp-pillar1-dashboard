// Builds the walkthrough guide: guide.html beside the screenshots, and the PDF from it.
//   npx tsx docs/manuals/walkthrough/tools/build.ts
// It stops if any page's content does not fit its page.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { pages } from './content';
import { AUTHOR, CSS, DATE, RUNNING_TITLE, VERSION } from './layout';
import { HERE } from './lib';

const OUT = join(HERE, '..');
const PDF = 'GGP_Dashboard_User_Guide.pdf';
const content = pages();
const FIRST = 3; // the cover is page 1 and the contents page 2

const run = (where: string) => `<div class="run"><span class="dot"></span><span class="title">${RUNNING_TITLE}</span><span class="where">${where}</span><span class="pill">GGP Pillar 1</span></div>`;
const foot = (n: number) => `<div class="foot"><span>User guide · Version ${VERSION} · ${DATE}</span><span>${n}</span></div>`;

const cover = `<section class="page cover">
  <div class="top"><span>${RUNNING_TITLE}</span><span class="pill">GGP Pillar 1</span></div>
  <p class="kicker">User guide · Step-by-step walkthrough</p>
  <h1>GGP Pillar 1 Policy Reform Dashboard</h1>
  <p class="sub">Every screen, every task, with the real pages annotated</p>
  <p class="meta">Democratic Republic of the Congo · Green Growth Programme · Pillar 1 · Version ${VERSION} · ${DATE}<br>Audience: contributors, reform leads, the Secretariat, MERL officers, programme leadership and government counterparts. Language: English.</p>
  <div class="card">The dashboard supports programme implementation and review. It is not a policy authority, an official source of legal advice, or a substitute for agreed governance decisions.</div>
  <figure><div class="frame"><img src="shots/00-cover.jpg" alt="The Executive view of the dashboard"></div></figure>
  <p class="by">${AUTHOR} &nbsp;|&nbsp; ${DATE}</p>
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
const contents = `<section class="page">${run('Contents')}<div class="body"><p class="kicker">Contents</p><h1>What is in this guide</h1>
  <div class="cols"><ul class="toc">${columns[0]!.join('')}</ul><ul class="toc">${columns[1]!.join('')}</ul></div></div>${foot(2)}</section>`;

const body = content
  .map((page, i) => `<section class="page" data-title="${page.title.replaceAll('"', '&quot;')}">${run(page.part)}<div class="body"><p class="kicker">${page.part}</p><h1>${page.title}</h1>${page.blocks.join('\n')}</div>${foot(FIRST + i)}</section>`)
  .join('\n');

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>GGP Pillar 1 Policy Reform Dashboard: user guide</title>
<style>${CSS}</style>
</head>
<body>
${cover}
${contents}
${body}
</body>
</html>
`;
writeFileSync(join(OUT, 'guide.html'), html);

const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto(pathToFileURL(join(OUT, 'guide.html')).href, { waitUntil: 'load' });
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
