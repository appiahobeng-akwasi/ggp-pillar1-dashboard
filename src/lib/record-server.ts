// Server side of on-screen entry for risks and decisions (decision 123): who may use it, the
// choices the form offers, the stored risk being updated, and the decision ID reserved for its
// actions. Sending goes through sendUpdate, like the update card.
import type pg from 'pg';
import { SCHEMA_LISTS } from './gate/entities';
import type { RecordEntity } from './records';
import { inServerTransaction } from './server-db';

type User = NonNullable<App.Locals['user']>;

/** Who sees the forms (decision 123): administrators, and reform leads for their reforms. The
 * database decides what each may actually send (B11) and approve. */
export function mayRecord(user: User): boolean {
  return user.role === 'super_admin' || user.role === 'programme_admin' || user.role === 'reform_lead';
}
export const isAdminRole = (user: User) => user.role === 'super_admin' || user.role === 'programme_admin';

export type Choice = { code: string; label_en: string; label_fr: string };
export type RecordChoices = {
  lists: Record<string, Choice[]>;
  people: { person_id: string; full_name: string }[];
  /** Reforms this person may record for: all of them for administrators, their own for reform leads. */
  reforms: { reform_id: string; name_en: string; name_fr: string | null }[];
};

const LISTS: Record<RecordEntity, string[]> = {
  risk: ['risk_category', 'risk_status', 'treatment'],
  decision: ['decision_type', 'pathway_stage'],
};

export async function loadRecordChoices(db: pg.PoolClient, entity: RecordEntity, admin: boolean): Promise<RecordChoices> {
  const names = LISTS[entity];
  const [lists, people, reforms] = await Promise.all([
    db.query<Choice & { list_name: string }>(
      'select list_name, code, label_en, label_fr from lookup_values where is_active and list_name = any ($1) order by list_name, sort_order',
      [names],
    ),
    db.query<{ person_id: string; full_name: string }>('select person_id, full_name from people where is_active order by full_name'),
    db.query<{ reform_id: string; name_en: string; name_fr: string | null }>(
      admin
        ? 'select reform_id, name_en, name_fr from reforms order by reform_id'
        : 'select reform_id, name_en, name_fr from reforms where reform_id = any (my_reform_ids()) order by reform_id',
    ),
  ]);
  const grouped: Record<string, Choice[]> = {};
  for (const row of lists.rows) (grouped[row.list_name] ??= []).push({ code: row.code, label_en: row.label_en, label_fr: row.label_fr });
  return { lists: grouped, people: people.rows, reforms: reforms.rows };
}

/** Codes of every list the form's fields use, for the live hints (the server run decides). */
export function hintLists(choices: RecordChoices): Record<string, readonly string[]> {
  return { ...Object.fromEntries(Object.entries(choices.lists).map(([name, items]) => [name, items.map((c) => c.code)])), ...SCHEMA_LISTS };
}

export type StoredRisk = { id: string; record: Record<string, unknown>; version: string; reforms: string[] };

export async function loadRisk(db: pg.PoolClient, id: string): Promise<StoredRisk | null> {
  const { rows } = await db.query<{ record: Record<string, unknown>; version: string; reforms: string[] | null }>(
    `select to_jsonb(r) as record, r.updated_at::text as version,
            (select array_agg(l.object_id order by l.object_id) from risk_links l where l.risk_id = r.risk_id and l.object_type = 'reform') as reforms
       from risks r where r.risk_id = $1`,
    [id],
  );
  const row = rows[0];
  return row ? { id, record: row.record, version: row.version, reforms: row.reforms ?? [] } : null;
}

/**
 * The ID a new decision will have, so its actions can point at it. Reserved once per form and
 * kept when the form is sent again; a gap in the numbers when a decision is never approved is
 * harmless. The ID function is for the server only (migration 0005).
 */
export async function reserveDecisionId(kept: string | null): Promise<string> {
  return inServerTransaction(async (db) => {
    if (kept && /^DC-[0-9]{3}$/.test(kept)) {
      const used = await db.query("select object_exists('decision', $1) as used", [kept]);
      if (used.rows[0]?.used === false) return kept;
    }
    const { rows } = await db.query<{ id: string }>("select next_object_id('decision', '{}'::jsonb) as id");
    return rows[0]!.id;
  });
}
