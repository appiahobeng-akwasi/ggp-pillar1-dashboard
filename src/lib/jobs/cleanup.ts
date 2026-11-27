// Removes uploaded evidence files that were never attached to an approved evidence item or active
// submission (decision 25, open Q36). Runs during the nightly job: first finds candidates older
// than the grace window, removes each object from storage outside any database lock, then deletes
// its bookkeeping row only once storage removal succeeds (or the object is already gone).
import type pg from 'pg';
import { storage } from '../platform/s3-storage';
import { inServerTransaction } from '../server-db';

export const ABANDONED_UPLOAD_HOURS = 24;
const BATCH_LIMIT = 200;

export type AbandonedUpload = { upload_id: string; file_path: string };

/** Finds uploads older than `olderThanHours` not referenced by any evidence item or active submission. */
export async function findAbandonedUploads(db: pg.ClientBase, olderThanHours = ABANDONED_UPLOAD_HOURS): Promise<AbandonedUpload[]> {
  const hours = Math.max(1, Math.floor(olderThanHours));
  const { rows } = await db.query<AbandonedUpload>(
    `select u.upload_id::text, u.file_path
       from evidence_uploads u
      where u.created_at < now() - make_interval(hours => $1)
        and not exists (select 1 from evidence_items e where e.file_path = u.file_path)
        and not exists (select 1 from submissions s where s.instruction_upload_id = u.upload_id)
        and not exists (
          select 1 from submissions s,
                        jsonb_array_elements(coalesce(s.payload -> 'rows', '[]'::jsonb)) as r
           where s.status in ('draft', 'proposed', 'returned', 'approved', 'applied')
             and (r ->> 'upload_id' = u.upload_id::text or r -> 'fields' ->> 'file_path' = u.file_path)
        )
      order by u.created_at
      limit $2`,
    [hours, BATCH_LIMIT],
  );
  return rows;
}

function isNotFound(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const code = 'name' in error ? String(error.name) : '';
  const status = '$metadata' in error && error.$metadata && typeof error.$metadata === 'object' && 'httpStatusCode' in error.$metadata ? Number(error.$metadata.httpStatusCode) : 0;
  return code === 'NoSuchKey' || code === 'NotFound' || status === 404;
}

/** Cleans up abandoned uploads in storage and the database. Safe to call repeatedly. */
export async function cleanupAbandonedUploads(
  olderThanHours = ABANDONED_UPLOAD_HOURS,
  removeObject: (key: string) => Promise<void> = (key) => storage.remove(key),
): Promise<{ abandoned_uploads_removed: number }> {
  const candidates = await inServerTransaction((db) => findAbandonedUploads(db, olderThanHours));
  if (candidates.length === 0) return { abandoned_uploads_removed: 0 };

  const removedIds: string[] = [];
  for (const item of candidates) {
    try {
      await removeObject(item.file_path);
      removedIds.push(item.upload_id);
    } catch (error) {
      if (isNotFound(error)) removedIds.push(item.upload_id);
    }
  }
  if (removedIds.length === 0) return { abandoned_uploads_removed: 0 };

  const deleted = await inServerTransaction(async (db) => {
    const { rowCount } = await db.query('delete from evidence_uploads where upload_id = any ($1::uuid[])', [removedIds]);
    return rowCount ?? 0;
  });
  return { abandoned_uploads_removed: deleted };
}
