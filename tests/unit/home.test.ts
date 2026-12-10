// The home page (decision 193): what each role is offered, what needs them, recent activity, and
// the suggestions under the search box. The page and the suggestions endpoint are drawn from these
// lists; the browser test (tests/e2e/home.spec.ts) checks the page as people see it.
import { describe, expect, it } from 'vitest';
import { LANGUAGES, t } from '../../src/i18n';
import { ROLES } from '../../src/lib/admin/users';
import { BULK_ROLES } from '../../src/lib/bulk/roles';
import { VALIDATOR_ROLES } from '../../src/lib/evidence/validate';
import {
  fold,
  homeAccess,
  moreLinks,
  PAGE_SUGGESTIONS,
  pageSuggestions,
  POPULAR_MAX,
  popularLinks,
  RECENT_MAX,
  recentEntries,
  recordSuggestion,
  SERVICE_LINKS_MAX,
  serviceGroups,
  SUGGEST_MAX,
  suggestions,
  todos,
  type RecentRow,
} from '../../src/lib/home';
import { mayRecord } from '../../src/lib/record-server';
import { cleanQuery, findRecords, hitHref, kindLabel, MAX_QUERY, SEARCH_LIMIT, type SearchHit } from '../../src/lib/search';
import { APPROVER_ROLES, accessFor, navLinks } from '../../src/lib/shell';
import { mayPropose } from '../../src/lib/single-record-server';

/** Every address the home page gives this role, in every section. */
function hrefsOn(role: string): string[] {
  const access = homeAccess(role);
  return [
    ...popularLinks(role, access),
    ...serviceGroups(access).flatMap((g) => g.links),
    ...moreLinks(access),
  ].map((l) => l.href);
}
const path = (href: string) => new URL(href, 'http://x').pathname;
const opens = (role: string, prefix: string) => hrefsOn(role).some((h) => h === prefix || h.startsWith(`${prefix}?`) || h.startsWith(`${prefix}/`));

describe('the home page offers only what the reader may open', () => {
  it.each(ROLES)('%s: every menu page offered is one the left menu gives them too', (role) => {
    const nav = Object.values(navLinks(accessFor(role)))
      .flat()
      .map((l) => l.href);
    // The pages the menu shows only to some people.
    const gated = ['/approvals', '/uploads', '/on-behalf', '/reviews', '/reports/executive', '/portfolio', '/merl', '/admin/users', '/admin/data-quality'];
    for (const href of hrefsOn(role)) {
      if (gated.includes(path(href))) expect(nav, `${role}: ${href}`).toContain(path(href));
    }
  });

  it.each(ROLES)('%s: forms, validation and admin pages only for those allowed', (role) => {
    expect(opens(role, '/approvals')).toBe(APPROVER_ROLES.includes(role));
    expect(opens(role, '/uploads')).toBe(BULK_ROLES.includes(role));
    expect(opens(role, '/evidence')).toBe((VALIDATOR_ROLES as readonly string[]).includes(role));
    expect(opens(role, '/records/risk/new')).toBe(mayRecord({ role }));
    expect(opens(role, '/records/decision/new')).toBe(mayRecord({ role }));
    expect(opens(role, '/items/deliverable/new')).toBe(mayPropose({ role }));
    const admin = role === 'super_admin' || role === 'programme_admin';
    expect(opens(role, '/admin')).toBe(admin);
    expect(opens(role, '/on-behalf')).toBe(admin);
    expect(opens(role, '/my-data-quality')).toBe(accessFor(role).sends);
    expect(opens(role, '/my-items?tab=reforms')).toBe(admin || role === 'reform_lead');
  });

  it('gives a government counterpart nothing that is for programme staff only', () => {
    const hrefs = hrefsOn('viewer_counterpart');
    for (const staffOnly of ['/portfolio', '/merl', '/reviews', '/reports/executive', '/governance?tab=adaptations', '/governance?tab=reviews', '/risks?tab=bottlenecks']) {
      expect(hrefs.some((h) => h.startsWith(staffOnly)), staffOnly).toBe(false);
    }
    expect(hrefs).toContain('/executive');
    expect(hrefs).toContain('/pathway');
  });
});

describe('Popular on the dashboard', () => {
  it.each(ROLES)('%s: a short list, most used first', (role) => {
    const links = popularLinks(role);
    expect(links.length).toBeGreaterThanOrEqual(3);
    expect(links.length).toBeLessThanOrEqual(POPULAR_MAX);
    expect(new Set(links.map((l) => l.href)).size).toBe(links.length);
  });

  it('starts from what each role is there to do', () => {
    expect(popularLinks('contributor')[0]!.href).toBe('/my-items');
    expect(popularLinks('reform_lead')[0]!.href).toBe('/my-items');
    expect(popularLinks('reform_lead')[1]!.href).toBe('/approvals');
    expect(popularLinks('programme_admin')[0]!.href).toBe('/approvals');
    expect(popularLinks('merl_officer')[0]!.href).toBe('/approvals');
    expect(popularLinks('viewer_internal')[0]!.href).toBe('/executive');
    expect(popularLinks('viewer_counterpart')[0]!.href).toBe('/executive');
  });

  it('puts the Gantt chart on everyone’s home page (decision 204)', () => {
    for (const role of ROLES) {
      expect(popularLinks(role).map((l) => l.href)).toContain('/gantt');
      const reforms = serviceGroups(homeAccess(role)).find((g) => g.id === 'reforms')!;
      expect(reforms.links.map((l) => l.href)).toContain('/gantt');
    }
  });

  it('falls back to the views for a role it does not know', () => {
    expect(popularLinks('someone_new').map((l) => l.href)).toEqual(['/executive', '/gantt', '/pathway', '/help']);
  });
});

describe('Services and information', () => {
  it('leaves out an area the reader can open nothing in, and keeps each to a few links', () => {
    const ids = (role: string) => serviceGroups(homeAccess(role)).map((g) => g.id);
    expect(ids('super_admin')).toEqual(['reforms', 'tasks', 'risks', 'decisions', 'evidence', 'merl', 'reviews', 'uploads', 'approvals', 'reports', 'help', 'admin']);
    expect(ids('viewer_internal')).toEqual(['reforms', 'tasks', 'risks', 'decisions', 'merl', 'reviews', 'reports', 'help']);
    expect(ids('viewer_counterpart')).toEqual(['reforms', 'tasks', 'risks', 'decisions', 'reports', 'help']);
    expect(ids('contributor')).toContain('evidence');
    expect(ids('contributor')).not.toContain('approvals');
    for (const role of ROLES) for (const g of serviceGroups(homeAccess(role))) expect(g.links.length).toBeLessThanOrEqual(SERVICE_LINKS_MAX);
  });

  it('names every area and link in both languages', () => {
    for (const lang of LANGUAGES) {
      for (const role of ROLES) {
        const access = homeAccess(role);
        for (const g of serviceGroups(access)) {
          expect(t(lang, g.title)).toBeTruthy();
          expect(t(lang, g.text)).toBeTruthy();
          for (const l of g.links) expect(t(lang, l.key)).toBeTruthy();
        }
        for (const l of [...popularLinks(role, access), ...moreLinks(access)]) expect(t(lang, l.key)).toBeTruthy();
      }
    }
  });
});

describe('What needs you', () => {
  const counts = { approvals: 2, returned: 5, stopped: 3, overdue: 3, stale: 4, unread: 5 };

  it('lists what applies to the role, most pressing first, separating reviewer returns from gate stops', () => {
    expect(todos(homeAccess('reform_lead'), counts).map((x) => x.id)).toEqual(['approvals', 'returned', 'stopped', 'overdue', 'stale', 'unread']);
    expect(todos(homeAccess('contributor'), counts).map((x) => x.id)).toEqual(['returned', 'stopped', 'overdue', 'stale', 'unread']);
    expect(todos(homeAccess('viewer_internal'), counts).map((x) => x.id)).toEqual(['unread']);
  });

  it('leaves out what is zero, so nothing at all leaves the list empty', () => {
    expect(todos(homeAccess('reform_lead'), { ...counts, approvals: 0, stopped: 0, stale: 0 }).map((x) => x.id)).toEqual(['returned', 'overdue', 'unread']);
    expect(todos(homeAccess('reform_lead'), { approvals: 0, returned: 0, stopped: 0, overdue: 0, stale: 0, unread: 0 })).toEqual([]);
  });

  it('opens the list that holds them, as My items filters it', () => {
    const by = Object.fromEntries(todos(homeAccess('reform_lead'), counts).map((x) => [x.id, x]));
    expect(by['approvals']).toMatchObject({ n: 2, href: '/approvals' });
    expect(by['returned']).toMatchObject({ n: 5, href: '/my-items#needs-action', key: 'home.todo_returned' });
    expect(by['stopped']).toMatchObject({ n: 3, href: '/my-items#needs-action', key: 'home.todo_stopped' });
    expect(by['overdue']).toMatchObject({ n: 3, href: '/my-items?show=overdue' });
    expect(by['stale']).toMatchObject({ n: 4, href: '/my-items?show=stale' });
    expect(by['unread']).toMatchObject({ n: 5, href: '/notices' });
  });
});

describe('Recent activity', () => {
  const row = (over: Partial<RecentRow>): RecentRow => ({ event: 'update', kind: 'milestone', id: 'MS-001', name: 'A milestone', reform: 'RA1', is_sample: false, day: '2026-11-18', at: '2026-11-18T09:00:00+00:00', ...over });

  it('says what happened and opens the record', () => {
    const [update, decision] = recentEntries('en', [row({}), row({ event: 'decision', kind: 'decision', id: 'DC-004', name: 'Adapt the plan', reform: null, day: '2026-11-17' })]);
    expect(update).toMatchObject({ what: 'Update confirmed: Milestone MS-001', href: '/items/milestone/MS-001', reform: 'RA1', sample: false });
    expect(decision).toMatchObject({ what: 'Decision taken: DC-004', href: '/governance?decision=DC-004', reform: null });
    expect(recentEntries('fr', [row({ kind: 'activity', id: 'AC-RA1-0001' })])[0]!.what).toBe('Mise à jour confirmée : Activité AC-RA1-0001');
  });

  it('puts the newest first and shows a few', () => {
    const rows = Array.from({ length: 10 }, (_, i) => row({ id: `MS-${String(i).padStart(3, '0')}`, day: `2026-11-${String(10 + i).padStart(2, '0')}` }));
    const shown = recentEntries('en', rows);
    expect(shown).toHaveLength(RECENT_MAX);
    expect(shown[0]!.day).toBe('2026-11-19');
    expect(shown.map((e) => e.day)).toEqual([...shown.map((e) => e.day)].sort().reverse());
  });

  it('on the same day, the latest first; a decision counts from the start of its day', () => {
    const shown = recentEntries('en', [
      row({ id: 'MS-001', at: '2026-11-18T08:00:00+00:00' }),
      row({ event: 'decision', kind: 'decision', id: 'DC-001', at: '2026-11-17T23:00:00+00:00' }),
      row({ id: 'MS-009', at: '2026-11-18T15:30:00+00:00' }),
    ]);
    expect(shown.map((e) => e.id)).toEqual(['MS-009', 'MS-001', 'DC-001']);
  });

  it('carries the sample label through (CLAUDE.md rule 11)', () => {
    expect(recentEntries('en', [row({ is_sample: true })])[0]!.sample).toBe(true);
  });
});

describe('suggestions under the search box', () => {
  const hit = (over: Partial<SearchHit>): SearchHit => ({ kind: 'milestone', id: 'MS-002', name: 'Validation workshop held', reform: 'RA2', is_sample: false, ...over });

  it('finds pages by the words on them, in either language, without accents', () => {
    expect(fold('Décisions')).toBe('decisions');
    expect(pageSuggestions('fr', homeAccess('viewer_internal'), 'decis').map((s) => s.href)).toContain('/governance?tab=decisions');
    expect(pageSuggestions('en', homeAccess('viewer_internal'), 'heat')).toEqual([{ label: 'Heatmap', detail: 'Page', href: '/risks?tab=heatmap' }]);
  });

  it('offers only pages the reader may open', () => {
    expect(pageSuggestions('en', homeAccess('viewer_counterpart'), 'portf')).toEqual([]);
    expect(pageSuggestions('en', homeAccess('viewer_internal'), 'portf').map((s) => s.href)).toEqual(['/portfolio']);
    expect(pageSuggestions('en', homeAccess('contributor'), 'approv')).toEqual([]);
    expect(pageSuggestions('en', homeAccess('reform_lead'), 'approv').map((s) => s.href)).toEqual(['/approvals']);
  });

  it('offers a page once, names that start with the text first, and only a few', () => {
    const risks = pageSuggestions('en', homeAccess('reform_lead'), 'risk');
    expect(risks.map((s) => s.label)).toEqual(['Risks', 'Add a risk']);
    const many = pageSuggestions('en', homeAccess('super_admin'), 'a');
    expect(many).toEqual([]);
    expect(pageSuggestions('en', homeAccess('super_admin'), 'an').length).toBeLessThanOrEqual(PAGE_SUGGESTIONS);
  });

  it('shows a record by its name, then its kind, ID, reform and the sample label', () => {
    expect(recordSuggestion('en', hit({}))).toEqual({ label: 'Validation workshop held', detail: 'Milestone · MS-002 · RA2', href: '/items/milestone/MS-002' });
    expect(recordSuggestion('fr', hit({ kind: 'risk', id: 'RK-001', reform: null, is_sample: true })).detail).toBe('Risque · RK-001 · Exemple');
  });

  it('puts pages first and stops at the limit', () => {
    const hits = Array.from({ length: 12 }, (_, i) => hit({ id: `MS-${100 + i}` }));
    const found = suggestions('en', homeAccess('viewer_internal'), 'risk', hits);
    expect(found).toHaveLength(SUGGEST_MAX);
    expect(found[0]!.detail).toBe('Page');
    expect(found.at(-1)!.href).toMatch(/^\/items\/milestone\/MS-1/);
    expect(suggestions('en', homeAccess('viewer_internal'), 'r', [])).toEqual([]);
  });
});

describe('the search query shared by Search and the suggestions', () => {
  it('trims and cuts the text', () => {
    expect(cleanQuery('  MS-002 ')).toBe('MS-002');
    expect(cleanQuery(null)).toBe('');
    expect(cleanQuery('x'.repeat(500))).toHaveLength(MAX_QUERY);
  });

  it('opens each kind of record where it lives, with the ID made safe for an address', () => {
    expect(hitHref({ kind: 'activity', id: 'AC-RA1-0001' })).toBe('/items/activity/AC-RA1-0001');
    expect(hitHref({ kind: 'risk', id: 'RK-001' })).toBe('/risks?risk=RK-001');
    expect(hitHref({ kind: 'decision', id: 'DC-001' })).toBe('/governance?decision=DC-001');
    expect(hitHref({ kind: 'indicator', id: 'O1.1' })).toBe('/merl?indicator=O1.1');
    expect(hitHref({ kind: 'milestone', id: 'MS 1&x' })).toBe('/items/milestone/MS%201%26x');
    expect(kindLabel('fr', 'workstream')).toBe('Axe de travail');
    expect(kindLabel('en', 'indicator')).toBe('Indicator');
  });

  it('does not ask the database about text too short to search', async () => {
    const db = { query: () => Promise.reject(new Error('should not be called')) };
    await expect(findRecords(db as never, ' a ', 'en')).resolves.toEqual([]);
  });

  it('reads every record the reader may see in their language, then ranks them, no more than the limit and never more than the Search page', async () => {
    const calls: unknown[][] = [];
    const rows = Array.from({ length: 60 }, (_, i) => ({ kind: 'milestone', id: `MS-${String(i + 1).padStart(3, '0')}`, name: `Milestone ${i + 1}`, reform: 'RA1', is_sample: false, words: `Milestone ${i + 1}` }));
    const db = { query: (_sql: string, params: unknown[]) => (calls.push(params), Promise.resolve({ rows })) };
    expect(await findRecords(db as never, ' MS-0 ', 'fr', SUGGEST_MAX)).toHaveLength(SUGGEST_MAX);
    expect(await findRecords(db as never, 'MS-0', 'en', 500)).toHaveLength(SEARCH_LIMIT);
    expect(calls).toEqual([['fr'], ['en']]);
  });
});
