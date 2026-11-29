// The government's logo (the "Marque État Congolais", charte graphique du Gouvernement, Feb 2022):
// the emblem (Bloc-armoirie) on the left, the State line (Ligne d'État, blue, yellow and red in equal
// thirds, top to bottom) and the official name (intitulé officiel) in capitals. One place for it, so
// the sign-in page, the Executive page, the report and the slides all draw the same thing.
//
// The design is the approved charte, sent by the Project Lead. The emblem is taken from the charte
// itself (p. 23). The name beside it is the programme's, in the reader's language (gov.title_* in
// the catalogues), as the charte allows for a government programme or action (p. 14).
import { t, type Lang } from '../../i18n';

/** The flag colours of the State line, as the charte gives them for the web (p. 26). */
export const STATE_LINE = { blue: '#0095c9', yellow: '#fff24b', red: '#db3832' } as const;

export const EMBLEM_SRC = { colour: '/brand/gov-emblem.webp', white: '/brand/gov-emblem-white.webp' } as const;

const escape = (text: string): string => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** The name, one line each, at most five (charte p. 19). */
export function govTitleLines(lang: Lang): string[] {
  return [t(lang, 'gov.title_1'), t(lang, 'gov.title_2')].filter(Boolean);
}

/** What a screen reader hears for the whole logo. */
export function govLabel(lang: Lang): string {
  return `${t(lang, 'gov.emblem_label')}: ${govTitleLines(lang).join(' ')}`;
}

/**
 * The logo as HTML, for the report and its downloaded file (which allow classes and data images
 * only). Sizes come from the class: the State line is the emblem's height, its width is the unit
 * X, with 4X either side (charte pp. 10 to 11).
 */
export function govLockupHtml(lang: Lang, emblemSrc: string, tone: 'colour' | 'white'): string {
  const lines = govTitleLines(lang)
    .map((l) => `<span>${escape(l)}</span>`)
    .join('');
  return `<div class="gov-lockup gov-${tone}" role="img" aria-label="${escape(govLabel(lang))}"><img class="gov-emblem" src="${emblemSrc}" alt="" width="64" height="64"><span class="gov-line" aria-hidden="true"><i></i><i></i><i></i></span><span class="gov-title" aria-hidden="true">${lines}</span></div>`;
}

/** The tricolour strip along the foot of a printed page (charte pp. 29 to 41). */
export const GOV_STRIP_HTML = '<div class="gov-strip" aria-hidden="true"><i></i><i></i><i></i></div>';
