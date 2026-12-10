// The Help page (/help): the same guide in both languages, cut to each role. The page itself is
// drawn by src/pages/help.astro from these lists; the browser test (tests/e2e/help.spec.ts) checks
// the page as people see it.
import { describe, expect, it } from 'vitest';
import en from '../../src/i18n/en.json';
import fr from '../../src/i18n/fr.json';
import { LANGUAGES, t, type Lang, type MessageKey } from '../../src/i18n';
import { ROLES } from '../../src/lib/admin/users';
import { RULE_SET_V1 } from '../../src/lib/gate/rules';
import { HELP_GRANTS, SECTION_TITLES, helpAccess, helpMenu, helpNames, helpRoles, helpSections, helpTasks, richParts, type Part } from '../../src/lib/help';
import { accessFor, navLinks } from '../../src/lib/shell';

const text = (parts: Part[]) => parts.map((p) => p.text).join('');
const taskIds = (role: string) => helpTasks(helpAccess(role)).map((task) => task.id);

/** Every word of the guide's own sections that this role is shown, as the page puts it together. */
function shown(role: string, lang: Lang): string {
  const access = helpAccess(role);
  const names = helpNames(lang);
  const rich = (key: MessageKey) => text(richParts(t(lang, key), names));
  const sections = helpSections(access);
  const lines: string[] = [t(lang, 'help_page.title'), t(lang, 'help_page.intro'), t(lang, 'help_page.contents')];
  for (const s of sections) lines.push(t(lang, s === 'roles' && !access.internal ? 'help_page.roles_title_own' : SECTION_TITLES[s]));
  lines.push(rich('help_page.signin_1'), rich('help_page.signin_2'), t(lang, 'help_page.signin_note'));
  if (access.admin) lines.push(rich('help_page.signin_3'));
  for (const g of helpMenu(access)) lines.push(t(lang, 'help_page.way_menu', { group: t(lang, g.group) }), ...g.links.map((l) => t(lang, l.key)));
  lines.push(rich(access.sends ? 'help_page.way_top_text' : 'help_page.way_top_text_reader'), rich('help_page.way_phone_text'));
  for (const task of helpTasks(access)) lines.push(t(lang, task.what), rich(task.where), t(lang, task.who));
  if (sections.includes('how')) lines.push(...(['how_1', 'how_2', 'how_3', 'how_4', 'how_not_sent'] as const).map((k) => rich(`help_page.${k}`)));
  for (const r of helpRoles(role, access)) lines.push(t(lang, r.label), t(lang, r.reads), t(lang, r.changes));
  if (access.internal) lines.push(t(lang, 'help_page.roles_note'));
  if (sections.includes('users')) {
    lines.push(...(['users_intro', 'users_institution', 'users_kind', 'users_by_reform', 'users_invite', 'users_least', 'users_leave'] as const).map((k) => rich(`help_page.${k}`)));
    for (const g of HELP_GRANTS) lines.push(t(lang, g.want), t(lang, g.label), rich(g.scope));
  }
  if (sections.includes('recording')) {
    lines.push(
      t(lang, 'help_page.recording_what'),
      t(lang, 'help_page.recording_why_label'),
      t(lang, 'help_page.recording_why'),
      t(lang, 'help_page.recording_who_label'),
      rich('help_page.recording_who'),
      t(lang, 'help_page.recording_keep_label'),
      t(lang, 'help_page.recording_keep'),
    );
  }
  if (access.sends) lines.push(rich('help_page.stuck_rules'), rich('help_page.stuck_quality'));
  lines.push(t(lang, 'help.contact'));
  return lines.join('\n');
}

describe('help_page catalogue', () => {
  it('has the same keys in English and French', () => {
    expect(Object.keys(fr.help_page).sort()).toEqual(Object.keys(en.help_page).sort());
  });

  it.each(LANGUAGES)('every %s sentence finds a name for each of its placeholders', (lang) => {
    // The role line and the menu line are filled in by the page itself.
    const names = { ...helpNames(lang), role: t(lang, 'roles.contributor'), group: t(lang, 'nav.work_label') };
    for (const key of Object.keys(en.help_page)) {
      const parts = richParts(t(lang, `help_page.${key}` as MessageKey), names);
      expect(text(parts), key).not.toMatch(/[{}]/);
    }
  });

  it.each(LANGUAGES)('names buttons and pages by their own labels (%s)', (lang) => {
    const names = helpNames(lang);
    expect(names['send']).toBe(t(lang, 'card.submit'));
    expect(names['approve']).toBe(t(lang, 'approvals.approve'));
    expect(names['executive']).toEqual({ text: t(lang, 'nav.executive'), href: '/executive' });
    expect(text(richParts(t(lang, 'help_page.where_risk'), names))).toContain(t(lang, 'record.add_risk'));
  });

  it('takes the pass mark from the rule set, not from the text', () => {
    expect(helpNames('en')['threshold']).toBe(String(RULE_SET_V1.threshold));
    for (const catalogue of [en, fr]) expect(catalogue.help_page.how_2).not.toContain(String(RULE_SET_V1.threshold));
  });
});

describe('richParts()', () => {
  it('makes a plain name bold and a page name a link', () => {
    expect(richParts('Open {page}, then {button}.', { page: { text: 'Risks', href: '/risks' }, button: 'Add a risk' })).toEqual([
      { text: 'Open ' },
      { text: 'Risks', href: '/risks' },
      { text: ', then ' },
      { text: 'Add a risk', strong: true },
      { text: '.' },
    ]);
  });

  it('refuses a placeholder it has no name for', () => {
    expect(() => richParts('Select {nowhere}.', {})).toThrow('nowhere');
  });
});

describe('what each role is shown', () => {
  it('an administrator sees every section and every task', () => {
    for (const role of ['super_admin', 'programme_admin']) {
      expect(helpSections(helpAccess(role))).toEqual(['signin', 'way', 'tasks', 'stages', 'how', 'roles', 'users', 'recording', 'stuck']);
      expect(taskIds(role)).toHaveLength(18);
      expect(helpRoles(role, helpAccess(role)).map((r) => r.role)).toEqual([...ROLES]);
    }
  });

  it('a contributor is shown how to change a record, not how to approve or add a user', () => {
    expect(helpSections(helpAccess('contributor'))).toEqual(['signin', 'way', 'tasks', 'stages', 'how', 'roles', 'recording', 'stuck']);
    const ids = taskIds('contributor');
    expect(ids).toEqual(expect.arrayContaining(['change', 'confirm', 'add', 'evidence', 'merl', 'reviews']));
    for (const id of ['approve', 'users', 'on_behalf', 'bulk', 'risk', 'decision']) expect(ids, id).not.toContain(id);
    expect(helpRoles('contributor', helpAccess('contributor')).filter((r) => r.yours).map((r) => r.role)).toEqual(['contributor']);
  });

  it('a reform lead is shown approving, risks, decisions and bulk upload, not user management', () => {
    const ids = taskIds('reform_lead');
    expect(ids).toEqual(expect.arrayContaining(['change', 'approve', 'risk', 'decision', 'bulk']));
    for (const id of ['users', 'on_behalf']) expect(ids, id).not.toContain(id);
  });

  it('a MERL officer is shown approving and bulk upload, not changing a reform\'s records', () => {
    const ids = taskIds('merl_officer');
    expect(ids).toEqual(expect.arrayContaining(['approve', 'bulk', 'merl']));
    for (const id of ['change', 'confirm', 'add', 'users', 'risk']) expect(ids, id).not.toContain(id);
  });

  it('an internal viewer is shown where to read, and nothing about sending or approving', () => {
    expect(helpSections(helpAccess('viewer_internal'))).toEqual(['signin', 'way', 'tasks', 'stages', 'roles', 'recording', 'stuck']);
    expect(taskIds('viewer_internal')).toEqual(['programme', 'pathway', 'risks', 'governance', 'merl', 'search', 'reviews', 'language']);
  });

  it('a government counterpart is shown their own views and their own role only', () => {
    const access = helpAccess('viewer_counterpart');
    expect(helpSections(access)).toEqual(['signin', 'way', 'tasks', 'stages', 'roles', 'recording', 'stuck']);
    expect(taskIds('viewer_counterpart')).toEqual(['programme', 'pathway', 'risks', 'governance', 'search', 'language']);
    expect(helpRoles('viewer_counterpart', access)).toEqual([
      { role: 'viewer_counterpart', label: 'roles.viewer_counterpart', reads: 'help_page.reads_counterpart_own', changes: 'help_page.changes_nothing', yours: true },
    ]);
    const who = helpTasks(access).find((task) => task.id === 'risks')!.who;
    expect(who).toBe('help_page.who_own_reforms');
  });

  it.each(LANGUAGES)('a government counterpart reads nothing that names Portfolio, MERL or review packs (%s)', (lang) => {
    const internalOnly = [t(lang, 'nav.portfolio'), t(lang, 'nav.merl'), 'MERL', t(lang, 'nav.reviews'), t(lang, 'reviews.title'), 'review pack', 'dossier de revue', t(lang, 'nav.uploads'), t(lang, 'nav.approvals'), t(lang, 'nav.admin')];
    // As a whole word: "Admin" is not in "administrator".
    const names = (page: string) => internalOnly.filter((name) => new RegExp(`(^|[^\\p{L}])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^\\p{L}]|$)`, 'iu').test(page));
    expect(names(shown('viewer_counterpart', lang))).toEqual([]);
    // The same check does find those names on a page that has them.
    expect(names(shown('programme_admin', lang)).length).toBeGreaterThanOrEqual(6);
  });

  it.each(ROLES)('%s: every line reads in both languages', (role) => {
    for (const lang of LANGUAGES) expect(shown(role, lang)).not.toMatch(/[{}]|undefined/);
  });

  it.each(ROLES)('%s: a page name links only where the role has that page in its menu or top bar', (role) => {
    const access = helpAccess(role);
    const nav = navLinks(access);
    const reachable = new Set([...nav.work, ...nav.views, ...nav.admin].map((l) => l.href));
    // The top bar and the admin pages reached from the menu.
    for (const href of ['/account', '/notices', '/rules']) reachable.add(href);
    if (access.sends) reachable.add('/my-data-quality');
    if (access.admin) for (const href of ['/admin', '/admin/users?add=1']) reachable.add(href);
    const names = helpNames('en');
    const sections = helpSections(access);
    const keys: MessageKey[] = [
      'help_page.signin_1',
      'help_page.signin_2',
      access.sends ? 'help_page.way_top_text' : 'help_page.way_top_text_reader',
      'help_page.way_phone_text',
      ...helpTasks(access).map((task) => task.where),
      ...(sections.includes('users') ? (['help_page.users_intro', 'help_page.users_least', 'help_page.users_leave'] as MessageKey[]) : []),
      'help_page.recording_who',
      ...(access.sends ? (['help_page.stuck_rules', 'help_page.stuck_quality'] as MessageKey[]) : []),
    ];
    for (const key of keys) {
      for (const part of richParts(t('en', key), names)) if (part.href) expect(reachable, `${key} links to ${part.href}`).toContain(part.href);
    }
  });
});

describe('the left menu', () => {
  it.each(ROLES)('%s: the guide lists the menu the sidebar draws', (role) => {
    const nav = navLinks(accessFor(role));
    const menu = helpMenu(helpAccess(role));
    expect(menu.flatMap((g) => g.links)).toEqual([...nav.work, ...nav.views, ...nav.admin, ...nav.help]);
    expect(menu.some((g) => g.group === 'nav.admin')).toBe(nav.admin.length > 0);
  });

  it('gives a government counterpart Executive, Pathway, the Gantt chart, Connections, Risks and Governance, and no staff pages', () => {
    const nav = navLinks(accessFor('viewer_counterpart'));
    expect(nav.work.map((l) => l.href)).toEqual(['/my-items']);
    expect(nav.views.map((l) => l.href)).toEqual(['/executive', '/pathway', '/gantt', '/connections', '/risks', '/governance']);
    expect(nav.admin).toEqual([]);
  });

  it('gives an administrator the whole menu', () => {
    const nav = navLinks(accessFor('programme_admin'));
    expect(nav.work.map((l) => l.href)).toEqual(['/my-items', '/approvals', '/uploads', '/on-behalf', '/reviews']);
    expect(nav.views.map((l) => l.href)).toEqual(['/executive', '/reports/executive', '/portfolio', '/pathway', '/gantt', '/connections', '/risks', '/merl', '/governance']);
    expect(nav.admin.map((l) => l.href)).toEqual(['/admin/data-quality', '/admin/users', '/admin/activity', '/admin/files', '/admin/jobs', '/admin/errors']);
  });
});
