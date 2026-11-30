// The executive report as PowerPoint slides (decision 178), built on the server with pptxgenjs and
// never sent to the browser. One slide per section of the report, in the government blue
// (decisions 171 and 183): a cover, the overview, one slide per reform, management attention, milestones
// overdue and due soon, and open management actions. Long lists are cut to fit one slide each and
// say how many more there are; the full lists are in the HTML report.
import { createRequire } from 'node:module';
import type PptxGenJSType from 'pptxgenjs';
import { formatDate, formatDateTime, t, type Lang } from '../../i18n';
import { EMBLEM_WHITE_PNG } from '../brand/emblem-data';
import { STATE_LINE, govTitleLines } from '../brand/gov';
import type { ExecutiveReport, ReportMilestone } from './executive';
import { daysText, inLang, progressText, reasonText, reportDay, reportTitle, sourceText, typeText, type ReportMeta } from './render';

// pptxgenjs@4.0.1 exposes dist/pptxgen.es.js under "import" without "type": "module" in its
// package.json, which throws SyntaxError on Vercel's serverless Node runtime. Loading via
// createRequire resolves the CJS build (dist/pptxgen.cjs.js) cleanly on every Node runtime.
const require = createRequire(import.meta.url);
const PptxGenJS = require('pptxgenjs') as typeof PptxGenJSType;

// The house colours (src/styles/pack.css), without the hash pptxgenjs does not want.
const C = {
  page: '174899',
  card: '2457a8',
  deep: '0F2D63',
  rule: '7D9FD6',
  text: 'EEF3FB',
  soft: 'C5D5EF',
  sub: 'D8E3F6',
  white: 'FFFFFF',
  pale: 'E6EDF8',
  pale2: 'D6E2F4',
  fill: '8FC1FF',
  red: 'FFC4B8',
  amber: 'FFDF9E',
};
const RAG: Record<string, string> = { red: 'D9442F', amber: 'F0A830', green: '4CAF6A', blue: '4F8FD1' };
const FONT = 'Arial';
const W = 13.333;
const MARGIN = 0.6;
const INNER = W - 2 * MARGIN;
/** Rows a table may take on one slide before the rest is counted in a line under it. */
export const ROWS_PER_SLIDE = 8;
const ROWS_HALF = 4;

// XML 1.0 has no place for control characters; a stray one would corrupt the file.
// eslint-disable-next-line no-control-regex
const clean = (text: string): string => text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');

/** Cell padding in inches, each side. */
const CELL_MARGIN = 0.06;

/**
 * A cell's text cut to what fits in `lines` lines of a column `width` inches wide: one line of
 * text, ending in an ellipsis when cut. A slide table cannot grow, so a long name or a description
 * with line breaks would otherwise run off the slide or over the block below it. The full text is
 * on the report page and in the PDF. Characters are counted at 0.55 of the font size, wider than
 * Arial's average, so the estimate errs on the short side.
 */
export function fitCell(text: string, width: number, fontSize: number, lines: number): string {
  const flat = clean(text).replace(/\s+/g, ' ').trim();
  const max = Math.max(4, Math.floor((lines * (width - 2 * CELL_MARGIN) * 72) / (fontSize * 0.55)));
  if (flat.length <= max) return flat;
  const cut = flat.slice(0, max - 1);
  const space = cut.lastIndexOf(' ');
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

type Slide = PptxGenJSType.Slide;
type Cell = PptxGenJSType.TableCell;

/** The number of slides a report makes: cover, overview, one per reform, attention, milestones, actions. */
export const slideCount = (report: ExecutiveReport): number => 5 + report.reforms.length;

export async function buildReportPptx(lang: Lang, report: ExecutiveReport, meta: ReportMeta): Promise<Buffer> {
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE';
  pptx.title = reportTitle(lang, meta.generatedAt);
  pptx.subject = t(lang, 'xreport.pptx_title');
  pptx.company = t(lang, 'app.programme');
  pptx.author = meta.generatedBy;
  pptx.theme = { headFontFace: FONT, bodyFontFace: FONT };

  const footer = clean(t(lang, 'xreport.slide_footer', { app: t(lang, 'app.name'), date: formatDate(reportDay(meta.generatedAt), lang) }));
  pptx.defineSlideMaster({
    title: 'GGP',
    background: { color: C.page },
    objects: [
      { line: { x: MARGIN, y: 7.0, w: INNER, h: 0, line: { color: C.rule, width: 0.75 } } },
      { text: { text: footer, options: { x: MARGIN, y: 7.03, w: INNER - 2, h: 0.32, fontFace: FONT, fontSize: 9, color: C.soft, margin: 0 } } },
      { text: { text: clean(t(lang, 'app.programme')), options: { x: W - MARGIN - 4, y: 7.03, w: 4, h: 0.32, fontFace: FONT, fontSize: 9, color: C.soft, align: 'right', margin: 0 } } },
      // The tricolour strip along the foot of every slide (charte graphique, pp. 45 and 63).
      ...[STATE_LINE.blue, STATE_LINE.yellow, STATE_LINE.red].map((c, i) => ({ rect: { x: (W / 3) * i, y: 7.42, w: W / 3, h: 0.08, fill: { color: c.slice(1) }, line: { color: c.slice(1), width: 0 } } })),
    ],
  });
  const add = (): Slide => pptx.addSlide({ masterName: 'GGP' });

  /** The running header, as on every page of the user guides: a dot, the app's name and the pill. */
  const runningHeader = (s: Slide) => {
    s.addShape(pptx.ShapeType.ellipse, { x: MARGIN, y: 0.36, w: 0.16, h: 0.16, fill: { color: C.pale }, line: { color: C.pale, width: 0 } });
    s.addText(clean(t(lang, 'app.name')), { x: MARGIN + 0.25, y: 0.28, w: 8, h: 0.32, fontFace: FONT, fontSize: 10, color: C.soft, margin: 0 });
    s.addText(clean(t(lang, 'app.short_name')), {
      shape: pptx.ShapeType.roundRect,
      rectRadius: 0.16,
      x: W - MARGIN - 2.2,
      y: 0.27,
      w: 2.2,
      h: 0.34,
      fill: { color: C.pale },
      color: C.deep,
      bold: true,
      fontFace: FONT,
      fontSize: 10,
      align: 'center',
      margin: 0,
    });
    s.addShape(pptx.ShapeType.line, { x: MARGIN, y: 0.7, w: INNER, h: 0, line: { color: C.rule, width: 0.75 } });
  };
  /** A section slide's kicker and title over a thin rule. */
  const heading = (s: Slide, kicker: string, title: string) => {
    runningHeader(s);
    s.addText(clean(kicker.toUpperCase()), { x: MARGIN, y: 0.85, w: INNER, h: 0.3, fontFace: FONT, fontSize: 10, color: C.soft, charSpacing: 2, margin: 0 });
    s.addText(clean(title), { x: MARGIN, y: 1.12, w: INNER, h: 0.6, fontFace: FONT, fontSize: 26, color: C.white, margin: 0, fit: 'shrink' });
    s.addShape(pptx.ShapeType.line, { x: MARGIN, y: 1.8, w: INNER, h: 0, line: { color: C.rule, width: 0.75 } });
  };
  const bar = (s: Slide, x: number, y: number, w: number, percent: number | null) => {
    s.addShape(pptx.ShapeType.roundRect, { x, y, w, h: 0.2, rectRadius: 0.1, fill: { color: C.deep }, line: { color: C.deep, width: 0 } });
    if (percent !== null && percent > 0) {
      const fw = Math.max(0.2, (w * Math.min(percent, 100)) / 100);
      s.addShape(pptx.ShapeType.roundRect, { x, y, w: fw, h: 0.2, rectRadius: 0.1, fill: { color: C.fill }, line: { color: C.fill, width: 0 } });
    }
  };
  const card = (s: Slide, x: number, y: number, w: number, h: number, value: string, label: string, tone: 'red' | 'amber' | null = null) => {
    s.addShape(pptx.ShapeType.roundRect, { x, y, w, h, rectRadius: 0.12, fill: { color: C.card }, line: { color: C.card, width: 0 } });
    s.addText(clean(value), { x: x + 0.15, y: y + 0.1, w: w - 0.3, h: h * 0.5, fontFace: FONT, fontSize: 28, bold: true, color: tone ? C[tone] : C.white, margin: 0, valign: 'bottom' });
    s.addText(clean(label), { x: x + 0.15, y: y + h * 0.55, w: w - 0.3, h: h * 0.4, fontFace: FONT, fontSize: 11, color: C.sub, margin: 0, valign: 'top', fit: 'shrink' });
  };
  const tone = (n: number, which: 'red' | 'amber') => (n > 0 ? which : null);
  /**
   * A table in the pack's style: a deep blue header row over pale blue rows. Each cell is cut to
   * `lines` lines (two unless given), so the table's height is bounded by its row count and the
   * space each slide leaves for it holds.
   */
  const grid = (s: Slide, headings: string[], rows: string[][], opts: { x: number; y: number; w: number; colW: number[]; fontSize?: number; lines?: number }) => {
    const size = opts.fontSize ?? 11;
    const lines = opts.lines ?? 2;
    const head: Cell[] = headings.map((h, c) => ({ text: fitCell(h, opts.colW[c] ?? opts.w, size, 1), options: { fill: { color: C.deep }, color: C.text, bold: false, fontSize: size } }));
    const body: Cell[][] = rows.map((r, i) =>
      r.map((c, j) => ({ text: fitCell(c, opts.colW[j] ?? opts.w, size, lines), options: { fill: { color: i % 2 === 0 ? C.pale : C.pale2 }, color: C.deep, fontSize: size } })),
    );
    s.addTable([head, ...body], { x: opts.x, y: opts.y, w: opts.w, colW: opts.colW, fontFace: FONT, valign: 'top', margin: CELL_MARGIN, border: { type: 'solid', pt: 0.5, color: 'C4D0E6' }, autoPage: false });
  };
  const more = (s: Slide, y: number, n: number) => {
    if (n > 0) s.addText(clean(t(lang, 'xreport.more_slide', { n })), { x: MARGIN, y, w: INNER, h: 0.3, fontFace: FONT, fontSize: 10, italic: true, color: C.soft, margin: 0 });
  };
  const muted = (s: Slide, y: number, text: string) => s.addText(clean(text), { x: MARGIN, y, w: INNER, h: 0.35, fontFace: FONT, fontSize: 12, color: C.soft, margin: 0 });
  const reformOf = (id: string | null) => id ?? t(lang, 'views.xp_programme_row');
  const due = (d: string | null) => (d ? formatDate(d, lang) : t(lang, 'views.xp_not_recorded'));

  // 1. The cover.
  {
    const s = add();
    runningHeader(s);
    // The government's logo in white on the blue slide (charte p. 25): emblem, State line, name.
    const gh = 0.9;
    const gx = gh / 30;
    s.addImage({ data: EMBLEM_WHITE_PNG, x: MARGIN, y: 0.95, w: gh, h: gh });
    [STATE_LINE.blue, STATE_LINE.yellow, STATE_LINE.red].forEach((c, i) =>
      s.addShape(pptx.ShapeType.rect, { x: MARGIN + gh + 4 * gx, y: 0.95 + (gh / 3) * i, w: Math.max(gx, 0.03), h: gh / 3, fill: { color: c.slice(1) }, line: { color: c.slice(1), width: 0 } }),
    );
    s.addText(clean(govTitleLines(lang).join('\n').toUpperCase()), { x: MARGIN + gh + 9 * gx, y: 0.95, w: gh * 3, h: gh, fontFace: FONT, fontSize: 11, bold: true, color: C.white, valign: 'middle', margin: 0 });
    s.addText(clean(t(lang, 'xreport.kicker').toUpperCase()), { x: MARGIN, y: 2.2, w: INNER, h: 0.35, fontFace: FONT, fontSize: 13, color: C.soft, charSpacing: 3, margin: 0 });
    s.addText(clean(reportTitle(lang, meta.generatedAt)), { x: MARGIN, y: 2.6, w: INNER, h: 1.1, fontFace: FONT, fontSize: 40, color: C.white, margin: 0, fit: 'shrink' });
    s.addText(clean(t(lang, 'app.programme')), { x: MARGIN, y: 3.75, w: INNER, h: 0.45, fontFace: FONT, fontSize: 18, color: C.sub, margin: 0 });
    s.addShape(pptx.ShapeType.line, { x: MARGIN, y: 4.45, w: 4, h: 0, line: { color: C.rule, width: 0.75 } });
    s.addText(clean(t(lang, 'xreport.prepared', { name: meta.generatedBy, date: formatDateTime(meta.generatedAt, lang) })), { x: MARGIN, y: 4.6, w: INNER, h: 0.35, fontFace: FONT, fontSize: 12, color: C.soft, margin: 0 });
    s.addText(clean(report.asOf ? t(lang, 'xreport.as_of', { date: formatDate(report.asOf, lang) }) : t(lang, 'xreport.as_of_none')), { x: MARGIN, y: 4.95, w: INNER, h: 0.35, fontFace: FONT, fontSize: 12, color: C.soft, margin: 0 });
    if (report.anySample) s.addText(clean(t(lang, 'xreport.sample_note')), { x: MARGIN, y: 5.3, w: INNER, h: 0.35, fontFace: FONT, fontSize: 12, color: C.amber, margin: 0 });
  }

  // 2. The overview.
  {
    const s = add();
    const o = report.overall;
    const h = report.headline;
    heading(s, `1. ${t(lang, 'xreport.overview')}`, progressText(lang, o));
    bar(s, MARGIN, 2.0, 7.4, o.percent);
    if (o.percent !== null) s.addText(clean(t(lang, 'xreport.progress_pct', { pct: o.percent })), { x: MARGIN + 7.6, y: 1.92, w: 4.5, h: 0.35, fontFace: FONT, fontSize: 12, color: C.sub, margin: 0 });
    const cw = (INNER - 5 * 0.2) / 6;
    [
      [String(h.reforms), t(lang, 'xreport.fig_reforms'), null],
      [String(h.highRisks), t(lang, 'xreport.fig_high_risks'), tone(h.highRisks, 'red')],
      [String(h.decisionsPending), t(lang, 'xreport.fig_decisions'), tone(h.decisionsPending, 'amber')],
      [String(h.due), t(lang, 'xreport.fig_due'), null],
      [String(h.overdue), t(lang, 'xreport.fig_overdue'), tone(h.overdue, 'red')],
      [String(h.stale), t(lang, 'xreport.fig_stale'), tone(h.stale, 'amber')],
    ].forEach(([v, l, k], i) => card(s, MARGIN + i * (cw + 0.2), 2.45, cw, 1.35, v!, l!, k as 'red' | 'amber' | null));
    const tw = (INNER - 2 * 0.3) / 3;
    const small = (i: number, title: string, head: string, rows: string[][]) => {
      const x = MARGIN + i * (tw + 0.3);
      s.addText(clean(title), { x, y: 4.0, w: tw, h: 0.35, fontFace: FONT, fontSize: 13, bold: true, color: C.white, margin: 0 });
      grid(s, [head, t(lang, 'xreport.col_number')], rows, { x, y: 4.4, w: tw, colW: [tw - 1.1, 1.1], fontSize: 10 });
    };
    small(0, t(lang, 'xreport.open_by_status'), t(lang, 'xreport.col_status'), report.openByStatus.map((c) => [inLang(lang, c.label), String(c.count)]));
    small(1, t(lang, 'xreport.by_rating'), t(lang, 'xreport.col_rating'), report.byRating.map((c) => [inLang(lang, c.label), String(c.count)]));
    small(2, t(lang, 'xreport.reform_status'), t(lang, 'xreport.col_status'), (['not_started', 'ongoing', 'completed'] as const).map((k) => [t(lang, `xreport.status_${k}`), String(report.reformStatus[k])]));
    if (report.programme) muted(s, 6.55, `${t(lang, 'xreport.programme')}: ${progressText(lang, report.programme)}`);
  }

  // 3. One slide per reform.
  for (const r of report.reforms) {
    const s = add();
    const n = r.tally;
    heading(s, `2. ${t(lang, 'xreport.slide_reform', { id: r.reformId })}`, t(lang, 'xreport.reform_title', { id: r.reformId, name: inLang(lang, r.name) }) + (r.hasSample ? ` (${t(lang, 'views.sample')})` : ''));
    s.addText(
      [
        { text: clean(`${t(lang, 'xreport.stage')}: `), options: { color: C.sub } },
        { text: clean(r.stage ? inLang(lang, r.stage) : t(lang, 'xreport.stage_none')), options: { color: C.white, bold: true } },
      ],
      { x: MARGIN, y: 2.0, w: 8.2, h: 0.4, fontFace: FONT, fontSize: 14, margin: 0 },
    );
    s.addShape(pptx.ShapeType.ellipse, { x: MARGIN + 8.4, y: 2.1, w: 0.2, h: 0.2, fill: { color: RAG[r.rating] ?? '9AA5B8' }, line: { color: C.deep, width: 0.5 } });
    s.addText(
      [
        { text: clean(`${t(lang, 'xreport.rating')}: `), options: { color: C.sub } },
        { text: clean(inLang(lang, r.ratingLabel)), options: { color: C.white, bold: true } },
      ],
      { x: MARGIN + 8.7, y: 2.0, w: 3.4, h: 0.4, fontFace: FONT, fontSize: 14, margin: 0 },
    );
    s.addText(clean(progressText(lang, n)), { x: MARGIN, y: 2.65, w: INNER, h: 0.45, fontFace: FONT, fontSize: 20, color: C.white, margin: 0 });
    bar(s, MARGIN, 3.2, INNER, n.percent);
    const cw = (INNER - 4 * 0.2) / 5;
    [
      [String(n.overdue), t(lang, 'xreport.overdue'), tone(n.overdue, 'red')],
      [String(n.due), t(lang, 'xreport.due_30'), null],
      [String(n.stale), t(lang, 'xreport.stale'), tone(n.stale, 'amber')],
      [String(r.risksHigh), t(lang, 'xreport.risks_high'), tone(r.risksHigh, 'red')],
      [String(r.decisionsPending), t(lang, 'xreport.decisions'), tone(r.decisionsPending, 'amber')],
    ].forEach(([v, l, k], i) => card(s, MARGIN + i * (cw + 0.2), 3.75, cw, 1.6, v!, l!, k as 'red' | 'amber' | null));
  }

  // 4. Requires management attention.
  {
    const s = add();
    heading(s, `3. ${t(lang, 'xreport.attention')}`, t(lang, 'views.escalations'));
    if (report.escalations.length === 0) muted(s, 2.0, t(lang, 'xreport.attention_none'));
    else {
      const rows = report.escalations.slice(0, ROWS_PER_SLIDE).map((e) => [
        e.id,
        (inLang(lang, e.name) || `${typeText(lang, e.objectType)} ${e.id}`) + (e.isSample ? ` (${t(lang, 'views.sample')})` : '') + (e.level !== 3 ? ` (${t(lang, 'xreport.level', { n: e.level })})` : ''),
        e.reformId ?? t(lang, 'items.programme_wide'),
        e.owner ?? t(lang, 'views.no_owner'),
        e.daysOverdue > 0 ? t(lang, 'views.esc_days', { n: e.daysOverdue }) : reasonText(lang, e.reason),
      ]);
      grid(s, [t(lang, 'xreport.col_id'), t(lang, 'xreport.col_item'), t(lang, 'xreport.col_reform'), t(lang, 'xreport.col_owner'), t(lang, 'xreport.col_late')], rows, {
        x: MARGIN,
        y: 2.0,
        w: INNER,
        colW: [1.4, 5.5, 1.4, 2.6, INNER - 10.9],
        fontSize: 10,
      });
      more(s, 6.6, report.escalations.length - ROWS_PER_SLIDE);
    }
  }

  // 5. Milestones overdue and due in the next 30 days.
  {
    const s = add();
    heading(s, `4. ${t(lang, 'xreport.milestones')}`, t(lang, 'xreport.milestones'));
    const head = [t(lang, 'xreport.col_id'), t(lang, 'xreport.col_milestone'), t(lang, 'xreport.col_reform'), t(lang, 'xreport.col_institution'), t(lang, 'xreport.col_due'), t(lang, 'xreport.col_days')];
    const colW = [1.4, 4.6, 1.3, 2.4, 1.4, INNER - 11.1];
    const rowsOf = (list: ReportMilestone[]) => list.slice(0, ROWS_HALF).map((m) => [m.id, m.name + (m.isSample ? ` (${t(lang, 'views.sample')})` : ''), reformOf(m.reformId), m.institution ?? t(lang, 'views.ins_institution_none'), due(m.dueDate), daysText(lang, m)]);
    const block = (y: number, title: string, list: ReportMilestone[], none: string) => {
      s.addText(clean(title), { x: MARGIN, y, w: INNER, h: 0.35, fontFace: FONT, fontSize: 14, bold: true, color: C.white, margin: 0 });
      if (list.length === 0) muted(s, y + 0.4, none);
      else {
        grid(s, head, rowsOf(list), { x: MARGIN, y: y + 0.4, w: INNER, colW, fontSize: 10, lines: 1 });
        more(s, y + 2.1, list.length - ROWS_HALF);
      }
    };
    block(1.95, t(lang, 'xreport.overdue_title', { n: report.overdue.length }), report.overdue, t(lang, 'xreport.overdue_none'));
    block(4.45, t(lang, 'xreport.upcoming_title', { n: report.upcoming.length }), report.upcoming, t(lang, 'xreport.upcoming_none'));
  }

  // 6. Key management actions.
  {
    const s = add();
    heading(s, `5. ${t(lang, 'xreport.actions')}`, t(lang, 'xreport.actions'));
    if (report.actions.length === 0) muted(s, 2.0, t(lang, 'xreport.actions_none'));
    else {
      const rows = report.actions.slice(0, ROWS_PER_SLIDE).map((a) => [
        a.id,
        `${a.description} (${t(lang, 'xreport.from', { source: sourceText(lang, a.sourceType), id: a.sourceId ?? '' }).trim()})`,
        a.owner ?? t(lang, 'views.no_owner'),
        due(a.dueDate) + (a.daysOverdue > 0 ? ` (${t(lang, 'views.overdue')})` : ''),
      ]);
      grid(s, [t(lang, 'xreport.col_id'), t(lang, 'xreport.col_action'), t(lang, 'xreport.col_owner'), t(lang, 'xreport.col_due')], rows, { x: MARGIN, y: 2.0, w: INNER, colW: [1.3, 6.9, 2.6, INNER - 10.8], fontSize: 10 });
      more(s, 6.6, report.actions.length - ROWS_PER_SLIDE);
    }
  }

  const out = await pptx.write({ outputType: 'nodebuffer', compression: true });
  return out as Buffer;
}
