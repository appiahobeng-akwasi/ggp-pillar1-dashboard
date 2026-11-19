// Build step 11: the pure parts of the users and data quality pages.
import { describe, expect, it } from 'vitest';
import en from '../../src/i18n/en.json';
import fr from '../../src/i18n/fr.json';
import { periodBounds, readFilter, recentMonths } from '../../src/lib/admin/data-quality';
import {
  accessToChoice,
  choiceToAccess,
  leadWithoutApproval,
  levelsFor,
  summarise,
  summaryKey,
  type AccessChoice,
  type Level,
  type Role,
} from '../../src/lib/admin/access-choice';
import { accessError, readAccessForm, readPersonForm, ROLES } from '../../src/lib/admin/users';
import { RULE_SET_V1 } from '../../src/lib/gate/rules';

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [k, v] of Object.entries(fields)) data.set(k, v);
  return data;
};

describe('rule names', () => {
  it('every rule in the rule set has a short name in English and French, and nothing extra', () => {
    const ids = RULE_SET_V1.rules.map((r) => r.id).sort();
    expect(Object.keys(en.rules).sort()).toEqual(ids);
    expect(Object.keys(fr.rules).sort()).toEqual(ids);
  });
});

describe('the add and edit user form', () => {
  const REFORMS = ['RA1', 'RA2', 'RA3'];

  it('reads name, email, language, the kind of user and what they may do on each reform', () => {
    const { input, choice, problems } = readAccessForm(
      form({ name: ' Marie Example ', email: ' Marie.K@Gmail.com ', kind: 'staff', language: 'fr', access_RA1: 'edit', access_RA2: 'approve', access_RA3: 'view' }),
      REFORMS,
    );
    expect(problems).toEqual([]);
    expect(choice).toEqual({ kind: 'staff', levels: { RA1: 'edit', RA2: 'approve', RA3: 'view' } });
    expect(input).toEqual({
      name: 'Marie Example',
      email: 'marie.k@gmail.com',
      role: 'reform_lead',
      language: 'fr',
      institutionId: null,
      scope: [
        { reformId: 'RA1', canApprove: false },
        { reformId: 'RA2', canApprove: true },
      ],
    });
  });

  it('flags a missing name, a bad email and an unknown kind of user', () => {
    expect(readAccessForm(form({ name: '', email: 'not-an-email', kind: 'owner' }), []).problems).toEqual(['name', 'email', 'role']);
  });

  it('ignores reforms that do not exist, and a level that does not exist gives no right', () => {
    const fields = { name: 'A', email: 'a@b.cd', kind: 'staff', access_RA9: 'approve', access_RA1: 'owner' };
    const { input } = readAccessForm(form(fields), ['RA1']);
    expect(input.role).toBe('viewer_internal');
    expect(input.scope).toEqual([]);
  });

  it('refuses an institution that is given edit or approve, and saves nothing as more than view', () => {
    const fields = { name: 'A', email: 'a@b.cd', kind: 'institution', access_RA1: 'edit', access_RA2: 'view' };
    const { input, problems } = readAccessForm(form(fields), REFORMS);
    expect(problems).toEqual(['access']);
    expect(input.role).toBe('viewer_counterpart');
    expect(input.scope.every((s) => !s.canApprove)).toBe(true);
  });

  it('reads the institution, and checks it against the list', () => {
    const fields = { name: 'A', email: 'a@b.cd', kind: 'institution', institution: 'i1' };
    const ok = readAccessForm(form(fields), ['RA1'], ['i1', 'i2']);
    expect(ok.problems).toEqual([]);
    expect(ok.input.institutionId).toBe('i1');
    expect(readAccessForm(form({ ...fields, institution: 'other' }), ['RA1'], ['i1']).problems).toEqual(['institution']);
    expect(readAccessForm(form({ ...fields, institution: '' }), ['RA1'], ['i1']).input.institutionId).toBeNull();
  });

  it('says in English and French what each role may do', () => {
    for (const role of ROLES) {
      expect(en.admin[`role_can_${role}`], role).toBeTruthy();
      expect(fr.admin[`role_can_${role}`], role).toBeTruthy();
    }
  });
});

describe('what a choice on the form is saved as', () => {
  const REFORMS = ['RA1', 'RA2', 'RA3'];
  const staff = (levels: Record<string, Level>) => choiceToAccess({ kind: 'staff', levels }, REFORMS);

  it('one reform only: a contributor for that reform and no other', () => {
    expect(staff({ RA1: 'edit' })).toEqual({ role: 'contributor', scope: [{ reformId: 'RA1', canApprove: false }], problem: false });
  });

  it('programme staff who edit nowhere are viewers, whether the form said view or nothing', () => {
    expect(staff({ RA1: 'view', RA2: 'view', RA3: 'view' })).toEqual({ role: 'viewer_internal', scope: [], problem: false });
    expect(staff({})).toEqual({ role: 'viewer_internal', scope: [], problem: false });
  });

  it('approving for any reform makes a reform lead, who approves only where chosen', () => {
    expect(staff({ RA1: 'edit', RA3: 'approve' })).toEqual({
      role: 'reform_lead',
      scope: [
        { reformId: 'RA1', canApprove: false },
        { reformId: 'RA3', canApprove: true },
      ],
      problem: false,
    });
  });

  it('an institution sees only the reforms chosen, and never approves', () => {
    expect(choiceToAccess({ kind: 'institution', levels: { RA2: 'view' } }, REFORMS)).toEqual({
      role: 'viewer_counterpart',
      scope: [{ reformId: 'RA2', canApprove: false }],
      problem: false,
    });
    expect(choiceToAccess({ kind: 'institution', levels: {} }, REFORMS).scope).toEqual([]);
    expect(choiceToAccess({ kind: 'institution', levels: { RA1: 'approve' } }, REFORMS)).toMatchObject({ problem: true, scope: [{ reformId: 'RA1', canApprove: false }] });
  });

  it('MERL officers and administrators cover every reform, whatever the grid says', () => {
    for (const [kind, role] of [
      ['merl', 'merl_officer'],
      ['programme_admin', 'programme_admin'],
      ['super_admin', 'super_admin'],
    ] as const) {
      expect(choiceToAccess({ kind, levels: { RA1: 'approve' } }, REFORMS)).toEqual({ role, scope: [], problem: false });
    }
  });

  it('showing an account on the form and saving it unchanged keeps its role and reforms', () => {
    const accounts: { role: Role; scope: { reformId: string; canApprove: boolean }[] }[] = [
      { role: 'super_admin', scope: [] },
      { role: 'programme_admin', scope: [] },
      { role: 'merl_officer', scope: [] },
      { role: 'viewer_internal', scope: [] },
      { role: 'contributor', scope: [{ reformId: 'RA2', canApprove: false }] },
      {
        role: 'reform_lead',
        scope: [
          { reformId: 'RA1', canApprove: true },
          { reformId: 'RA3', canApprove: false },
        ],
      },
      { role: 'viewer_counterpart', scope: [{ reformId: 'RA3', canApprove: false }] },
      { role: 'viewer_counterpart', scope: [] },
    ];
    for (const account of accounts) {
      const saved = choiceToAccess(accessToChoice(account.role, account.scope, REFORMS), REFORMS);
      expect({ role: saved.role, scope: saved.scope }, account.role).toEqual(account);
    }
  });

  it('a reform lead who approves nowhere would be saved as a contributor, and the page is told', () => {
    const scope = [{ reformId: 'RA1', canApprove: false }];
    expect(leadWithoutApproval('reform_lead', scope)).toBe(true);
    expect(leadWithoutApproval('reform_lead', [{ reformId: 'RA1', canApprove: true }])).toBe(false);
    expect(leadWithoutApproval('contributor', scope)).toBe(false);
    expect(choiceToAccess(accessToChoice('reform_lead', scope, REFORMS), REFORMS).role).toBe('contributor');
  });

  it('offers each kind only the levels it can have', () => {
    expect(levelsFor('staff')).toEqual(['view', 'edit', 'approve']);
    expect(levelsFor('institution')).toEqual(['none', 'view']);
    expect(levelsFor('merl')).toEqual([]);
  });

  it('has a summary sentence in English and French for every outcome', () => {
    const choices: AccessChoice[] = [
      { kind: 'super_admin', levels: {} },
      { kind: 'programme_admin', levels: {} },
      { kind: 'merl', levels: {} },
      { kind: 'staff', levels: {} },
      { kind: 'staff', levels: { RA1: 'edit' } },
      { kind: 'staff', levels: { RA1: 'approve' } },
      { kind: 'staff', levels: { RA1: 'approve', RA2: 'edit' } },
      { kind: 'institution', levels: { RA1: 'view' } },
      { kind: 'institution', levels: {} },
    ];
    const keys = choices.map((c) => summaryKey(summarise(c, REFORMS)));
    expect(new Set(keys).size).toBe(choices.length);
    for (const key of keys) {
      expect(en.admin[key as keyof typeof en.admin], key).toBeTruthy();
      expect(fr.admin[key as keyof typeof fr.admin], key).toBeTruthy();
    }
    expect(summarise({ kind: 'staff', levels: { RA1: 'approve', RA2: 'edit' } }, REFORMS)).toEqual({ role: 'reform_lead', view: [], edit: ['RA2'], approve: ['RA1'] });
    expect(summarise({ kind: 'institution', levels: { RA3: 'view' } }, REFORMS)).toEqual({ role: 'viewer_counterpart', view: ['RA3'], edit: [], approve: [] });
  });
});

describe('the person form', () => {
  it('allows no email, and checks the institution against the list', () => {
    const ok = readPersonForm(form({ name: 'Jean', email: '', institution: '', language: 'fr' }), ['i1']);
    expect(ok.problems).toEqual([]);
    expect(ok.input).toMatchObject({ email: null, institutionId: null, language: 'fr' });
    expect(readPersonForm(form({ name: 'Jean', email: 'x', institution: 'other' }), ['i1']).problems).toEqual(['email', 'institution']);
  });
});

describe('database refusals', () => {
  it('map to a code with a message', () => {
    expect(accessError(new Error('U05: there must always be one active super administrator'))).toBe('U05');
    expect(accessError(Object.assign(new Error('duplicate key'), { code: '23505' }))).toBe('U08');
    expect(accessError(Object.assign(new Error('new row violates row-level security policy'), { code: '42501' }))).toBe('forbidden');
    expect(accessError(new Error('connection lost'))).toBe('other');
  });

  it('every code has a message in both languages', () => {
    for (const code of ['U01', 'U02', 'U03', 'U04', 'U05', 'U06', 'U07', 'U08', 'U09', 'forbidden', 'other']) {
      expect(en.admin, code).toHaveProperty(`error_${code}`);
      expect(fr.admin, code).toHaveProperty(`error_${code}`);
    }
  });
});

describe('months on the data quality page are Kinshasa months (UTC+1)', () => {
  it('a month starts at 23:00 UTC the evening before', () => {
    const { from, to } = periodBounds('2026-11');
    expect(from.toISOString()).toBe('2026-10-31T23:00:00.000Z');
    expect(to?.toISOString()).toBe('2026-11-30T23:00:00.000Z');
  });

  it('just after midnight in Kinshasa on 1 December is already December', () => {
    const now = new Date('2026-11-30T23:30:00Z');
    expect(recentMonths(now, 2)).toEqual(['2026-12', '2026-11']);
    expect(periodBounds('last3', now).from.toISOString()).toBe('2026-09-30T23:00:00.000Z');
    expect(periodBounds('last12', now)).toEqual({ from: new Date('2025-12-31T23:00:00Z'), to: null });
  });

  it('an invalid period falls back to the last three months', () => {
    expect(readFilter(new URLSearchParams('period=2026-00'), []).period).toBe('last3');
  });
});
