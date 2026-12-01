// The house style of everything the dashboard sends, in the green of the user guides (decision 171;
// decision 186 put it back after decision 183's government blue): a green page, light text, a running
// header with the programme's logo (decision 186) and the "GGP Component 1" pill, a small capitalised kicker, rules
// under headings, pale green rows and rounded cards. Email clients ignore style sheets, so it is all tables and inline
// styles, with no web fonts or scripts. The one image is the logo, on a white card, linked from the dashboard (12 KB,
// PNG because some email clients cannot show WebP, and linked because most will not show an image carried inside the
// email). When images are off, the card shows the logo's name instead. Pure.
import { t, type Lang } from '../../i18n';
import { LOGO_PNG_PATH, LOGO_SIZE } from '../brand/logo';

/** The guide palette. The review pack's style sheet (src/styles/pack.css) uses the same values. */
export const BRAND = {
  page: '#28483c',
  deep: '#1f3d32',
  card: '#345647',
  rule: '#6f8f80',
  text: '#e6eee9',
  muted: '#b9cbc1',
  white: '#ffffff',
  cell1: '#e4ece7',
  cell2: '#d8e4dc',
  ink: '#1f3d32',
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

/** A link on the green page. */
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

/** Rows on pale green, like the guide's tables: each a line of text, a link where there is one. */
export function rows(items: { text: string; href: string | null }[]): string {
  if (items.length === 0) return '';
  const cells = items
    .map((item, i) => {
      const bg = i % 2 === 0 ? BRAND.cell1 : BRAND.cell2;
      const body = item.href
        ? `<a href="${escapeHtml(item.href)}" style="color:${BRAND.ink};text-decoration:underline">${escapeHtml(item.text)}</a>`
        : escapeHtml(item.text);
      return `<tr><td bgcolor="${bg}" style="background:${bg};color:${BRAND.ink};padding:9px 12px;font-size:14px;line-height:1.4;border-bottom:1px solid #c4d3ca">${body}</td></tr>`;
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
  /** The dashboard's address, where the logo is loaded from. */
  baseUrl: string;
};

/** Where an email loads the logo from. */
export const emailLogoUrl = (baseUrl: string): string => `${baseUrl.replace(/\/+$/, '')}${LOGO_PNG_PATH}`;

/** The programme's logo on a white card (decision 186), so its colours stay as designed on the green page. */
export function emailLogo(lang: Lang, baseUrl: string): string {
  const h = 44;
  const w = Math.round((h * LOGO_SIZE.width) / LOGO_SIZE.height);
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate"><tr>
<td bgcolor="${BRAND.white}" style="background:${BRAND.white};border-radius:8px;padding:6px 12px"><img src="${escapeHtml(emailLogoUrl(baseUrl))}" width="${w}" height="${h}" alt="${escapeHtml(t(lang, 'logo.alt'))}" style="display:block;width:${w}px;height:${h}px;border:0;color:${BRAND.ink};font-size:12px;font-weight:bold"></td>
</tr></table>`;
}

/** A whole email in the house style. */
export function brandedEmail(e: BrandedEmail): string {
  const pill = escapeHtml(t(e.lang, 'app.short_name'));
  return `<!doctype html>
<html lang="${e.lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light only"><meta name="supported-color-schemes" content="light"><title>${escapeHtml(e.title)}</title></head>
<body style="margin:0;padding:0;background:${BRAND.page}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${BRAND.page}" style="background:${BRAND.page}"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;font-family:${BRAND.font};font-size:16px;line-height:1.5;color:${BRAND.text}">
<tr><td style="padding:0 0 12px;border-bottom:1px solid ${BRAND.rule}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
<td valign="middle">${emailLogo(e.lang, e.baseUrl)}</td>
<td align="right" valign="middle"><span style="display:inline-block;padding:3px 12px;border-radius:999px;background:${BRAND.cell1};color:${BRAND.ink};font-size:12px;font-weight:bold;white-space:nowrap">${pill}</span></td>
</tr></table></td></tr>
<tr><td style="padding:22px 0 0;font-size:12px;letter-spacing:0.12em;text-transform:uppercase;color:${BRAND.muted}">${escapeHtml(e.kicker)}</td></tr>
<tr><td style="padding:4px 0 16px"><h1 style="margin:0;font-size:24px;line-height:1.2;font-weight:normal;color:${BRAND.white}">${escapeHtml(e.title)}</h1></td></tr>
<tr><td>${e.body}</td></tr>
<tr><td style="padding:14px 0 0;border-top:1px solid ${BRAND.rule};font-size:12px;line-height:1.5;color:${BRAND.muted}">${escapeHtml(e.footer)}</td></tr>
</table></td></tr></table>
</body></html>`;
}
