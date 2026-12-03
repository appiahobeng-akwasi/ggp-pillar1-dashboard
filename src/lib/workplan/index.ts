// Work plan import (decision 202), on the server: what the page and the script call.
import type { Lang } from '../../i18n';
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
 * Reads the work plan and returns the filled bulk upload file, read as the person (row-level
 * security decides which deliverables, activities and milestones they can match against).
 * Writes nothing.
 */
export async function convertWorkplanFor(user: User, input: ConvertInput): Promise<WorkplanConversion> {
  void user;
  void input;
  throw new Error('convertWorkplanFor: not built yet');
}

/** The deliverables the person can see, for the default-deliverable choice. */
export async function workplanDeliverables(user: User): Promise<WorkplanDeliverableChoice[]> {
  void user;
  throw new Error('workplanDeliverables: not built yet');
}
