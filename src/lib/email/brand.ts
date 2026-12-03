// The house style of everything the dashboard sends, in the green of the user guides (decisions 171
// and 186), made richer in decision 201: on the green page, a white letterhead with the programme's
// logo and the "GGP Component 1" pill, a thin leaf-green line, a deep green band with a small
// capitalised kicker and the title, then the message on a lighter green card with a white button,
// and a footer under the card. Email clients ignore style sheets, so it is all tables and inline
// styles, with no web fonts or scripts. The one image is the logo, linked from the dashboard (5 KB,
// PNG because some email clients cannot show WebP, and linked because most will not show an image
// carried inside the email). When images are off, the letterhead shows the logo's name instead. Pure.
import { t, type Lang } from '../../i18n';
import { LOGO_PNG_PATH, LOGO_SIZE } from '../brand/logo';

/**
 * The guide palette. The review pack's style sheet (src/styles/pack.css) uses the same values;
 * `leaf` and `lime` are the emails' accents, taken from the greens of the programme's logo.
 */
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
  leaf: '#8fb15a',
  lime: '#c5dc9a',
  font: 'Arial,Helvetica,sans-serif',
} as const;

export const escapeHtml = (text: string): string => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** A paragraph of plain text. */
export function para(text: string, muted = false): string {
  return `<p style="margin:0 0 14px;color:${muted ? BRAND.muted : BRAND.text}">${escapeHtml(text)}</p>`;
}

/** A section title over a thin rule, like the guide's numbered headings. */
export function heading2(text: string, top = 22): string {
  return `<h2 style="margin:${top}px 0 12px;padding:0 0 8px;font-size:18px;line-height:1.3;font-weight:bold;color:${BRAND.white};border-bottom:1px solid ${BRAND.rule}">${escapeHtml(text)}</h2>`;
}

/** A small capitalised label on a dark pill, such as the language of a part of the email. */
export function tag(text: string): string {
  return `<p style="margin:0 0 4px"><span style="display:inline-block;padding:3px 11px;border-radius:999px;background:${BRAND.deep};color:${BRAND.lime};font-size:11px;font-weight:bold;letter-spacing:0.1em;text-transform:uppercase">${escapeHtml(text)}</span></p>`;
}

/** A thin rule across the card, between two parts of an email. */
export function divider(): string {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 24px"><tr><td height="1" bgcolor="${BRAND.rule}" style="height:1px;line-height:1px;font-size:0;background:${BRAND.rule}">&nbsp;</td></tr></table>`;
}

/** A link on the green card. */
export function link(href: string, label: string): string {
  return `<a href="${escapeHtml(href)}" style="color:${BRAND.white};text-decoration:underline">${escapeHtml(label)}</a>`;
}

/**
 * The white pill button. Its colour sits on a table cell as well as on the link, so email clients
 * that drop a link's padding and background (Outlook on Windows) still show a white button.
 */
export function button(href: string, label: string): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 20px;border-collapse:separate"><tr><td bgcolor="${BRAND.white}" style="background:${BRAND.white};border-radius:999px"><a href="${escapeHtml(href)}" style="display:inline-block;padding:13px 30px;font-family:${BRAND.font};font-size:16px;line-height:1.2;font-weight:bold;color:${BRAND.ink};text-decoration:none;border-radius:999px">${escapeHtml(label)}</a></td></tr></table>`;
}

/** A deep green card with a leaf-green edge, for the line that matters most. `html` must already be escaped. */
export function callout(html: string): string {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 18px;border-collapse:separate"><tr><td bgcolor="${BRAND.deep}" style="background:${BRAND.deep};border-left:4px solid ${BRAND.leaf};border-radius:10px;padding:14px 18px;color:${BRAND.white}">${html}</td></tr></table>`;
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
      return `<tr><td bgcolor="${bg}" style="background:${bg};color:${BRAND.ink};padding:11px 14px;font-size:14px;line-height:1.45;border-bottom:1px solid #c4d3ca">${body}</td></tr>`;
    })
    .join('');
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 16px;border-collapse:collapse">${cells}</table>`;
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

/** Height of the logo in the letterhead, in pixels: the source is 142 px tall, so it stays sharp on a high-density screen. */
export const EMAIL_LOGO_HEIGHT = 56;

/** The programme's logo for the white letterhead (decision 186), so its colours stay as designed. */
export function emailLogo(lang: Lang, baseUrl: string): string {
  const h = EMAIL_LOGO_HEIGHT;
  const w = Math.round((h * LOGO_SIZE.width) / LOGO_SIZE.height);
  return `<img src="${escapeHtml(emailLogoUrl(baseUrl))}" width="${w}" height="${h}" alt="${escapeHtml(t(lang, 'logo.alt'))}" style="display:block;margin:0 auto;width:${w}px;height:${h}px;border:0;outline:none;color:${BRAND.ink};font-family:${BRAND.font};font-size:14px;font-weight:bold;line-height:${h}px">`;
}

/** A whole email in the house style. */
export function brandedEmail(e: BrandedEmail): string {
  const pill = escapeHtml(t(e.lang, 'app.short_name'));
  return `<!doctype html>
<html lang="${e.lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light only"><meta name="supported-color-schemes" content="light"><title>${escapeHtml(e.title)}</title></head>
<body style="margin:0;padding:0;background:${BRAND.page}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${BRAND.page}" style="background:${BRAND.page}"><tr><td align="center" style="padding:28px 12px 36px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;font-family:${BRAND.font};font-size:16px;line-height:1.5;color:${BRAND.text};border-collapse:separate">
<tr><td align="center" bgcolor="${BRAND.white}" style="background:${BRAND.white};border-radius:16px 16px 0 0;padding:28px 24px 20px">${emailLogo(e.lang, e.baseUrl)}
<p style="margin:14px 0 0"><span style="display:inline-block;padding:4px 14px;border-radius:999px;background:${BRAND.cell1};color:${BRAND.ink};font-size:12px;font-weight:bold;letter-spacing:0.02em;white-space:nowrap">${pill}</span></p></td></tr>
<tr><td height="5" bgcolor="${BRAND.leaf}" style="height:5px;line-height:5px;font-size:0;background:${BRAND.leaf}">&nbsp;</td></tr>
<tr><td bgcolor="${BRAND.deep}" style="background:${BRAND.deep};padding:28px 32px 26px">
<p style="margin:0;font-size:12px;line-height:1.4;font-weight:bold;letter-spacing:0.14em;text-transform:uppercase;color:${BRAND.lime}">${escapeHtml(e.kicker)}</p>
<h1 style="margin:8px 0 0;font-size:26px;line-height:1.25;font-weight:bold;color:${BRAND.white}">${escapeHtml(e.title)}</h1></td></tr>
<tr><td bgcolor="${BRAND.card}" style="background:${BRAND.card};border-radius:0 0 16px 16px;padding:28px 32px 14px">${e.body}</td></tr>
<tr><td align="center" style="padding:22px 24px 0;font-size:12px;line-height:1.6;color:${BRAND.muted}">${escapeHtml(e.footer)}</td></tr>
</table></td></tr></table>
</body></html>`;
}
