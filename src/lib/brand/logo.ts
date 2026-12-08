// The programme's logo, Croissance Verte | RDC (decision 186; it replaced the government's logo
// of decision 182). One place for it, so the sign-in pages, Executive, the report, the review pack,
// the slides and the emails all show the same thing. The logo is never recoloured: on a light page
// it stands on its own; on a green page or in the dark theme it sits on a white card, so its
// greens and the UK flag in the mark stay as designed.
import { t, type Lang } from '../../i18n';
import { LOGO_SIZE } from './logo-data';

export const LOGO_SRC = '/brand/croissance-verte.webp';
/** The round mark alone, for the menu when it collapses to icons at tablet width, where the full logo does not fit. */
export const LOGO_MARK_SRC = '/brand/croissance-verte-mark.webp';
/** The PNG emails link to: some email clients cannot show WebP. */
export const LOGO_PNG_PATH = '/brand/croissance-verte.png';
export { LOGO_SIZE };

const escape = (text: string): string => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** What a screen reader hears for the logo. */
export const logoAlt = (lang: Lang): string => t(lang, 'logo.alt');

/**
 * The logo on its white card, as HTML, for the report and review pack (which allow classes and
 * data images only). Its height comes from the class.
 */
export function logoCardHtml(lang: Lang, src: string): string {
  return `<div class="cv-logo"><img src="${src}" alt="${escape(logoAlt(lang))}" width="${LOGO_SIZE.width}" height="${LOGO_SIZE.height}"></div>`;
}
