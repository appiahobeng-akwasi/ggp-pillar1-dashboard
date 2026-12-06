// The getting-started tour (decision 174): a short walk through the dashboard for a first-time
// user, one screen per step, cut to what their role can do. Each step has a real screenshot (from
// the walkthrough guide's capture, in the reader's language), a title, a few lines and a link to
// the page itself. The narrated video tells the same steps. Who may do what still comes from the
// lists the menu and the Help page use (helpAccess), so the tour never shows a page someone
// cannot open. Pure.
import type { MessageKey } from '../i18n';
import type { Lang } from '../i18n';
import { helpAccess } from './help';
import edition from './guide-edition.json';

/** A new edition must bypass the browser’s week-long cache of training assets. */
export const trainingAssetHref = (path: string): string => `${path}?v=${edition.date}`;

/** The cookie that remembers, on this device, that the tour was finished or put aside. */
export const TOUR_COOKIE = 'tour';
export type TourState = 'done' | 'later';
export const isTourState = (value: unknown): value is TourState => value === 'done' || value === 'later';

export type TourStep = {
  /** Stable name, used in the address (/start?step=executive) and the test IDs. */
  id: string;
  title: MessageKey;
  body: MessageKey;
  /** Screenshot file name under /tour/<lang>/, without extension. Null for the first and last steps. */
  shot: string | null;
  /** The page the step is about, to open it for real. */
  href: string | null;
};

const step = (id: string, shot: string | null, href: string | null): TourStep => ({
  id,
  title: `tour.${id}_title` as MessageKey,
  body: `tour.${id}_body` as MessageKey,
  shot,
  href,
});

/** The steps for one person, in order. */
export function tourSteps(role: string): TourStep[] {
  const a = helpAccess(role);
  return [
    step('welcome', null, null),
    // The home page (decision 193) comes straight after the welcome: the house in the top bar opens it
    // from any page. Signing in lands on Executive (decision 200), which has its own step below.
    step('home', 'home', '/home'),
    step('layout', '05-shell', null),
    ...(a.proposes ? [step('my_items', '10-my-items', '/my-items'), step('update', '13-update-card-form', '/my-items'), step('evidence', '14a-queued-evidence', '/my-items')] : []),
    ...(a.approver ? [step('approvals', '20-approvals', '/approvals')] : []),
    step('executive', '30-executive', '/executive'),
    step('pathway', '32-pathway', '/pathway'),
    step('gantt', '46-gantt', '/gantt'),
    ...(a.proposes ? [step('gantt_review', '48-gantt-review', '/gantt')] : []),
    step('risks', '35-risks', '/risks'),
    step('decisions', '41-governance', '/governance'),
    step('notices', '26-notices', '/notices'),
    // Installing happens in the browser's own menus, so its picture is the guide's install page.
    step('install', 'install', null),
    step('finish', null, null),
  ];
}

/** The step to show: by its name in the address, else the first. */
export function currentStep(steps: TourStep[], wanted: string | null): { step: TourStep; index: number } {
  const index = Math.max(0, steps.findIndex((s) => s.id === wanted));
  return { step: steps[index]!, index };
}

/** The user guide as a file, in each language: built from the walkthrough guide (decision 174). */
export const GUIDE_FILES: Record<Lang, string> = {
  en: '/guides/GGP_Component1_Dashboard_User_Guide_EN.pdf',
  fr: '/guides/GGP_Composante1_Tableau_de_bord_Guide_utilisateur_FR.pdf',
};

/** The narrated tour video and its captions, in each language. */
export const TOUR_VIDEO: Record<Lang, { video: string; captions: string; poster: string }> = {
  en: { video: '/tour/tour-en.mp4', captions: '/tour/tour-en.vtt', poster: '/tour/en/poster.jpg' },
  fr: { video: '/tour/tour-fr.mp4', captions: '/tour/tour-fr.vtt', poster: '/tour/fr/poster.jpg' },
};
