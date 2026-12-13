/**
 * Interview recordings live only in this browser (IndexedDB). They are never uploaded:
 * the API receives the transcript text, exactly as with typed answers.
 *
 * A session can have several parts ("takes"): reloading or rejoining a call starts a new part instead of
 * overwriting the earlier one. While a part is being recorded its chunks are written as they arrive, so a
 * reload or crash keeps everything up to the last second; unfinished parts are assembled on the next read.
 */
/** `questionId` ties a marker to the interviewer message it marks (absent on recordings made before it existed). */
export interface RecordingMarker { t: number; label: string; questionId?: number }
export interface StoredRecording {
  sessionId: number;
  /** 1-based part number within the session. */
  take: number;
  blob: Blob;
  mime: string;
  kind: 'video' | 'audio';
  markers: RecordingMarker[];
  durationSec: number;
  createdAt: string;
}
type PendingTake = Omit<StoredRecording, 'blob'>;

const DB = 'careerpilot-recordings';
const LEGACY = 'recordings';
const TAKES = 'takes';
const PENDING = 'pending';
const CHUNKS = 'chunks';
export const RECORDING_SAVED_EVENT = 'cp-recording-saved';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 3);
    req.onupgradeneeded = () => {
      const db = req.result;
      const tx = req.transaction!;
      if (!db.objectStoreNames.contains(TAKES)) db.createObjectStore(TAKES, { keyPath: ['sessionId', 'take'] });
      if (!db.objectStoreNames.contains(PENDING)) db.createObjectStore(PENDING, { keyPath: ['sessionId', 'take'] });
      if (!db.objectStoreNames.contains(CHUNKS)) db.createObjectStore(CHUNKS, { keyPath: ['sessionId', 'take', 'seq'] });
      // v1 kept one recording per session; carry it over as part 1.
      if (db.objectStoreNames.contains(LEGACY)) {
        const takes = tx.objectStore(TAKES);
        tx.objectStore(LEGACY).openCursor().onsuccess = (ev) => {
          const cur = (ev.target as IDBRequest<IDBCursorWithValue | null>).result;
          if (!cur) { db.deleteObjectStore(LEGACY); return; }
          takes.put({ ...cur.value, take: 1 });
          cur.continue();
        };
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/** Runs `fn` in one transaction over `stores` and resolves with its result once the transaction commits. */
async function tx<T>(stores: string[], mode: IDBTransactionMode, fn: (s: Record<string, IDBObjectStore>) => IDBRequest<T> | void): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const t = db.transaction(stores, mode);
      const req = fn(Object.fromEntries(stores.map((n) => [n, t.objectStore(n)])));
      t.oncomplete = () => resolve(req ? req.result : (undefined as T));
      t.onabort = () => reject(t.error ?? new Error('Recording storage transaction was aborted.'));
      t.onerror = () => reject(t.error);
    });
  } finally {
    db.close();
  }
}

const range = (sessionId: number) => IDBKeyRange.bound([sessionId], [sessionId, []]);
const takeRange = (sessionId: number, take: number) => IDBKeyRange.bound([sessionId, take], [sessionId, take, []]);

// ---------------------------------------------------------------------------
// Writing a part while it records
// ---------------------------------------------------------------------------

/**
 * Reserves the next part number for a session and records its metadata. Calls are serialised so two parts
 * started back to back (a remount, a quick rejoin) never get the same number.
 */
let allocating: Promise<unknown> = Promise.resolve();
export function beginTake(sessionId: number, kind: 'video' | 'audio', mime: string): Promise<number> {
  const next = allocating.then(() => allocateTake(sessionId, kind, mime));
  allocating = next.catch(() => undefined);
  return next;
}
async function allocateTake(sessionId: number, kind: 'video' | 'audio', mime: string): Promise<number> {
  const [done, pending] = await Promise.all([
    tx<IDBValidKey[]>([TAKES], 'readonly', (s) => s[TAKES].getAllKeys(range(sessionId))),
    tx<IDBValidKey[]>([PENDING], 'readonly', (s) => s[PENDING].getAllKeys(range(sessionId))),
  ]);
  const take = [...done, ...pending].reduce<number>((m, k) => Math.max(m, (k as [number, number])[1]), 0) + 1;
  const meta: PendingTake = { sessionId, take, kind, mime, markers: [], durationSec: 0, createdAt: new Date().toISOString() };
  await tx([PENDING], 'readwrite', (s) => s[PENDING].put(meta));
  return take;
}
export const appendChunk = (sessionId: number, take: number, seq: number, blob: Blob) =>
  tx([CHUNKS], 'readwrite', (s) => s[CHUNKS].put({ sessionId, take, seq, blob }));
export async function updateTake(sessionId: number, take: number, patch: Partial<Pick<PendingTake, 'markers' | 'durationSec'>>) {
  await tx([PENDING], 'readwrite', (s) => {
    const req = s[PENDING].get([sessionId, take]);
    req.onsuccess = () => { if (req.result) s[PENDING].put({ ...req.result, ...patch }); };
  });
}

/** Assembles a part's chunks into one recording and clears its working data. */
export async function finishTake(sessionId: number, take: number, final?: Partial<Pick<PendingTake, 'markers' | 'durationSec'>>) {
  const meta = await tx<PendingTake | undefined>([PENDING], 'readonly', (s) => s[PENDING].get([sessionId, take]));
  if (!meta) return;
  const chunks = await tx<{ seq: number; blob: Blob }[]>([CHUNKS], 'readonly', (s) => s[CHUNKS].getAll(takeRange(sessionId, take)));
  const blob = new Blob(chunks.sort((a, b) => a.seq - b.seq).map((c) => c.blob), { type: meta.mime });
  const rec: StoredRecording = { ...meta, ...final, blob };
  await tx([TAKES, PENDING, CHUNKS], 'readwrite', (s) => {
    // Nothing worth keeping (no data, or under a second with no question marked).
    if (blob.size > 0 && (rec.markers.length > 0 || rec.durationSec > 1)) s[TAKES].put(rec);
    s[PENDING].delete([sessionId, take]);
    s[CHUNKS].delete(takeRange(sessionId, take));
  });
  window.dispatchEvent(new CustomEvent(RECORDING_SAVED_EVENT, { detail: sessionId }));
}

/** Parts left unfinished by a reload or crash are assembled from their saved chunks. */
async function recover(sessionId?: number) {
  const keys = await tx<IDBValidKey[]>([PENDING], 'readonly', (s) => s[PENDING].getAllKeys(sessionId == null ? undefined : range(sessionId)));
  for (const k of keys as [number, number][]) if (!live.has(`${k[0]}:${k[1]}`)) await finishTake(k[0], k[1]);
}
/** Parts being recorded in this tab right now; never "recovered" from under the recorder. */
const live = new Set<string>();
export const markLive = (sessionId: number, take: number, on: boolean) => { if (on) live.add(`${sessionId}:${take}`); else live.delete(`${sessionId}:${take}`); };

// ---------------------------------------------------------------------------
// Reading and deleting
// ---------------------------------------------------------------------------

/** Parts of one session, oldest first. */
export async function getRecordings(sessionId: number): Promise<StoredRecording[]> {
  try {
    await recover(sessionId);
    return await tx<StoredRecording[]>([TAKES], 'readonly', (s) => s[TAKES].getAll(range(sessionId)));
  } catch { return []; }
}
/** Deletes every part of a session, including any unfinished one. */
export const deleteRecording = (sessionId: number) => tx([TAKES, PENDING, CHUNKS], 'readwrite', (s) => {
  s[TAKES].delete(range(sessionId));
  s[PENDING].delete(range(sessionId));
  s[CHUNKS].delete(range(sessionId));
});
export async function listRecordings(): Promise<StoredRecording[]> {
  try {
    await recover();
    return await tx<StoredRecording[]>([TAKES], 'readonly', (s) => s[TAKES].getAll());
  } catch { return []; }
}
