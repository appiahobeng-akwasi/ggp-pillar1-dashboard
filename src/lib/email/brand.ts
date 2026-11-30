// The house style of everything the dashboard sends, in the government blue of the charte graphique
// (decision 183; it was the user guides' green, decision 171): a blue page, light text, a running
// header with a dot and the "GGP Component 1" pill, a small capitalised kicker, rules under headings, pale blue rows and
// rounded cards. Email clients ignore style sheets, so it is all tables and inline styles, with
// no images, web fonts or scripts, which keeps each email small for a slow connection. Pure.
import { t, type Lang } from '../../i18n';

/** The guide palette. The review pack's style sheet (src/styles/pack.css) uses the same values. */
export const BRAND = {
  page: '#174899',
  deep: '#0f2d63',
  card: '#2457a8',
  rule: '#7d9fd6',
  text: '#eef3fb',
  muted: '#c5d5ef',
  white: '#ffffff',
  cell1: '#e6edf8',
  cell2: '#d6e2f4',
  ink: '#0f2d63',
  font: 'Arial,Helvetica,sans-serif',
} as const;

export const escapeHtml = (text: string): string => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** A paragraph of plain text. */
export function para(text: string, muted = false): string {
  return `<p style="margin:0 0 14px;color:${muted ? BRAND.muted : BRAND.text}">${escapeHtml(text)}</p>`;
}

/** A section title over a thin rule, like the guide's numbered headings. */
export function heading2(text: string): string {
  return `<h2 style="margin:22px 0 10px;padding:0 0 6px;font-size:17px;font-weight:normal;color:${BRAND.white};border-bottom:1px solid ${BRAND.rule}">${escapeHtml(text)}</h2>`;
}

/** A link on the blue page. */
export function link(href: string, label: string): string {
  return `<a href="${escapeHtml(href)}" style="color:${BRAND.white};text-decoration:underline">${escapeHtml(label)}</a>`;
}

/** The pale pill button. */
export function button(href: string, label: string): string {
  return `<p style="margin:6px 0 18px"><a href="${escapeHtml(href)}" style="display:inline-block;padding:10px 22px;background:${BRAND.cell1};color:${BRAND.ink};font-weight:bold;text-decoration:none;border-radius:999px">${escapeHtml(label)}</a></p>`;
}

/** A rounded card, for the line that matters most. `html` must already be escaped. */
export function callout(html: string): string {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 16px;border-collapse:separate"><tr><td bgcolor="${BRAND.card}" style="background:${BRAND.card};border-radius:10px;padding:12px 16px;color:${BRAND.white}">${html}</td></tr></table>`;
}

/** Rows on pale blue, like the guide's tables: each a line of text, a link where there is one. */
export function rows(items: { text: string; href: string | null }[]): string {
  if (items.length === 0) return '';
  const cells = items
    .map((item, i) => {
      const bg = i % 2 === 0 ? BRAND.cell1 : BRAND.cell2;
      const body = item.href
        ? `<a href="${escapeHtml(item.href)}" style="color:${BRAND.ink};text-decoration:underline">${escapeHtml(item.text)}</a>`
        : escapeHtml(item.text);
      return `<tr><td bgcolor="${bg}" style="background:${bg};color:${BRAND.ink};padding:9px 12px;font-size:14px;line-height:1.4;border-bottom:1px solid #c4d0e6">${body}</td></tr>`;
    })
    .join('');
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 14px;border-collapse:collapse">${cells}</table>`;
}

export type BrandedEmail = {
  lang: Lang;
  /** The small capitalised line above the title ("Daily reminders"). */
  kicker: string;
  title: string;
  /** Already-escaped HTML, built with the helpers above. */
  body: string;
  /** The line at the foot of the email. */
  footer: string;
};

/** A whole email in the house style. */
export function brandedEmail(e: BrandedEmail): string {
  const name = escapeHtml(t(e.lang, 'app.name'));
  const pill = escapeHtml(t(e.lang, 'app.short_name'));
  return `<!doctype html>
<html lang="${e.lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light only"><meta name="supported-color-schemes" content="light"><title>${escapeHtml(e.title)}</title></head>
<body style="margin:0;padding:0;background:${BRAND.page}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${BRAND.page}" style="background:${BRAND.page}"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;font-family:${BRAND.font};font-size:16px;line-height:1.5;color:${BRAND.text}">
<tr><td style="padding:0 0 8px;border-bottom:1px solid ${BRAND.rule}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
<td style="font-size:12px;color:${BRAND.muted}"><span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${BRAND.cell1};vertical-align:middle;margin-right:8px"></span>${name}</td>
<td align="right"><span style="display:inline-block;padding:3px 12px;border-radius:999px;background:${BRAND.cell1};color:${BRAND.ink};font-size:12px;font-weight:bold;white-space:nowrap">${pill}</span></td>
</tr></table></td></tr>
<tr><td style="padding:22px 0 0;font-size:12px;letter-spacing:0.12em;text-transform:uppercase;color:${BRAND.muted}">${escapeHtml(e.kicker)}</td></tr>
<tr><td style="padding:4px 0 16px"><h1 style="margin:0;font-size:24px;line-height:1.2;font-weight:normal;color:${BRAND.white}">${escapeHtml(e.title)}</h1></td></tr>
<tr><td>${e.body}</td></tr>
<tr><td style="padding:14px 0 0;border-top:1px solid ${BRAND.rule};font-size:12px;line-height:1.5;color:${BRAND.muted}">${escapeHtml(e.footer)}</td></tr>
</table></td></tr></table>
</body></html>`;
}
