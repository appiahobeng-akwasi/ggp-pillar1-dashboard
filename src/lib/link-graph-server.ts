// Reads the records behind the Connections graph (decision 212) as the signed-in person, so
// row-level security decides what comes back. One round trip.
import type { AuthClaims } from './auth';
import type { GraphRows } from './link-graph';
import { GRAPH_LOOKUPS, GRAPH_SQL } from './link-graph-sql';
import { asUser } from './server-db';
import type { LookupRow } from './views';

export type GraphData = GraphRows & { lookups: LookupRow[] };

/** `internal` is whether to ask for indicators. The database refuses them to anyone else anyway. */
export async function loadGraph(claims: AuthClaims, internal: boolean): Promise<GraphData> {
  return asUser(claims, async (db) => {
    const { rows } = await db.query<GraphData>(GRAPH_SQL, [internal, GRAPH_LOOKUPS]);
    const row = rows[0];
    if (!row) throw new Error('The Connections query returned no row.');
    return row;
  });
}
