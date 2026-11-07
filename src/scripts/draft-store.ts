// Unsent changes kept on the device (IndexedDB, CLAUDE.md rule 9), shared by the update card and
// the record forms (decision 123). Drafts are keyed per person and form, so another account on the
// same browser never sees them (decision 91).
const DB_NAME = 'ggp-dashboard';
export const DRAFT_MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;
const STORE = 'drafts';

let connection: Promise<IDBDatabase> | undefined;

/** One connection per page, opened once. */
function openDb(): Promise<IDBDatabase> {
  connection ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return connection;
}

/**
 * Runs one request in its own transaction and resolves when the transaction is complete, so a
 * saved draft is on disk before the person can leave the page (a request's "success" alone is
 * not enough: an unfinished transaction is lost when the page closes).
 */
export async function draftStore<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE, mode, { durability: 'strict' });
      const request = action(transaction.objectStore(STORE));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
      transaction.commit();
    });
  } catch {
    return undefined; // Private browsing or storage blocked: the form still works.
  }
}

