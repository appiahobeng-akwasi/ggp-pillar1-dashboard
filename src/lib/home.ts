// The home page (decision 193): a search box with suggestions, the pages most used in each role,
// the dashboard's services grouped by area, what is featured, recent activity and the rest. Laid
// out the way GOV.UK lays out its home page, in the dashboard's own design.
//
// Who may open what is not decided here. It comes from the lists the rest of the app uses
// (accessFor and navLinks in shell.ts, mayPropose, mayRecord, the evidence validators), so the
// home page never offers a page its reader cannot open. The database still decides what anyone
// may see once there.
import { t, type Lang, type MessageKey } from '../i18n';
import { VALIDATOR_ROLES } from './evidence/validate';
import { helpAccess, type HelpAccess } from './help';
import { bestOf, matchRecord, prepareQuery, type Match } from './fuzzy';
import { hitHref, kindLabel, MIN_QUERY, type SearchHit } from './search';

export type HomeAccess = HelpAccess & {
  /** May validate evidence (/evidence). */
  validates: boolean;
  /** Has the "My reforms" tab of My items: administrators and reform leads. */
  reforms: boolean;
};

export function homeAccess(role: string): HomeAccess {
  return {
    ...helpAccess(role),
    validates: (VALIDATOR_ROLES as readonly string[]).includes(role),
    reforms: ['super_admin', 'programme_admin', 'reform_lead'].includes(role),
  };
}

// ---- Links ------------------------------------------------------------------------------------

type Gate = (a: HomeAccess) => boolean;
const everyone: Gate = () => true;
const internal: Gate = (a) => a.internal;

/** Every page the home page may point to, with who may open it. */
const LINKS = {
  my_items: { href: '/my-items', key: 'nav.my_items', when: everyone },
  my_reforms: { href: '/my-items?tab=reforms', key: 'home.link_my_reforms', when: (a) => a.reforms },
  add_record: { href: '/items/deliverable/new', key: 'new.add_record', when: (a) => a.proposes },
  approvals: { href: '/approvals', key: 'nav.approvals', when: (a) => a.approver },
  updates_waiting: { href: '/approvals', key: 'home.link_updates_waiting', when: (a) => a.approver },
  confirmations: { href: '/approvals?show=confirmations', key: 'approvals.filter_confirmations', when: (a) => a.approver },
  on_behalf: { href: '/on-behalf', key: 'items.action_on_behalf', when: (a) => a.admin },
  uploads: { href: '/uploads', key: 'nav.uploads', when: (a) => a.bulk },
  upload_new: { href: '/uploads', key: 'new.upload', when: (a) => a.bulk },
  upload_history: { href: '/uploads', key: 'home.link_upload_history', when: (a) => a.bulk },
  reviews: { href: '/reviews', key: 'reviews.title', when: internal },
  review_calendar: { href: '/governance?tab=reviews', key: 'home.link_review_calendar', when: internal },
  executive: { href: '/executive', key: 'nav.executive', when: everyone },
  executive_report: { href: '/reports/executive', key: 'nav.executive_report', when: internal },
  portfolio: { href: '/portfolio', key: 'nav.portfolio', when: internal },
  pathway: { href: '/pathway', key: 'nav.pathway', when: everyone },
  gantt: { href: '/gantt', key: 'nav.gantt', when: everyone },
  risks: { href: '/risks', key: 'nav.risks', when: everyone },
  risk_register: { href: '/risks', key: 'home.link_risk_register', when: everyone },
  heatmap: { href: '/risks?tab=heatmap', key: 'risks.tab_heatmap', when: everyone },
  bottlenecks: { href: '/risks?tab=bottlenecks', key: 'risks.tab_bottlenecks', when: internal },
  add_risk: { href: '/records/risk/new', key: 'new.add_risk', when: (a) => a.records },
  decisions: { href: '/governance?tab=decisions', key: 'governance.tab_decisions', when: everyone },
  actions: { href: '/governance?tab=actions', key: 'reviews.actions', when: everyone },
  record_decision: { href: '/records/decision/new', key: 'new.record_decision', when: (a) => a.records },
  adaptations: { href: '/governance?tab=adaptations', key: 'governance.adaptations', when: internal },
  evidence: { href: '/evidence', key: 'evidence.validation_title', when: (a) => a.validates },
  attach_evidence: { href: '/my-items', key: 'home.link_attach_evidence', when: (a) => a.sends },
  merl: { href: '/merl', key: 'nav.merl', when: internal },
  indicators: { href: '/merl', key: 'merl.indicators', when: internal },
  breakdowns: { href: '/merl?tab=breakdowns', key: 'merl.breakdowns', when: internal },
  learning: { href: '/merl?tab=learning', key: 'merl.learning', when: internal },
  users: { href: '/admin/users', key: 'nav.people_access', when: (a) => a.admin },
  data_quality: { href: '/admin/data-quality', key: 'nav.data_quality', when: (a) => a.admin },
  admin_all: { href: '/admin', key: 'home.link_admin_all', when: (a) => a.admin },
  notices: { href: '/notices', key: 'nav.notices', when: everyone },
  account: { href: '/account', key: 'nav.account', when: everyone },
  my_data_quality: { href: '/my-data-quality', key: 'nav.my_data_quality', when: (a) => a.sends },
  help: { href: '/help', key: 'help_page.menu_link', when: everyone },
  tour: { href: '/start', key: 'guide.tour_link', when: everyone },
  guide: { href: '/guide', key: 'nav.user_guide', when: everyone },
  rules: { href: '/rules', key: 'rules_ref.help_link', when: everyone },
  search: { href: '/search', key: 'search.title', when: everyone },
  about: { href: '/about', key: 'about.title', when: everyone },
} satisfies Record<string, { href: string; key: MessageKey; when: Gate }>;

export type LinkId = keyof typeof LINKS;
export type HomeLink = { id: LinkId; href: string; key: MessageKey };

/** The links this person may open, in the order given; the others are left out. */
export function linksFor(access: HomeAccess, ids: readonly LinkId[]): HomeLink[] {
  return ids.filter((id) => LINKS[id].when(access)).map((id) => ({ id, href: LINKS[id].href, key: LINKS[id].key }));
}

// ---- Popular ----------------------------------------------------------------------------------

/**
 * The pages each role uses most, most used first. The dashboard keeps no record of page visits,
 * so these follow what each role is there to do (docs/01 section 5): people who send updates
 * start from their items, approvers from Approvals, readers from the views.
 */
const POPULAR: Record<string, LinkId[]> = {
  super_admin: ['approvals', 'gantt', 'users', 'data_quality', 'executive_report', 'uploads'],
  programme_admin: ['approvals', 'gantt', 'users', 'on_behalf', 'executive_report', 'uploads'],
  reform_lead: ['my_items', 'approvals', 'gantt', 'pathway', 'risks', 'uploads'],
  contributor: ['my_items', 'gantt', 'pathway', 'executive', 'my_data_quality', 'help'],
  merl_officer: ['approvals', 'merl', 'evidence', 'uploads', 'gantt', 'my_items'],
  viewer_internal: ['executive', 'gantt', 'pathway', 'portfolio', 'risks', 'merl'],
  viewer_counterpart: ['executive', 'gantt', 'pathway', 'risks', 'decisions', 'help'],
};
const POPULAR_OTHERS: LinkId[] = ['executive', 'gantt', 'pathway', 'help'];
export const POPULAR_MAX = 6;

export function popularLinks(role: string, access: HomeAccess = homeAccess(role)): HomeLink[] {
  return linksFor(access, POPULAR[role] ?? POPULAR_OTHERS).slice(0, POPULAR_MAX);
}

// ---- Services and information -----------------------------------------------------------------

/** Icons the cards use. Icon.astro checks each name against its own list. */
type ServiceIcon = 'pathway' | 'items' | 'risks' | 'governance' | 'paperclip' | 'merl' | 'reviews' | 'upload' | 'approvals' | 'executive' | 'help' | 'admin';
export type ServiceGroup = { id: string; icon: ServiceIcon; title: MessageKey; text: MessageKey; links: HomeLink[] };

/** At most this many links under a card; the first ones the reader may open. */
export const SERVICE_LINKS_MAX = 3;

const SERVICES: { id: string; icon: ServiceIcon; title: MessageKey; text: MessageKey; links: LinkId[] }[] = [
  { id: 'reforms', icon: 'pathway', title: 'home.svc_reforms', text: 'home.svc_reforms_text', links: ['pathway', 'gantt', 'portfolio', 'executive'] },
  { id: 'tasks', icon: 'items', title: 'home.svc_tasks', text: 'home.svc_tasks_text', links: ['my_items', 'my_reforms', 'add_record'] },
  { id: 'risks', icon: 'risks', title: 'home.svc_risks', text: 'home.svc_risks_text', links: ['risk_register', 'add_risk', 'heatmap', 'bottlenecks'] },
  { id: 'decisions', icon: 'governance', title: 'home.svc_decisions', text: 'home.svc_decisions_text', links: ['decisions', 'record_decision', 'actions', 'adaptations'] },
  { id: 'evidence', icon: 'paperclip', title: 'home.svc_evidence', text: 'home.svc_evidence_text', links: ['evidence', 'attach_evidence'] },
  { id: 'merl', icon: 'merl', title: 'home.svc_merl', text: 'home.svc_merl_text', links: ['indicators', 'breakdowns', 'learning'] },
  { id: 'reviews', icon: 'reviews', title: 'home.svc_reviews', text: 'home.svc_reviews_text', links: ['reviews', 'review_calendar'] },
  { id: 'uploads', icon: 'upload', title: 'home.svc_uploads', text: 'home.svc_uploads_text', links: ['upload_new', 'upload_history'] },
  { id: 'approvals', icon: 'approvals', title: 'home.svc_approvals', text: 'home.svc_approvals_text', links: ['updates_waiting', 'confirmations', 'on_behalf'] },
  { id: 'reports', icon: 'executive', title: 'home.svc_reports', text: 'home.svc_reports_text', links: ['executive', 'executive_report'] },
  { id: 'help', icon: 'help', title: 'home.svc_help', text: 'home.svc_help_text', links: ['help', 'tour', 'guide'] },
  { id: 'admin', icon: 'admin', title: 'home.svc_admin', text: 'home.svc_admin_text', links: ['users', 'data_quality', 'admin_all'] },
];

/** The cards this person gets: an area they can open nothing in is left out. */
export function serviceGroups(access: HomeAccess): ServiceGroup[] {
  return SERVICES.map((s) => ({ ...s, links: linksFor(access, s.links).slice(0, SERVICE_LINKS_MAX) })).filter((s) => s.links.length > 0);
}

// ---- More on the dashboard --------------------------------------------------------------------

export function moreLinks(access: HomeAccess): HomeLink[] {
  return linksFor(access, ['account', 'my_data_quality', 'notices', 'rules', 'search', 'about']);
}

// ---- Featured: what needs you -----------------------------------------------------------------

export type TodoCounts = { approvals: number; returned: number; stopped?: number; overdue: number; stale: number; unread: number };
export type Todo = { id: keyof TodoCounts; n: number; href: string; key: MessageKey };

/**
 * What needs this person, with how many, most pressing first. Only what applies to their role,
 * and only what is not zero: with nothing to do, the page says so in a sentence.
 */
export function todos(access: HomeAccess, counts: TodoCounts): Todo[] {
  const all: (Todo & { when: boolean })[] = [
    { id: 'approvals', n: counts.approvals, href: '/approvals', key: 'home.todo_approvals', when: access.approver },
    { id: 'returned', n: counts.returned, href: '/my-items#needs-action', key: 'home.todo_returned', when: access.sends },
    { id: 'stopped', n: counts.stopped ?? 0, href: '/my-items#needs-action', key: 'home.todo_stopped', when: access.sends },
    { id: 'overdue', n: counts.overdue, href: '/my-items?show=overdue', key: 'home.todo_overdue', when: access.sends },
    { id: 'stale', n: counts.stale, href: '/my-items?show=stale', key: 'home.todo_stale', when: access.sends },
    { id: 'unread', n: counts.unread, href: '/notices', key: 'home.todo_unread', when: true },
  ];
  return all.filter((x) => x.when && x.n > 0).map(({ when: _when, ...todo }) => todo);
}

// ---- Suggestions under the search box ---------------------------------------------------------

/** At most this many suggestions, of which at most PAGE_SUGGESTIONS are pages. */
export const SUGGEST_MAX = 8;
export const PAGE_SUGGESTIONS = 3;

export type Suggestion = { label: string; detail: string; href: string };

/** Lower case, without accents, so "decis" finds "Décisions". */
export const fold = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

/**
 * Pages this person may open whose name holds the text, names that start with it first. Every
 * link of the home page counts, so a page is found by the words the reader sees on it; a page
 * found under two names is offered once, under the first.
 */
export function pageSuggestions(lang: Lang, access: HomeAccess, q: string, max: number = PAGE_SUGGESTIONS): Suggestion[] {
  if (fold(q.trim()).length < MIN_QUERY) return [];
  // Forgiving, as the records are (decision 196): "aprovals" still offers Approvals.
  const query = prepareQuery(q);
  const seen = new Set<string>();
  const found: { s: Suggestion; match: Match }[] = [];
  for (const link of linksFor(access, Object.keys(LINKS) as LinkId[])) {
    if (seen.has(link.href)) continue;
    const label = t(lang, link.key);
    const match = matchRecord(query, { text: label });
    if (!match) continue;
    seen.add(link.href);
    found.push({ s: { label, detail: t(lang, 'home.suggest_page'), href: link.href }, match });
  }
  return bestOf(found)
    .sort((a, b) => b.match.score - a.match.score)
    .slice(0, max)
    .map((f) => f.s);
}

/** A record found by the search query, as a suggestion: its name, then its kind and ID. */
export function recordSuggestion(lang: Lang, hit: SearchHit): Suggestion {
  const detail = [kindLabel(lang, hit.kind), hit.id, ...(hit.reform ? [hit.reform] : []), ...(hit.is_sample ? [t(lang, 'views.sample')] : [])].join(' · ');
  return { label: hit.name, detail, href: hitHref(hit) };
}

/** Pages first (they are few and short), then records, SUGGEST_MAX in all. */
export function suggestions(lang: Lang, access: HomeAccess, q: string, hits: readonly SearchHit[]): Suggestion[] {
  const pages = pageSuggestions(lang, access, q);
  return [...pages, ...hits.map((h) => recordSuggestion(lang, h))].slice(0, SUGGEST_MAX);
}

// ---- Recent activity --------------------------------------------------------------------------

/** At most this many rows of recent activity. */
export const RECENT_MAX = 6;

/**
 * One row of recent activity, as the database gives it (src/lib/home-data.ts): an item whose
 * update was approved or confirmed (`update`), or a decision taken (`decision`). `day` is the
 * calendar day in Kinshasa; `at` the moment (a decision's is the start of its day).
 */
export type RecentRow = { event: 'update' | 'decision'; kind: string; id: string; name: string; reform: string | null; is_sample: boolean; day: string; at: string };
export type RecentEntry = { id: string; what: string; name: string; href: string; day: string; reform: string | null; sample: boolean };

/** What happened, in the reader's language ("Milestone MS-002 confirmed"), and where it opens. */
export function recentEntry(lang: Lang, row: RecentRow): RecentEntry {
  const what =
    row.event === 'decision'
      ? t(lang, 'home.recent_decision', { id: row.id })
      : t(lang, 'home.recent_update', { kind: kindLabel(lang, row.kind), id: row.id });
  return { id: row.id, what, name: row.name, href: hitHref(row), day: row.day, reform: row.reform, sample: row.is_sample };
}

const moment = (row: RecentRow) => Date.parse(row.at) || 0;

/** Newest first (a decision counts from the start of its day), then by ID. At most RECENT_MAX. */
export function recentEntries(lang: Lang, rows: readonly RecentRow[]): RecentEntry[] {
  return [...rows]
    .sort((a, b) => b.day.localeCompare(a.day) || moment(b) - moment(a) || a.id.localeCompare(b.id))
    .slice(0, RECENT_MAX)
    .map((row) => recentEntry(lang, row));
}
