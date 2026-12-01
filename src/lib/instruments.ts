// Reform instruments (Revised Scope of Work, decision 142): a deliverable seen as the law, decree,
// order, standard or framework being developed, with the institution that owns it and where it
// is on the seven pathway stages. The stage is worked out in the database (v_instruments,
// migration 0036) from the instrument's own milestones; nothing here works one out again.
import type pg from 'pg';

/** One pathway stage's state for an instrument, as instrument_stage_state() names it. */
export type InstrumentStageState = 'done' | 'current' | 'planned' | 'none';

export type Instrument = {
  deliverable_id: string;
  reform_id: string;
  workstream_id: string;
  name: string;
  instrument_type: string | null;
  /** The instrument's own institution, else its workstream's; null when neither names one. */
  institution: string | null;
  institution_from: 'own' | 'workstream' | null;
  is_sample: boolean;
  milestones_total: number;
  milestones_complete: number;
  /** The seven states in pathway order. */
  stage_states: InstrumentStageState[];
  /** The headline stage: the furthest under way, else the furthest complete, else null. */
  stage: string | null;
  stage_state: 'current' | 'reached' | null;
  stage_number: number | null;
  next_milestone_id: string | null;
  next_milestone_name: string | null;
  next_milestone_date: string | null;
};

export type PathwayStageName = { code: string; label_en: string; label_fr: string };

const COLUMNS = `deliverable_id, reform_id, workstream_id, name, instrument_type, institution, institution_from, is_sample,
       milestones_total, milestones_complete, stage_states, stage, stage_state, stage_number,
       next_milestone_id, next_milestone_name, next_milestone_date::text`;

/** Every instrument this person may see (row-level security decides), in ID order. */
export async function loadInstruments(db: pg.PoolClient): Promise<Instrument[]> {
  return (await db.query<Instrument>(`select ${COLUMNS} from v_instruments order by deliverable_id`)).rows;
}

export async function loadInstrument(db: pg.PoolClient, deliverableId: string): Promise<Instrument | null> {
  return (await db.query<Instrument>(`select ${COLUMNS} from v_instruments where deliverable_id = $1`, [deliverableId])).rows[0] ?? null;
}

/** The seven stages in pathway order, with their names in both languages. */
export async function loadPathwayStages(db: pg.PoolClient): Promise<PathwayStageName[]> {
  return (await db.query<PathwayStageName>('select code, label_en, label_fr from pathway_stages order by sort_order')).rows;
}
