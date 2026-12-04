// Server side of the single-record forms (decisions 152 to 154): who is offered them, where a new
// record may go, the stored reform being changed, and whether the rule set in force checks a
// reform at all. Reads run as the signed-in person (row-level security); sending goes through
// sendUpdate, like the update card. The database decides what each person may send (rule B11)
// and approve; this only decides what to show.
import type pg from 'pg';
import { loadInstitutionChoices, type InstitutionChoice } from './institution-choices';
import { ruleSetCovers } from './gate/engine';
import { SCHEMA_LISTS } from './gate/entities';
import { parseRuleSet } from './gate/rules';
import { parentValue, PARENT_TYPES, type Addable, type Parent, type SingleField } from './single-record';

type User = NonNullable<App.Locals['user']>;

/** Roles that may propose a change to a reform's records (the role table in docs/01 section 3). */
const PROPOSER_ROLES = ['super_admin', 'programme_admin', 'reform_lead', 'contributor'];

export const isAdminRole = (user: Pick<User, 'role'>) => user.role === 'super_admin' || user.role === 'programme_admin';

/** May this person propose changes at all? Which reforms is for proposableReforms(). */
export function mayPropose(user: Pick<User, 'role'>): boolean {
  return PROPOSER_ROLES.includes(user.role);
}

/** May this person name the person who updates an item (decision 23)? */
export function mayAssignOwner(user: Pick<User, 'role'>): boolean {
  return isAdminRole(user) || user.role === 'reform_lead';
}

/**
 * The reforms this person may propose changes for: every reform for an administrator, the reforms
 * in their scope for a reform lead or a contributor, none for anyone else. The same rule as
 * user_can_submit() in the database, which checks again when the change is sent.
 */
export async function proposableReforms(db: pg.PoolClient, user: Pick<User, 'role'>): Promise<string[]> {
  if (!mayPropose(user)) return [];
  const { rows } = await db.query<{ reform_id: string }>(
    isAdminRole(user) ? 'select reform_id from reforms order by reform_id' : 'select reform_id from reforms where reform_id = any (my_reform_ids()) order by reform_id',
  );
  return rows.map((r) => r.reform_id);
}

/**
 * Does the rule set in force check a reform's details? The database's current rule set is the
 * one the gate runs, so it is the one asked. Until it names `reform` in its blocking rules, the
 * form is not offered: a change the gate cannot check is not sent (decision 152).
 *
 * Call it on the server's own connection (inServerTransaction), as the gate reads the rule set:
 * the answer is the same for everyone and must not depend on who is asking.
 */
export async function reformDetailsOpen(db: pg.ClientBase): Promise<boolean> {
  const { rows } = await db.query<{ rules: unknown }>('select rules from dq_rulesets where is_current');
  return rows[0] !== undefined && ruleSetCovers('reform', 'web_form', parseRuleSet(rows[0].rules));
}

export type StoredReform = { id: string; record: Record<string, unknown>; version: string };

export async function loadReform(db: pg.PoolClient, id: string): Promise<StoredReform | null> {
  const { rows } = await db.query<{ record: Record<string, unknown>; version: string }>('select to_jsonb(r) as record, r.updated_at::text as version from reforms r where r.reform_id = $1', [id]);
  return rows[0] ? { id, record: rows[0].record, version: rows[0].version } : null;
}

/**
 * Where this person may put a new record of this kind: the reforms they may propose for, and the
 * workstreams or instruments of those reforms that they can see. A milestone goes under an
 * instrument or straight under a reform.
 */
export async function loadParents(db: pg.PoolClient, entity: Addable, reforms: readonly string[], lang: 'en' | 'fr'): Promise<Parent[]> {
  const parents: Parent[] = [];
  for (const type of PARENT_TYPES[entity]) {
    const { rows } = await db.query<{ id: string; reform: string; name: string }>(
      type === 'reform'
        ? `select reform_id as id, reform_id as reform, ${lang === 'fr' ? 'coalesce(name_fr, name_en)' : 'name_en'} as name from reforms where reform_id = any ($1) order by reform_id`
        : type === 'workstream'
          ? 'select workstream_id as id, reform_id as reform, name from workstreams where reform_id = any ($1) and archived_at is null order by workstream_id'
          : `select d.deliverable_id as id, w.reform_id as reform, d.name from deliverables d join workstreams w using (workstream_id)
              where w.reform_id = any ($1) and d.archived_at is null order by d.deliverable_id`,
      [reforms],
    );
    for (const row of rows) parents.push({ value: parentValue(type, row.id), reform: row.reform, label: `${row.id} · ${row.name}` });
  }
  return parents;
}

export type Choice = { code: string; label_en: string; label_fr: string };
export type SingleChoices = { lists: Record<string, Choice[]>; people: { person_id: string; full_name: string }[]; institutions: InstitutionChoice[] };

/** The choices a form's fields offer: its controlled lists, and people when it names a person. */
export async function loadSingleChoices(db: pg.PoolClient, fields: readonly SingleField[]): Promise<SingleChoices> {
  const names = [...new Set(fields.flatMap((f) => (f.list ? [f.list] : [])))];
  const lists = await db.query<Choice & { list_name: string }>('select list_name, code, label_en, label_fr from lookup_values where is_active and list_name = any ($1) order by list_name, sort_order', [names]);
  const grouped: Record<string, Choice[]> = {};
  for (const row of lists.rows) (grouped[row.list_name] ??= []).push({ code: row.code, label_en: row.label_en, label_fr: row.label_fr });
  const people = fields.some((f) => f.kind === 'person')
    ? (await db.query<{ person_id: string; full_name: string }>('select person_id, full_name from people where is_active order by full_name')).rows
    : [];
  const institutions = fields.some((f) => f.name === 'owner_institution') ? await loadInstitutionChoices(db) : [];
  return { lists: grouped, people, institutions };
}

/** Codes of every list the form uses, for the live hints (the server run decides). */
export function singleHintLists(choices: SingleChoices): Record<string, readonly string[]> {
  return { ...Object.fromEntries(Object.entries(choices.lists).map(([name, items]) => [name, items.map((c) => c.code)])), ...SCHEMA_LISTS };
}
