// The look of the walkthrough guide: the government-blue pages, pale blue tables and running header
// of the dashboard's house style (decision 183; it was the green of the programme's other handbooks in deliverables/user and deliverables/technical), plus the pieces a
// walkthrough needs: framed screenshots, numbered legends, steps and notes.

import { LANG } from './lib';

export const VERSION = '1.2';
export const AUTHOR = 'Akwasi Appiah Obeng';

/** The words of the guide's own pages (cover, captions, footer), in its language. */
export const WORDS = {
  en: {
    date: '30 November 2026',
    runningTitle: 'Policy Reform Dashboard: User Guide',
    figure: 'Figure',
    who: 'Who can do this:',
    step: 'STEP',
    footer: 'User guide',
    contentsKicker: 'Contents',
    contentsTitle: 'What is in this guide',
    coverKicker: 'User guide · Step-by-step walkthrough',
    coverTitle: 'GGP Component 1 Policy Reform Dashboard',
    coverSub: 'Every screen, every task, with the real pages annotated',
    coverMeta: 'Democratic Republic of the Congo · Green Growth Programme · Component 1 · Version {version} · {date}<br>Audience: contributors, reform leads, the Secretariat, MERL officers, programme leadership and government counterparts. Language: English.',
    coverCard: 'The dashboard supports programme implementation and review. It is not a policy authority, an official source of legal advice, or a substitute for agreed governance decisions.',
    coverAlt: 'The Executive view of the dashboard',
    title: 'GGP Component 1 Policy Reform Dashboard: user guide',
  },
  fr: {
    date: '30 novembre 2026',
    runningTitle: 'Tableau de bord des réformes : Guide de l’utilisateur',
    figure: 'Figure',
    who: 'Qui peut le faire :',
    step: 'ÉTAPE',
    footer: 'Guide de l’utilisateur',
    contentsKicker: 'Sommaire',
    contentsTitle: 'Ce que contient ce guide',
    coverKicker: 'Guide de l’utilisateur · Parcours pas à pas',
    coverTitle: 'Tableau de bord des réformes de la Composante 1 (GGP)',
    coverSub: 'Chaque écran, chaque tâche, avec les vraies pages annotées',
    coverMeta: 'République démocratique du Congo · Programme de croissance verte · Composante 1 · Version {version} · {date}<br>Public : points focaux, responsables de réforme, Secrétariat, chargés de suivi-évaluation, direction du programme et partie gouvernementale. Langue : français (usage de la RDC).',
    coverCard: "Le tableau de bord appuie la mise en œuvre et la revue du programme. Ce n'est ni une autorité en matière de politiques, ni une source officielle de conseil juridique, ni un substitut aux décisions de gouvernance convenues.",
    coverAlt: 'La vue Synthèse du tableau de bord',
    title: 'Tableau de bord des réformes de la Composante 1 : guide de l’utilisateur',
  },
}[LANG];
export const DATE = WORDS.date;
export const RUNNING_TITLE = WORDS.runningTitle;
/** Where the screenshots of this edition are, beside the page. */
export const SHOTS_DIR = LANG === 'fr' ? 'shots-fr' : 'shots';

export const CSS = `
@page { size: 210mm 297mm; margin: 0; }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; background: #174899; }
body { font: 9.4pt/1.5 Arial, Helvetica, sans-serif; color: #eef3fb; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.page { width: 210mm; height: 297mm; position: relative; overflow: hidden; background: #174899; page-break-after: always; break-after: page; }
.run { position: absolute; left: 18mm; right: 18mm; top: 11mm; display: flex; align-items: center; gap: 3mm; font-size: 7.8pt; padding-bottom: 3mm; border-bottom: .3mm solid #7d9fd6; }
.run .dot { width: 5.6mm; height: 5.6mm; border-radius: 50%; background: #e6edf8; flex: none; }
.run .title { flex: 1; color: #fff; }
.run .where { color: #c5d5ef; }
.pill { background: #e6edf8; color: #0f2d63; font-weight: 700; font-size: 7.6pt; border-radius: 99px; padding: 1.3mm 4.2mm; white-space: nowrap; }
.body { position: absolute; left: 18mm; right: 18mm; top: 27mm; bottom: 15mm; overflow: hidden; }
.foot { position: absolute; left: 18mm; right: 18mm; bottom: 6.5mm; display: flex; justify-content: space-between; font-size: 7.4pt; color: #c5d5ef; }
.kicker { font-size: 7.4pt; letter-spacing: .14em; text-transform: uppercase; color: #c5d5ef; margin: 0 0 1.4mm; }
h1 { font-weight: 400; font-size: 19pt; line-height: 1.2; color: #fff; margin: 0; padding-bottom: 2.6mm; border-bottom: .3mm solid #7d9fd6; margin-bottom: 3.6mm; }
h2 { font-size: 11pt; line-height: 1.3; color: #fff; font-weight: 700; margin: 3.4mm 0 1.4mm; }
h2:first-child { margin-top: 0; }
p { margin: 0 0 2.2mm; }
.lead { font-size: 10.2pt; color: #fff; }
b { color: #fff; }
a { color: inherit; }
.who { display: flex; flex-wrap: wrap; gap: 1.6mm; align-items: center; font-size: 7.8pt; margin: 0 0 3.2mm; color: #c5d5ef; }
.who .tag { background: #2457a8; color: #eef3fb; border-radius: 99px; padding: .7mm 2.8mm; }
figure { margin: 0 auto 2.8mm; }
.frame { background: #fff; border-radius: 2.2mm; overflow: hidden; border: .25mm solid #0f2d63; box-shadow: 0 1.2mm 4mm rgba(0, 0, 0, .3); }
.frame img { display: block; width: 100%; height: auto; }
figcaption { font-size: 7.6pt; color: #c5d5ef; margin-top: 1.5mm; }
.row { display: flex; gap: 4mm; align-items: flex-start; margin-bottom: 2.8mm; }
.row > * { flex: 1; min-width: 0; margin-bottom: 0; }
.legend { display: grid; grid-template-columns: 1fr 1fr; gap: 1.5mm 6mm; margin: 0 0 3mm; padding: 0; list-style: none; }
.legend.one { grid-template-columns: 1fr; }
.legend li { display: grid; grid-template-columns: 5.6mm 1fr; gap: 2mm; font-size: 8.7pt; line-height: 1.42; }
.num { display: inline-block; width: 5.2mm; height: 5.2mm; border-radius: 50%; background: #f2600c; color: #fff; font: 700 7.6pt/5.2mm Arial, Helvetica, sans-serif; text-align: center; box-shadow: 0 0 0 .3mm #fff; margin-top: .3mm; }
ol.steps { counter-reset: step; list-style: none; padding: 0; margin: 0 0 3mm; }
ol.steps li { counter-increment: step; display: grid; grid-template-columns: 5.6mm 1fr; gap: 2mm; margin-bottom: 1.5mm; }
ol.steps li::before { content: counter(step); width: 5.2mm; height: 5.2mm; border-radius: 50%; background: #e6edf8; color: #0f2d63; font: 700 7.6pt/5.2mm Arial, Helvetica, sans-serif; text-align: center; margin-top: .3mm; }
ul.plain { margin: 0 0 2.6mm; padding-left: 4.5mm; }
ul.plain li { margin-bottom: 1mm; }
.note { background: #2457a8; border-radius: 2.6mm; padding: 2.8mm 4mm; margin: 0 0 3mm; font-size: 8.7pt; }
.note p:last-child { margin-bottom: 0; }
.note .t { display: block; font-size: 7.4pt; letter-spacing: .12em; text-transform: uppercase; color: #c5d5ef; margin-bottom: .8mm; font-weight: 400; }
table { width: 100%; border-collapse: collapse; font-size: 8.3pt; line-height: 1.4; margin: 0 0 3mm; }
th { background: #0f2d63; color: #fff; text-align: left; font-weight: 400; padding: 1.7mm 2.4mm; }
td { background: #e6edf8; color: #0f2d63; padding: 1.7mm 2.4mm; border-top: .25mm solid #7d9fd6; vertical-align: top; }
tr:nth-child(even) td { background: #d6e2f4; }
td b { color: #0f2d63; }
.cols { display: grid; grid-template-columns: 1fr 1fr; gap: 6mm; }
.cols > div > :last-child { margin-bottom: 0; }
.flow { display: grid; grid-template-columns: repeat(4, 1fr); gap: 2.6mm; margin: 0 0 3mm; }
.flow div { background: #2457a8; border-radius: 2.6mm; padding: 2.8mm 3mm; font-size: 8.4pt; line-height: 1.4; }
.flow b { display: block; margin-bottom: .6mm; }
.flow .n { font-size: 7.4pt; letter-spacing: .12em; color: #c5d5ef; display: block; margin-bottom: .6mm; }
.toc { list-style: none; margin: 0; padding: 0; }
.toc li { display: flex; gap: 2mm; align-items: baseline; padding: .7mm 0; font-size: 9pt; }
.toc li.part { margin-top: 2.6mm; color: #fff; font-weight: 700; border-bottom: .25mm solid #7d9fd6; padding-bottom: 1.2mm; margin-bottom: .6mm; }
.toc li.part:first-child { margin-top: 0; }
.toc .fill { flex: 1; border-bottom: .2mm dotted #7d8aa3; transform: translateY(-1mm); }
.toc .n { color: #c5d5ef; font-variant-numeric: tabular-nums; }

.cover { padding: 20mm 24mm; }
.cover .top { display: flex; align-items: center; justify-content: space-between; font-size: 8pt; color: #eef3fb; }
.cover .top span:first-child::before { content: '\\25CF'; margin-right: 2.6mm; font-size: 6pt; vertical-align: 1px; }
.cover .kicker { margin-top: 24mm; font-size: 8.4pt; }
.cover h1 { font-size: 30pt; line-height: 1.16; border: 0; margin: 9mm 0 5mm; padding: 0; }
.cover .sub { font-size: 14.5pt; color: #eef3fb; margin: 0 0 7mm; }
.cover .meta { font-size: 8.6pt; color: #c5d5ef; max-width: 150mm; margin-bottom: 8mm; }
.cover .card { background: #2457a8; border-radius: 4mm; padding: 4.6mm 5.4mm; font-size: 8.8pt; color: #fff; max-width: 150mm; margin-bottom: 9mm; }
.cover figure { width: 100%; }
.cover .by { position: absolute; left: 24mm; bottom: 18mm; font-size: 7.8pt; color: #c5d5ef; }
`;

export type Legend = [label: string, text: string][];
type FigOptions = { w?: number; legend?: Legend; one?: boolean; alt?: string };

let figures = 0;
export function resetFigures(): void {
  figures = 0;
}

/** A framed screenshot with its caption and, when it has callouts, the legend that names them. */
export function fig(name: string, caption: string, options: FigOptions = {}): string {
  figures += 1;
  const width = options.w ? ` style="width:${options.w}%"` : '';
  const figure = `<figure${width}><div class="frame"><img src="${SHOTS_DIR}/${name}.jpg" alt="${options.alt ?? caption}"></div><figcaption>${WORDS.figure} ${figures}. ${caption}</figcaption></figure>`;
  return figure + (options.legend ? legend(options.legend, options.one) : '');
}

export function legend(items: Legend, one = false): string {
  return `<ul class="legend${one ? ' one' : ''}">${items.map(([label, text], i) => `<li><span class="num">${i + 1}</span><span><b>${label}</b>${text ? ` ${text}` : ''}</span></li>`).join('')}</ul>`;
}

export const p = (text: string): string => `<p>${text}</p>`;
export const lead = (text: string): string => `<p class="lead">${text}</p>`;
export const h2 = (text: string): string => `<h2>${text}</h2>`;
export const steps = (items: string[]): string => `<ol class="steps">${items.map((item) => `<li><span>${item}</span></li>`).join('')}</ol>`;
export const list = (items: string[]): string => `<ul class="plain">${items.map((item) => `<li>${item}</li>`).join('')}</ul>`;
export const note = (title: string, text: string): string => `<div class="note"><span class="t">${title}</span>${text.startsWith('<') ? text : `<p>${text}</p>`}</div>`;
export const who = (...roles: string[]): string => `<div class="who">${WORDS.who}${roles.map((role) => `<span class="tag">${role}</span>`).join('')}</div>`;
export const row = (...blocks: string[]): string => `<div class="row">${blocks.map((block) => `<div>${block}</div>`).join('')}</div>`;
export const cols = (left: string, right: string): string => `<div class="cols"><div>${left}</div><div>${right}</div></div>`;
export const table = (head: string[], rows: string[][], widths?: number[]): string =>
  `<table>${widths ? `<colgroup>${widths.map((w) => `<col style="width:${w}%">`).join('')}</colgroup>` : ''}<thead><tr>${head.map((cell) => `<th>${cell}</th>`).join('')}</tr></thead><tbody>${rows
    .map((cells) => `<tr>${cells.map((cell) => `<td>${cell}</td>`).join('')}</tr>`)
    .join('')}</tbody></table>`;
export const flow = (boxes: [string, string][]): string => `<div class="flow">${boxes.map(([title, text], i) => `<div><span class="n">${WORDS.step} ${i + 1}</span><b>${title}</b>${text}</div>`).join('')}</div>`;

export type Page = { part: string; title: string; blocks: string[] };
