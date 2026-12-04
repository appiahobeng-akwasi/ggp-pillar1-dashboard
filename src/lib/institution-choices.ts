import type pg from 'pg';

export type InstitutionChoice = { name: string; acronym: string | null; institution_type: string | null };

/** Use the caller's user-scoped connection, just like the other form choices. */
export async function loadInstitutionChoices(db: pg.PoolClient): Promise<InstitutionChoice[]> {
  const { rows } = await db.query<InstitutionChoice>(
    'select name, acronym, institution_type from institutions order by lower(coalesce(nullif(acronym, \'\'), name)), name',
  );
  return rows;
}
