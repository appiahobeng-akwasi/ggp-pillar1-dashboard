// Words the executive report in the reader's language (decision 178). One renderer for the page,
// the print layout and the downloaded file, as for the review pack (decision 53), in the user
// guides' house style (decision 171). Everything from the data is escaped; classes only, so the
// file needs nothing but its one inline style sheet (the download's security policy allows no other).
import { formatDate, formatDateTime, t, type Lang, type MessageKey } from '../../i18n';
import { widthStep } from '../executive';
import { EMBLEM_SRC, GOV_STRIP_HTML, govLockupHtml } from '../brand/gov';
import { EMBLEM_WHITE_WEBP } from '../brand/emblem-data';
import { PACK_CSS } from '../reviews/render';
import type { ExecutiveReport, Names, ReportMilestone } from './executive';

export type ReportMeta = { generatedAt: string; generatedBy: string };

const escape = (text: string): string => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const inLang = (lang: Lang, n: Names | null): string => (n ? (lang === 'fr' && n.fr ? n.fr : n.en) : '');
const tryT = (lang: Lang, keys: string[], fallback: string, vars: Record<string, string | number> = {}): string => {
  for (const key of keys) {
    try {
      return t(lang, key as MessageKey, vars);
    } catch {
      // Not a known code: try the next catalogue, then show the stored text.
    }
  }
  return fallback;
};

/** The day the report is about: Kinshasa's date when it was prepared. */
export const reportDay = (generatedAt: string): string => new Date(new Date(generatedAt).getTime() + 3_600_000).toISOString().slice(0, 10);

export function reportTitle(lang: Lang, generatedAt: string): string {
  return t(lang, 'xreport.heading', { date: formatDate(reportDay(generatedAt), lang) });
}

/** "3 days late", "Due today", "12 days to go", as on the Executive page. */
export function daysText(lang: Lang, m: Pick<ReportMilestone, 'daysOverdue' | 'daysToDue'>): string {
  const late = m.daysOverdue > 0;
  const n = late ? m.daysOverdue : (m.daysToDue ?? 0);
  if (n === 0) return t(lang, 'views.xp_today');
  return t(lang, `views.xp_${late ? 'late' : 'togo'}_${n === 1 ? 'one' : 'many'}` as MessageKey, { n });
}

export const sourceText = (lang: Lang, type: string): string => tryT(lang, [`views.xp_src_${type}`], type);
export const reasonText = (lang: Lang, reason: string): string => tryT(lang, [`views.reason_${reason}`], reason);
export const typeText = (lang: Lang, type: string): string => tryT(lang, [`items.type_${type}`, `jobs.type_${type}`], type);
export const progressText = (lang: Lang, tally: { completed: number; total: number; percent: number | null }): string =>
  tally.percent === null ? t(lang, 'xreport.progress_none') : t(lang, 'xreport.progress', { done: tally.completed, total: tally.total });

function table(headings: string[], rows: string[][], numeric: number[] = []): string {
  const cls = (i: number) => (numeric.includes(i) ? ' class="number"' : '');
  return `<div class="table-scroll"><table><thead><tr>${headings.map((h, i) => `<th scope="col"${cls(i)}>${escape(h)}</th>`).join('')}</tr></thead><tbody>${rows
    .map((r) => `<tr>${r.map((c, i) => `<td${cls(i)}>${c}</td>`).join('')}</tr>`)
    .join('')}</tbody></table></div>`;
}

const empty = (lang: Lang, key: MessageKey) => `<p class="muted">${escape(t(lang, key))}</p>`;
const sample = (lang: Lang, isSample: boolean) => (isSample ? ` <span class="badge">${escape(t(lang, 'views.sample'))}</span>` : '');
const late = (lang: Lang, overdue: boolean) => (overdue ? ` <span class="badge red">${escape(t(lang, 'views.overdue'))}</span>` : '');
const bar = (lang: Lang, percent: number | null) =>
  percent === null ? '' : `<span class="xr-bar" role="img" aria-label="${escape(t(lang, 'xreport.progress_pct', { pct: percent }))}"><span class="xr-fill w-${widthStep(percent)}"></span></span>`;
const fig = (label: string, value: string, tone = '') => `<div class="xr-fig${tone ? ` ${tone}` : ''}"><span class="xr-fig-n">${value}</span><span class="xr-fig-l">${escape(label)}</span></div>`;
const reformOf = (lang: Lang, id: string | null) => escape(id ?? t(lang, 'views.xp_programme_row'));

function milestoneTable(lang: Lang, rows: ReportMilestone[], overdue: boolean): string {
  return table(
    [t(lang, 'xreport.col_id'), t(lang, 'xreport.col_milestone'), t(lang, 'xreport.col_reform'), t(lang, 'xreport.col_institution'), t(lang, 'xreport.col_due'), t(lang, 'xreport.col_days')],
    rows.map((m) => [
      `<strong>${escape(m.id)}</strong>`,
      `${escape(m.name)}${sample(lang, m.isSample)}`,
      reformOf(lang, m.reformId),
      escape(m.institution ?? t(lang, 'views.ins_institution_none')),
      escape(m.dueDate ? formatDate(m.dueDate, lang) : t(lang, 'views.xp_not_recorded')),
      `${escape(daysText(lang, m))}${late(lang, overdue)}`,
    ]),
  );
}

/** The report's body: the cover, then five numbered sections in the order the brief asked for. */
/** `emblemSrc`: the page uses the file; the downloaded document carries it inline (it may load nothing else). */
export function renderReportBody(lang: Lang, report: ExecutiveReport, meta: ReportMeta, emblemSrc: string = EMBLEM_SRC.white): string {
  const parts: string[] = [];
  const o = report.overall;

  // The cover, as on the user guides and the review pack: running header, kicker, title, programme.
  parts.push(
    `<div class="pack-run"><span class="dot" aria-hidden="true"></span>${escape(t(lang, 'app.name'))}<span class="who">${escape(meta.generatedBy)}</span><span class="pack-pill">${escape(t(lang, 'app.short_name'))}</span></div>`,
    // The government's logo, in white on the green page (charte p. 25).
    `<div class="xr-gov">${govLockupHtml(lang, emblemSrc, 'white')}</div>`,
    `<p class="pack-kicker">${escape(t(lang, 'xreport.kicker'))}</p>`,
    `<h1>${escape(reportTitle(lang, meta.generatedAt))}</h1>`,
    `<p class="pack-sub">${escape(t(lang, 'app.programme'))}</p>`,
    `<p class="meta">${escape(t(lang, 'xreport.prepared', { name: meta.generatedBy, date: formatDateTime(meta.generatedAt, lang) }))}</p>`,
    `<p class="notice" data-testid="report-as-of">${escape(report.asOf ? t(lang, 'xreport.as_of', { date: formatDate(report.asOf, lang) }) : t(lang, 'xreport.as_of_none'))}</p>`,
  );
  if (report.anySample) parts.push(`<p class="notice">${escape(t(lang, 'xreport.sample_note'))}</p>`);

  // 1. Overview
  parts.push(`<h2 id="xr-overview">1. ${escape(t(lang, 'xreport.overview'))}</h2>`);
  parts.push(
    `<div class="xr-overall" data-testid="report-overall"><p class="xr-big">${escape(progressText(lang, o))}</p>${bar(lang, o.percent)}${
      o.percent === null ? '' : `<p class="muted">${escape(t(lang, 'xreport.progress_pct', { pct: o.percent }))}</p>`
    }</div>`,
  );
  const h = report.headline;
  parts.push(
    `<div class="xr-figs">${[
      fig(t(lang, 'xreport.fig_reforms'), String(h.reforms)),
      fig(t(lang, 'xreport.fig_high_risks'), String(h.highRisks), h.highRisks > 0 ? 'red' : ''),
      fig(t(lang, 'xreport.fig_decisions'), String(h.decisionsPending), h.decisionsPending > 0 ? 'amber' : ''),
      fig(t(lang, 'xreport.fig_due'), String(h.due)),
      fig(t(lang, 'xreport.fig_overdue'), String(h.overdue), h.overdue > 0 ? 'red' : ''),
      fig(t(lang, 'xreport.fig_stale'), String(h.stale), h.stale > 0 ? 'amber' : ''),
    ].join('')}</div>`,
  );
  parts.push(`<div class="xr-cols"><div>`);
  parts.push(`<h3>${escape(t(lang, 'xreport.open_by_status'))}</h3>`);
  parts.push(table([t(lang, 'xreport.col_status'), t(lang, 'xreport.col_number')], report.openByStatus.map((s) => [escape(inLang(lang, s.label)), escape(String(s.count))]), [1]));
  parts.push(`</div><div>`);
  parts.push(`<h3>${escape(t(lang, 'xreport.by_rating'))}</h3>`);
  parts.push(
    table(
      [t(lang, 'xreport.col_rating'), t(lang, 'xreport.col_number')],
      report.byRating.map((r) => [`<span class="xr-rag rag-${escape(r.code)}" aria-hidden="true"></span>${escape(inLang(lang, r.label))}`, escape(String(r.count))]),
      [1],
    ),
  );
  parts.push(`<h3>${escape(t(lang, 'xreport.reform_status'))}</h3>`);
  parts.push(
    table(
      [t(lang, 'xreport.col_status'), t(lang, 'xreport.col_number')],
      (['not_started', 'ongoing', 'completed'] as const).map((s) => [escape(t(lang, `xreport.status_${s}`)), escape(String(report.reformStatus[s]))]),
      [1],
    ),
  );
  parts.push(`</div></div>`);

  // 2. Each reform
  parts.push(`<h2 id="xr-reforms">2. ${escape(t(lang, 'xreport.reforms'))}</h2>`);
  for (const r of report.reforms) {
    const n = r.tally;
    parts.push(
      `<section class="xr-reform" data-reform="${escape(r.reformId)}"><h3>${escape(t(lang, 'xreport.reform_title', { id: r.reformId, name: inLang(lang, r.name) }))}${sample(lang, r.hasSample)}</h3>`,
      `<p class="xr-line"><span>${escape(t(lang, 'xreport.stage'))}: <strong>${escape(r.stage ? inLang(lang, r.stage) : t(lang, 'xreport.stage_none'))}</strong></span><span>${escape(t(lang, 'xreport.rating'))}: <span class="xr-rag rag-${escape(r.rating)}" aria-hidden="true"></span><strong>${escape(inLang(lang, r.ratingLabel))}</strong></span></p>`,
      `<p class="xr-progress">${escape(progressText(lang, n))}${bar(lang, n.percent)}</p>`,
      `<div class="xr-figs small">${[
        fig(t(lang, 'xreport.overdue'), String(n.overdue), n.overdue > 0 ? 'red' : ''),
        fig(t(lang, 'xreport.due_30'), String(n.due)),
        fig(t(lang, 'xreport.stale'), String(n.stale), n.stale > 0 ? 'amber' : ''),
        fig(t(lang, 'xreport.risks_high'), String(r.risksHigh), r.risksHigh > 0 ? 'red' : ''),
        fig(t(lang, 'xreport.decisions'), String(r.decisionsPending), r.decisionsPending > 0 ? 'amber' : ''),
      ].join('')}</div></section>`,
    );
  }
  if (report.programme) {
    const p = report.programme;
    parts.push(
      `<section class="xr-reform" data-reform="programme"><h3>${escape(t(lang, 'xreport.programme'))}</h3><p class="muted">${escape(t(lang, 'xreport.programme_note'))}</p>`,
      `<p class="xr-progress">${escape(progressText(lang, p))}${bar(lang, p.percent)}</p>`,
      `<div class="xr-figs small">${[fig(t(lang, 'xreport.overdue'), String(p.overdue), p.overdue > 0 ? 'red' : ''), fig(t(lang, 'xreport.due_30'), String(p.due)), fig(t(lang, 'xreport.stale'), String(p.stale), p.stale > 0 ? 'amber' : '')].join('')}</div></section>`,
    );
  }

  // 3. Requires management attention: the Programme Director's list, as the Executive page shows it.
  parts.push(`<h2 id="xr-attention">3. ${escape(t(lang, 'xreport.attention'))}</h2><p class="muted">${escape(t(lang, 'xreport.attention_intro'))}</p>`);
  parts.push(
    report.escalations.length === 0
      ? empty(lang, 'xreport.attention_none')
      : table(
          [t(lang, 'xreport.col_id'), t(lang, 'xreport.col_item'), t(lang, 'xreport.col_reform'), t(lang, 'xreport.col_owner'), t(lang, 'xreport.col_late')],
          report.escalations.map((e) => [
            `<strong>${escape(e.id)}</strong>`,
            `${escape(inLang(lang, e.name) || `${typeText(lang, e.objectType)} ${e.id}`)}${sample(lang, e.isSample)}${e.level !== 3 ? ` <span class="badge red">${escape(t(lang, 'xreport.level', { n: e.level }))}</span>` : ''}`,
            escape(e.reformId ?? t(lang, 'items.programme_wide')),
            `${escape(e.owner ?? t(lang, 'views.no_owner'))}${!e.owner && e.ownerText ? `<br><span class="muted">${escape(t(lang, 'views.recorded_as', { owner: e.ownerText }))}</span>` : ''}`,
            escape(e.daysOverdue > 0 ? t(lang, 'views.esc_days', { n: e.daysOverdue }) : reasonText(lang, e.reason)),
          ]),
        ),
  );

  // 4. Milestones overdue and due in the next 30 days
  parts.push(`<h2 id="xr-milestones">4. ${escape(t(lang, 'xreport.milestones'))}</h2>`);
  parts.push(`<h3>${escape(t(lang, 'xreport.overdue_title', { n: report.overdue.length }))}</h3>`);
  parts.push(report.overdue.length === 0 ? empty(lang, 'xreport.overdue_none') : milestoneTable(lang, report.overdue, true));
  parts.push(`<h3>${escape(t(lang, 'xreport.upcoming_title', { n: report.upcoming.length }))}</h3>`);
  parts.push(report.upcoming.length === 0 ? empty(lang, 'xreport.upcoming_none') : milestoneTable(lang, report.upcoming, false));

  // 5. Key management actions
  parts.push(`<h2 id="xr-actions">5. ${escape(t(lang, 'xreport.actions'))}</h2><p class="muted">${escape(t(lang, 'xreport.actions_intro'))}</p>`);
  parts.push(
    report.actions.length === 0
      ? empty(lang, 'xreport.actions_none')
      : table(
          [t(lang, 'xreport.col_id'), t(lang, 'xreport.col_action'), t(lang, 'xreport.col_owner'), t(lang, 'xreport.col_due')],
          report.actions.map((a) => [
            `<strong>${escape(a.id)}</strong>`,
            `${escape(a.description)}<br><span class="muted">${escape(t(lang, 'xreport.from', { source: sourceText(lang, a.sourceType), id: a.sourceId ?? '' }).trim())}</span>`,
            escape(a.owner ?? t(lang, 'views.no_owner')),
            `${escape(a.dueDate ? formatDate(a.dueDate, lang) : t(lang, 'views.xp_not_recorded'))}${late(lang, a.daysOverdue > 0)}`,
          ]),
        ),
  );
  parts.push(`<div class="pack-foot"><span>${escape(`${meta.generatedBy} | ${formatDate(reportDay(meta.generatedAt), lang)}`)}</span><span>${escape(t(lang, 'app.programme'))}</span></div>`);
  // The tricolour strip: at the end on screen, along the foot of every printed page (charte pp. 29 to 41).
  parts.push(GOV_STRIP_HTML.replace('class="gov-strip"', 'class="gov-strip gov-foot"'));
  return `<div class="pack xreport" lang="${lang}">${parts.join('\n')}</div>`;
}

/** A complete file: open it in any browser, print it, save it as PDF or email it. */
export function renderReportDocument(lang: Lang, report: ExecutiveReport, meta: ReportMeta, note: string | null = null): string {
  return `<!doctype html>
<html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(reportTitle(lang, meta.generatedAt))}</title><style>html,body{background:#28483c}body{max-width:62rem;margin:0 auto;padding:1.5rem 1rem}${PACK_CSS}.print-note{font-family:Arial,Helvetica,sans-serif;color:#e6eee9}@media print{body{max-width:none;padding:0}.print-note{display:none}}</style></head>
<body>${note ? `<p class="print-note">${escape(note)}</p>` : ''}
${renderReportBody(lang, report, meta, EMBLEM_WHITE_WEBP)}</body></html>`;
}

/** A file name that sorts by date: component1-executive-report-2026-11-26-en.html (or .pptx). */
export function reportFileName(generatedAt: string, lang: Lang, ext: 'html' | 'pptx'): string {
  return `component1-executive-report-${reportDay(generatedAt)}-${lang}.${ext}`;
}
