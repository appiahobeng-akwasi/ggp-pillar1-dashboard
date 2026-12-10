// What the app shell (sidebar and top bar) needs for the signed-in person: which links they
// see, and the counts beside Approvals and Notices (docs/08 section 2).
import type { MessageKey } from '../i18n';
import type { AuthClaims } from './auth';
import { BULK_ROLES } from './bulk/roles';
import { asUser } from './server-db';

export const APPROVER_ROLES = ['super_admin', 'programme_admin', 'reform_lead', 'merl_officer'];
// Viewers never send updates, so they have no data quality record.
const VIEWER_ROLES = ['viewer_internal', 'viewer_counterpart'];

export type Access = { internal: boolean; admin: boolean; approver: boolean; bulk: boolean; sends: boolean };

export function accessFor(role: string): Access {
  return {
    // Counterparts see Executive and Pathway, and Risks and Governance for their own reforms
    // (proposed, decision 149); Reviews, Portfolio's readiness and MERL stay with programme staff.
    internal: role !== 'viewer_counterpart',
    admin: role === 'programme_admin' || role === 'super_admin',
    approver: APPROVER_ROLES.includes(role),
    bulk: BULK_ROLES.includes(role),
    sends: !VIEWER_ROLES.includes(role),
  };
}

/** Icons the left menu uses. Icon.astro checks each name against its own list. */
type NavIcon = 'items' | 'approvals' | 'upload' | 'someone' | 'reviews' | 'executive' | 'portfolio' | 'pathway' | 'gantt' | 'connections' | 'risks' | 'merl' | 'governance' | 'data' | 'people' | 'activity' | 'file' | 'jobs' | 'errors' | 'play' | 'book';
export type NavLink = { href: string; key: MessageKey; icon: NavIcon };
export type NavGroups = { work: NavLink[]; views: NavLink[]; admin: NavLink[]; help: NavLink[] };

/**
 * The left menu for this person. The sidebar draws it and the Help page (/help) describes it, so
 * both read this one list and cannot drift apart.
 */
export function navLinks(access: Access): NavGroups {
  const when = (show: boolean, link: NavLink): NavLink[] => (show ? [link] : []);
  return {
    work: [
      { href: '/my-items', key: 'nav.my_items', icon: 'items' },
      ...when(access.approver, { href: '/approvals', key: 'nav.approvals', icon: 'approvals' }),
      ...when(access.bulk, { href: '/uploads', key: 'nav.uploads', icon: 'upload' }),
      ...when(access.admin, { href: '/on-behalf', key: 'nav.on_behalf', icon: 'someone' }),
      ...when(access.internal, { href: '/reviews', key: 'nav.reviews', icon: 'reviews' }),
    ],
    views: [
      { href: '/executive', key: 'nav.executive', icon: 'executive' },
      // The executive report to print, save as PDF or download as PowerPoint (decision 178): programme staff only.
      ...when(access.internal, { href: '/reports/executive', key: 'nav.executive_report', icon: 'reviews' }),
      // Portfolio and MERL are for programme staff only (decision 103). Institutional viewers also
      // get Risks and Governance, for their own reforms (proposed, decision 149).
      ...when(access.internal, { href: '/portfolio', key: 'nav.portfolio', icon: 'portfolio' }),
      { href: '/pathway', key: 'nav.pathway', icon: 'pathway' },
      // The Gantt chart of each reform's activities and milestones (decision 204), for everyone.
      { href: '/gantt', key: 'nav.gantt', icon: 'gantt' },
      { href: '/connections', key: 'nav.connections', icon: 'connections' },
      { href: '/risks', key: 'nav.risks', icon: 'risks' },
      ...when(access.internal, { href: '/merl', key: 'nav.merl', icon: 'merl' }),
      { href: '/governance', key: 'nav.governance', icon: 'governance' },
    ],
    admin: access.admin
      ? [
          { href: '/admin/data-quality', key: 'nav.data_quality', icon: 'data' },
          { href: '/admin/users', key: 'nav.people_access', icon: 'people' },
          { href: '/admin/activity', key: 'nav.activity', icon: 'activity' },
          { href: '/admin/files', key: 'nav.files', icon: 'file' },
          { href: '/admin/jobs', key: 'nav.jobs', icon: 'jobs' },
          { href: '/admin/errors', key: 'nav.errors', icon: 'errors' },
        ]
      : [],
    // Everyone: the getting-started tour and the user guide to download (decision 174).
    help: [
      { href: '/start', key: 'nav.tour', icon: 'play' },
      { href: '/guide', key: 'nav.user_guide', icon: 'book' },
    ],
  };
}

/** Getting started (decision 80): what this person has done so far, from their own records. */
export type GettingStarted = { sent: boolean; evidence: boolean; reviewed: boolean };
export type ShellCounts = { approvals: number; unread: number; started: GettingStarted | null };

/**
 * Routes that render the full signed-in shell (sidebar + top bar) on GET and do not mutate counts
 * on read. Excluded routes either redirect, use focus mode (no sidebar/top bar), return files/JSON,
 * or mark notices read on GET (/notices).
 */
export function shouldPrefetchShellCounts(method: string, pathname: string): boolean {
  if (method !== 'GET') return false;
  // The home page (/home, decision 193) is a shell page; the bare address only redirects (decision 200).
  if (pathname === '/' || pathname === '/notices' || pathname === '/healthz' || pathname === '/sign-in') return false;
  if (
    pathname.startsWith('/api/') ||
    pathname.startsWith('/auth/') ||
    pathname.startsWith('/items/') ||
    pathname.startsWith('/records/') ||
    pathname.startsWith('/evidence/')
  ) {
    return false;
  }
  if (/^\/(reports|reviews)\/.+\/(download|pptx|print)\/?$/.test(pathname)) return false;
  if (/^\/approvals\/[^/]+\/file\/?$/.test(pathname)) return false;
  if (/^\/uploads\/([^/]+\/gaps\.csv|template\.xlsx)\/?$/.test(pathname)) return false;
  if (pathname === '/admin/activity.csv' || pathname === '/admin/files.csv') return false;
  if (/^\/admin\/files\/(batch|publication)\/[^/]+\/?$/.test(pathname)) return false;
  return true;
}

export async function shellCounts(claims: AuthClaims, access: Access): Promise<ShellCounts> {
  return asUser(claims, async (db) => {
    // Only approvers see the approvals link, so only they pay for counting; only people who send
    // updates get the checklist. One round trip for the whole shell.
    const { rows } = await db.query<{ approvals: number; unread: number; sent: boolean | null; evidence: boolean | null; reviewed: boolean | null }>(
      `select case when $1 then (select count(*)::int from approvable_submissions()) else 0 end as approvals,
              (select count(*)::int from notification_log where person_id = (me()).person_id and channel = 'in_app' and read_at is null) as unread,
              case when $2 then exists (select 1 from submissions where submitted_by = (me()).user_id
                                         and status in ('proposed', 'approved', 'returned', 'applied')) end as sent,
              case when $2 then exists (select 1 from evidence_uploads where uploaded_by = (me()).user_id) end as evidence,
              case when $2 and $1 then exists (select 1 from submissions where reviewer = (me()).user_id) end as reviewed`,
      [access.approver, access.sends],
    );
    const row = rows[0];
    if (!row) return { approvals: 0, unread: 0, started: null };
    return {
      approvals: row.approvals,
      unread: row.unread,
      started: access.sends ? { sent: row.sent === true, evidence: row.evidence === true, reviewed: row.reviewed === true } : null,
    };
  });
}
