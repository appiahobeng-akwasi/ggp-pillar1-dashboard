// What the Help page (/help) shows each person: the quick guide, cut to their role. A viewer is
// not shown how to approve or add a user; a government counterpart is shown nothing that names a
// page they cannot open (Portfolio, MERL, review packs); an administrator sees all of it.
//
// Who may do what is not decided here. It comes from the lists the rest of the app uses
// (accessFor and navLinks in shell.ts, mayPropose, mayRecord), and every button or page name in
// the text is filled in from the key that button or page uses, so the guide cannot drift from the
// real labels. The database still decides what anyone may actually do.
import { t, type Lang, type MessageKey } from '../i18n';
import { INVITE_HOURS } from './admin/invitation';
import { ROLES, type Role } from './admin/users';
import { RULE_SET_V1 } from './gate/rules';
import { mayRecord } from './record-server';
import { accessFor, navLinks, type Access, type NavLink } from './shell';
import { mayPropose } from './single-record-server';

export type HelpAccess = Access & {
  /** May send a change to a reform's records (the update card, a new record). */
  proposes: boolean;
  /** May add a risk or record a decision on screen. */
  records: boolean;
};

export function helpAccess(role: string): HelpAccess {
  return { ...accessFor(role), proposes: mayPropose({ role }), records: mayRecord({ role }) };
}

// ---- Text with names in it -------------------------------------------------------------------

/** A piece of a sentence: plain text, a name in bold, or a name that links to its page. */
export type Part = { text: string; strong?: true; href?: string };
export type Name = string | { text: string; href: string };

/** Splits a message at its {placeholders}. Each one becomes a name: bold, or a link if it has an address. */
export function richParts(template: string, names: Record<string, Name>): Part[] {
  const parts: Part[] = [];
  let last = 0;
  for (const match of template.matchAll(/\{(\w+)\}/g)) {
    if (match.index > last) parts.push({ text: template.slice(last, match.index) });
    const name = names[match[1]!];
    if (name === undefined) throw new Error(`Help page: no name for {${match[1]}}`);
    parts.push(typeof name === 'string' ? { text: name, strong: true } : { text: name.text, href: name.href });
    last = match.index + match[0].length;
  }
  if (last < template.length) parts.push({ text: template.slice(last) });
  return parts;
}

/**
 * The names the guide's sentences use, each from the key the real button or page uses. A page
 * name links to the page; it is only ever used in a line shown to someone who may open it.
 */
export function helpNames(lang: Lang): Record<string, Name> {
  const page = (key: MessageKey, href: string): Name => ({ text: t(lang, key), href });
  return {
    executive: page('nav.executive', '/executive'),
    pathway: page('nav.pathway', '/pathway'),
    risks: page('nav.risks', '/risks'),
    governance: page('nav.governance', '/governance'),
    merl: page('nav.merl', '/merl'),
    approvals: page('nav.approvals', '/approvals'),
    uploads: page('nav.uploads', '/uploads'),
    on_behalf: page('nav.on_behalf', '/on-behalf'),
    reviews: page('nav.reviews', '/reviews'),
    admin: page('nav.admin', '/admin'),
    people_access: page('nav.people_access', '/admin/users'),
    add_user: page('admin.add_user', '/admin/users?add=1'),
    account: page('nav.account', '/account'),
    notices: page('nav.notices', '/notices'),
    my_data_quality: page('nav.my_data_quality', '/my-data-quality'),
    rules_link: page('rules_ref.help_link', '/rules'),
    send_link: t(lang, 'auth.send_link'),
    subject: t(lang, 'email.subject'),
    sign_in: t(lang, 'email.button'),
    sign_out: t(lang, 'auth.sign_out'),
    en: t(lang, 'language.en_short'),
    fr: t(lang, 'language.fr_short'),
    new: t(lang, 'new.label'),
    help: t(lang, 'help.label'),
    menu: t(lang, 'nav.menu'),
    update: t(lang, 'card.title'),
    send: t(lang, 'card.submit'),
    nothing_changed: t(lang, 'card.nothing_changed'),
    attach: t(lang, 'evidence.add'),
    add_record: t(lang, 'new.add_record'),
    details: t(lang, 'approvals.details'),
    approve: t(lang, 'approvals.approve'),
    return: t(lang, 'approvals.return'),
    add_risk: t(lang, 'record.add_risk'),
    record_decision: t(lang, 'record.record_decision'),
    // What the add-user panel offers for each reform, and its buttons, from the panel's own labels.
    level_none: t(lang, 'admin.level_none'),
    level_view: t(lang, 'admin.level_view'),
    level_edit: t(lang, 'admin.level_edit'),
    level_approve: t(lang, 'admin.level_approve'),
    send_invitation: t(lang, 'admin.send_invitation'),
    invite_again: t(lang, 'admin.invite_again'),
    invite_hours: String(INVITE_HOURS),
    turn_off: t(lang, 'admin.turn_off'),
    // The pass mark comes from the rule set, never from the text (CLAUDE.md rule 3).
    threshold: String(RULE_SET_V1.threshold),
  };
}

// ---- Sections ---------------------------------------------------------------------------------

export type HelpSection = 'signin' | 'way' | 'tasks' | 'stages' | 'how' | 'roles' | 'users' | 'recording' | 'stuck';

/** The sections this person gets, in page order. */
export function helpSections(access: HelpAccess): HelpSection[] {
  return ['signin', 'way', 'tasks', 'stages', ...(access.sends ? (['how'] as const) : []), 'roles', ...(access.admin ? (['users'] as const) : []), 'recording', 'stuck'];
}

export const SECTION_TITLES: Record<HelpSection, MessageKey> = {
  signin: 'help_page.signin_title',
  way: 'help_page.way_title',
  tasks: 'help_page.tasks_title',
  stages: 'help_page.stages_title',
  how: 'help_page.how_title',
  roles: 'help_page.roles_title',
  users: 'help_page.users_title',
  recording: 'help_page.recording_title',
  stuck: 'help_page.stuck_title',
};

/** The left menu as this person has it: the same list the sidebar draws. */
export function helpMenu(access: HelpAccess): { group: MessageKey; links: NavLink[] }[] {
  const nav = navLinks(access);
  return [
    { group: 'nav.work_label' as MessageKey, links: nav.work },
    { group: 'nav.views_label' as MessageKey, links: nav.views },
    { group: 'nav.admin' as MessageKey, links: nav.admin },
    { group: 'nav.help_label' as MessageKey, links: nav.help },
  ].filter((g) => g.links.length > 0);
}

/** The pathway stages in order (decisions 176 and 184), for the glossary on the Help page. */
export const PATHWAY_STAGES = ['problem_identified', 'reform_agreed', 'technical_design', 'consultation', 'validation', 'approval', 'implementation'] as const;

// ---- "What do you want to do?" ----------------------------------------------------------------

const TASK_IDS = [
  'programme',
  'pathway',
  'risks',
  'governance',
  'merl',
  'search',
  'change',
  'confirm',
  'add',
  'evidence',
  'approve',
  'risk',
  'decision',
  'bulk',
  'on_behalf',
  'reviews',
  'users',
  'language',
] as const;
export type TaskId = (typeof TASK_IDS)[number];
type Who = 'everyone' | 'everyone_scoped' | 'own_reforms' | 'staff' | 'proposers' | 'approvers' | 'recorders' | 'bulk' | 'admins';
export type HelpTask = { id: TaskId; what: MessageKey; where: MessageKey; who: MessageKey };

/** Whether a task is shown, and who the "Who can" column names. Null: not for this person. */
function whoFor(id: TaskId, access: HelpAccess): Who | null {
  // Risks and Governance: a government counterpart reads their own reforms only (proposed, decision 149).
  const scoped: Who = access.internal ? 'everyone_scoped' : 'own_reforms';
  switch (id) {
    case 'programme':
    case 'pathway':
    case 'search':
    case 'language':
      return 'everyone';
    case 'risks':
    case 'governance':
      return scoped;
    case 'merl':
    case 'reviews':
      return access.internal ? 'staff' : null;
    case 'change':
    case 'confirm':
    case 'add':
    case 'evidence':
      return access.proposes ? 'proposers' : null;
    case 'approve':
      return access.approver ? 'approvers' : null;
    case 'risk':
    case 'decision':
      return access.records ? 'recorders' : null;
    case 'bulk':
      return access.bulk ? 'bulk' : null;
    case 'on_behalf':
    case 'users':
      return access.admin ? 'admins' : null;
  }
}

/** The rows of the task table this person gets: only what their role can do. */
export function helpTasks(access: HelpAccess): HelpTask[] {
  return TASK_IDS.flatMap((id) => {
    const who = whoFor(id, access);
    if (!who) return [];
    const what: MessageKey = `help_page.task_${id}`;
    const where: MessageKey = `help_page.where_${id}`;
    const whoKey: MessageKey = `help_page.who_${who}`;
    return [{ id, what, where, who: whoKey }];
  });
}

// ---- Roles ------------------------------------------------------------------------------------

export type HelpRole = { role: Role; label: MessageKey; reads: MessageKey; changes: MessageKey; yours: boolean };

const CHANGES: Record<Role, MessageKey> = {
  super_admin: 'help_page.changes_super_admin',
  programme_admin: 'help_page.changes_programme_admin',
  reform_lead: 'help_page.changes_reform_lead',
  contributor: 'help_page.changes_contributor',
  merl_officer: 'help_page.changes_merl_officer',
  viewer_internal: 'help_page.changes_nothing',
  viewer_counterpart: 'help_page.changes_nothing',
};

/**
 * Programme staff see every role, with their own marked. A government counterpart sees their own
 * role only: the other rows name roles and work they have no part in.
 */
export function helpRoles(role: string, access: HelpAccess): HelpRole[] {
  const shown = access.internal ? ROLES : ROLES.filter((r) => r === role);
  return shown.map((r) => {
    const label: MessageKey = `roles.${r}`;
    const reads: MessageKey = r !== 'viewer_counterpart' ? 'help_page.reads_all' : r === role ? 'help_page.reads_counterpart_own' : 'help_page.reads_counterpart';
    return { role: r, label, reads, changes: CHANGES[r], yours: r === role };
  });
}

// ---- Adding a user (administrators) -----------------------------------------------------------

export type HelpGrant = { role: Role; want: MessageKey; label: MessageKey; scope: MessageKey };

/**
 * "You want them to": the kind of user to pick on the add-user panel and what to choose for each
 * reform, lowest rights first. `role` is the role those choices are saved as (decision 158).
 */
export const HELP_GRANTS: HelpGrant[] = [
  { role: 'viewer_internal', want: 'help_page.want_viewer_internal', label: 'admin.kind_staff', scope: 'help_page.scope_viewer_internal' },
  { role: 'viewer_counterpart', want: 'help_page.want_viewer_counterpart', label: 'admin.kind_institution', scope: 'help_page.scope_viewer_counterpart' },
  { role: 'contributor', want: 'help_page.want_contributor', label: 'admin.kind_staff', scope: 'help_page.scope_contributor' },
  { role: 'reform_lead', want: 'help_page.want_reform_lead', label: 'admin.kind_staff', scope: 'help_page.scope_reform_lead' },
  { role: 'merl_officer', want: 'help_page.want_merl_officer', label: 'admin.kind_merl', scope: 'help_page.scope_none' },
  { role: 'programme_admin', want: 'help_page.want_programme_admin', label: 'admin.kind_programme_admin', scope: 'help_page.scope_none' },
];
