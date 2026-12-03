// Work plan import (decision 202), on the server: what the page calls.
import manifest from '../../../templates/template_manifest.v1.json';
import type { Lang } from '../../i18n';
import { templateBytes } from '../bulk/template-download';
import type { TemplateManifest } from '../gate/template';
import { asUser, inServerTransaction } from '../server-db';
import { kinshasaDay } from '../time';
import { convertWorkplanFile, deliverableChoices, freeIds, visibleItems } from './pipeline';
import type { WorkplanConversion, WorkplanDeliverableChoice } from './types';

export type { WorkplanConversion, WorkplanDeliverableChoice } from './types';

type User = NonNullable<App.Locals['user']>;

/** The largest work plan file the page accepts. */
export const MAX_WORKPLAN_BYTES = 10 * 1024 * 1024;

export type ConvertInput = {
  bytes: Uint8Array;
  fileName: string;
  /** For rows with an empty Livrable column; null leaves deliverable_id for the person to fill in. */
  defaultDeliverableId: string | null;
  lang: Lang;
};

/**
 * The newest template version: the file is made fresh, and only that version has the
 * owner_institution column, which an item may need when its Responsable is not a person on the
 * dashboard (rule B08). Uploads accept it (rule F03).
 */
const NEWEST: TemplateManifest = { ...manifest, offered_version: manifest.version };

/**
 * Reads the work plan and returns the filled bulk upload file. The items it matches against are
 * read as the person (row-level security decides which deliverables, activities and milestones
 * they can see). Writes nothing.
 */
export async function convertWorkplanFor(user: User, input: ConvertInput): Promise<WorkplanConversion> {
  const items = await asUser(user.claims, (db) => visibleItems(db));
  const ids = await inServerTransaction((db) => freeIds(db, items.reforms));
  return convertWorkplanFile({
    bytes: input.bytes,
    fileName: input.fileName,
    lang: input.lang,
    template: templateBytes(NEWEST).bytes,
    context: { ...items, ...ids, today: kinshasaDay(new Date().toISOString()), defaultDeliverableId: input.defaultDeliverableId },
  });
}

/** The deliverables the person can see, for the default-deliverable choice. */
export async function workplanDeliverables(user: User): Promise<WorkplanDeliverableChoice[]> {
  return asUser(user.claims, (db) => deliverableChoices(db));
}
