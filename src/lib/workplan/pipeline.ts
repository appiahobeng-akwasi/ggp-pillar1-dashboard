// Work plan import (decision 202) end to end, shared by the page and the command-line script: read
// what the converter needs from the database, then read, convert and write the file. The
// database is only read. The page reads the items as the person (row-level security) and the
// free IDs with the server's role, as the pre-filled template does; the script reads both on its
// own connection.
import type pg from 'pg';
import type { Lang } from '../../i18n';
import { nextFreeIds } from '../bulk/next-ids';
import { convertWorkplan, type WorkplanContext } from './convert';
import { fold, readWorkplan } from './read';
import type { WorkplanConversion, WorkplanDeliverableChoice } from './types';
import { buildWorkplanUpload } from './write';

type Db = Pick<pg.ClientBase, 'query'>;

/** Delivery items that are live: not archived, not cancelled. */
const DELIVERABLES = `select d.deliverable_id as id, d.name, w.reform_id as "reformId", w.name as "workstreamName"
                        from deliverables d join workstreams w using (workstream_id)
                       where d.archived_at is null and d.status <> 'cancelled'
                       order by w.reform_id, w.workstream_id, d.deliverable_id`;
const ACTIVITIES = `select activity_id as id, name, deliverable_id as "deliverableId" from activities
                     where archived_at is null and status <> 'cancelled' order by activity_id`;
const MILESTONES = `select milestone_id as id, name, deliverable_id as "deliverableId" from milestones
                     where archived_at is null and status <> 'cancelled' order by milestone_id`;

/** The deliverables a person can see, for the default-deliverable choice. */
export async function deliverableChoices(db: Db): Promise<WorkplanDeliverableChoice[]> {
  return (await db.query<WorkplanDeliverableChoice>(DELIVERABLES)).rows;
}

/** What the converter matches against: read as the person, so they match only what they can see. */
export async function visibleItems(db: Db): Promise<Pick<WorkplanContext, 'deliverables' | 'activities' | 'milestones'> & { reforms: string[] }> {
  const reforms = (await db.query<{ reform_id: string }>('select reform_id from reforms order by reform_id')).rows.map((r) => r.reform_id);
  return {
    reforms,
    deliverables: await deliverableChoices(db),
    activities: (await db.query<WorkplanContext['activities'][number]>(ACTIVITIES)).rows,
    milestones: (await db.query<WorkplanContext['milestones'][number]>(MILESTONES)).rows,
  };
}

/** The first free activity ID of each reform and the first free milestone ID. */
export async function freeIds(db: Db, reforms: string[]): Promise<Pick<WorkplanContext, 'nextActivityIds' | 'nextMilestoneId'>> {
  const ids = await nextFreeIds(db, reforms, 1);
  const nextActivityIds: Record<string, string> = {};
  for (const n of ids) if (n.sheet === 'Activities' && n.reform && n.ids[0]) nextActivityIds[n.reform] = n.ids[0];
  const nextMilestoneId = ids.find((n) => n.sheet === 'Milestones')?.ids[0] ?? 'MS-001';
  return { nextActivityIds, nextMilestoneId };
}

/** The download's name: the work plan's, in plain letters, with "upload" and the date. */
export function uploadFileName(source: string, today: string): string {
  const base = fold(source.replace(/\.[^.]+$/, ''))
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60);
  return `${base || 'work_plan'}_upload_${today}.xlsx`;
}

export type ConvertFileInput = {
  bytes: Uint8Array;
  fileName: string;
  context: WorkplanContext;
  template: Uint8Array;
  lang: Lang;
};

export function convertWorkplanFile(input: ConvertFileInput): WorkplanConversion {
  const read = readWorkplan(input.bytes);
  if (!read.ok) return { ok: false, error: read.error };
  const converted = convertWorkplan(read.workplan, input.context);
  if (converted.activities.length + converted.milestones.length === 0) return { ok: false, error: 'nothing_to_convert' };
  const file = buildWorkplanUpload({ template: input.template, converted, lang: input.lang, sourceName: input.fileName, convertedOn: input.context.today });
  return {
    ok: true,
    file,
    fileName: uploadFileName(input.fileName, input.context.today),
    lines: converted.lines,
    notes: converted.notes,
    counts: converted.counts,
  };
}
