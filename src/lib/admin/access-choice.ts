// What an administrator chooses when giving someone access, and how it maps to the roles and
// reform ticks the database enforces (spec 01 section 3). The form asks "what kind of user, and
// what may they do on each reform"; the database stores a role and a list of reforms. Nothing
// here changes who may do what: it is a clearer way to pick the same roles. Pure, so the form's
// script and the server share it.

export const ROLES = ['super_admin', 'programme_admin', 'reform_lead', 'contributor', 'merl_officer', 'viewer_internal', 'viewer_counterpart'] as const;
export type Role = (typeof ROLES)[number];
export type Scope = { reformId: string; canApprove: boolean };

/** The kind of user chosen first. Programme staff and institutions then choose by reform. */
export const KINDS = ['staff', 'institution', 'merl', 'programme_admin', 'super_admin'] as const;
export type Kind = (typeof KINDS)[number];

/** What someone may do on one reform. */
export const LEVELS = ['none', 'view', 'edit', 'approve'] as const;
export type Level = (typeof LEVELS)[number];

export type AccessChoice = { kind: Kind; levels: Record<string, Level> };

export const isKind = (value: string): value is Kind => (KINDS as readonly string[]).includes(value);
export const isLevel = (value: string): value is Level => (LEVELS as readonly string[]).includes(value);

/** Kinds whose rights are chosen reform by reform. The others cover every reform. */
export const choosesByReform = (kind: Kind): boolean => kind === 'staff' || kind === 'institution';

/** The levels a kind may be given. Staff read every reform, so "none" is not theirs to choose. */
export function levelsFor(kind: Kind): readonly Level[] {
  if (kind === 'staff') return ['view', 'edit', 'approve'];
  if (kind === 'institution') return ['none', 'view'];
  return [];
}

export type Access = { role: Role; scope: Scope[] };

/**
 * The role and reforms a choice is saved as. `problem` is set when an institution is given a
 * right it cannot have (edit or approve): the form says so and nothing is saved.
 */
export function choiceToAccess(choice: AccessChoice, reforms: readonly string[]): Access & { problem: boolean } {
  const level = (reform: string): Level => choice.levels[reform] ?? 'none';
  if (choice.kind === 'super_admin' || choice.kind === 'programme_admin') return { role: choice.kind, scope: [], problem: false };
  if (choice.kind === 'merl') return { role: 'merl_officer', scope: [], problem: false };
  if (choice.kind === 'institution') {
    return {
      role: 'viewer_counterpart',
      scope: reforms.filter((r) => level(r) !== 'none').map((r) => ({ reformId: r, canApprove: false })),
      problem: reforms.some((r) => level(r) === 'edit' || level(r) === 'approve'),
    };
  }
  const scope = reforms.filter((r) => level(r) === 'edit' || level(r) === 'approve').map((r) => ({ reformId: r, canApprove: level(r) === 'approve' }));
  const role: Role = scope.some((s) => s.canApprove) ? 'reform_lead' : scope.length > 0 ? 'contributor' : 'viewer_internal';
  return { role, scope, problem: false };
}

/** The choice that shows an existing account on the form. */
export function accessToChoice(role: Role, scope: readonly Scope[], reforms: readonly string[]): AccessChoice {
  const inScope = (reform: string) => scope.find((s) => s.reformId === reform);
  const all = (level: Level) => Object.fromEntries(reforms.map((r) => [r, level]));
  if (role === 'super_admin' || role === 'programme_admin') return { kind: role, levels: all('view') };
  if (role === 'merl_officer') return { kind: 'merl', levels: all('view') };
  if (role === 'viewer_counterpart') return { kind: 'institution', levels: Object.fromEntries(reforms.map((r) => [r, inScope(r) ? 'view' : 'none'])) };
  if (role === 'viewer_internal') return { kind: 'staff', levels: all('view') };
  return {
    kind: 'staff',
    levels: Object.fromEntries(reforms.map((r) => [r, role === 'reform_lead' && inScope(r)?.canApprove ? 'approve' : inScope(r) ? 'edit' : 'view'])),
  };
}

/**
 * A reform lead who approves for no reform. The form has no such choice, so saving it makes them
 * a contributor, who cannot add risks, record decisions or upload workbooks. The page warns first.
 */
export const leadWithoutApproval = (role: Role, scope: readonly Scope[]): boolean => role === 'reform_lead' && !scope.some((s) => s.canApprove);

/** What a choice is saved as, in the parts the form's summary line needs. */
export function summarise(choice: AccessChoice, reforms: readonly string[]): { role: Role; view: string[]; edit: string[]; approve: string[] } {
  const { role, scope } = choiceToAccess(choice, reforms);
  return {
    role,
    view: role === 'viewer_counterpart' ? scope.map((s) => s.reformId) : [],
    edit: scope.filter((s) => !s.canApprove && role !== 'viewer_counterpart').map((s) => s.reformId),
    approve: scope.filter((s) => s.canApprove).map((s) => s.reformId),
  };
}

/** The catalogue key of the summary line (under `admin.`), by what was chosen. */
export function summaryKey(s: ReturnType<typeof summarise>): string {
  if (s.role === 'viewer_counterpart') return s.view.length > 0 ? 'saved_as_counterpart' : 'saved_as_counterpart_none';
  if (s.role === 'reform_lead') return s.edit.length > 0 ? 'saved_as_lead_and_edits' : 'saved_as_lead';
  return `saved_as_${s.role}`;
}
