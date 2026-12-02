// Keeping a talk through a reload of its page (Ben, 2026-11-30). Only when the presenter ticks
// "Keep these slides if this page is reloaded", for slides opened from a file on this device.
//
// The PDF, its title and its Seminar code are encrypted with a key made for this tab and put in
// IndexedDB. The key sits in sessionStorage, which the browser drops when the tab is closed, so
// what is left in IndexedDB after that can't be read by anything; it is deleted on a later visit.
// Leaving or ending the talk, or unticking the box, deletes both at once.

const DB = "seminar-keep";
const STORE = "decks";
const SESSION_KEY = "seminar.keep";
const WANTED_KEY = "seminar.keepOnReload";
/** A kept copy older than this belongs to a tab that is long gone. */
const STALE_MS = 24 * 60 * 60 * 1000;

export interface KeptTalk {
  readonly pdf: ArrayBuffer;
  readonly title: string;
  readonly code: string;
  /** The web address the slides were loaded from, if they were. */
  readonly url?: string;
}

interface Row {
  iv: Uint8Array<ArrayBuffer>;
  data: ArrayBuffer;
  at: number;
}

export const canKeep = (): boolean => typeof indexedDB !== "undefined" && typeof sessionStorage !== "undefined";

/** The tick-box as it was last left on this device. */
export function keepWanted(): boolean {
  try {
    return localStorage.getItem(WANTED_KEY) === "1";
  } catch {
    return false;
  }
}

export function setKeepWanted(on: boolean): void {
  try {
    if (on) localStorage.setItem(WANTED_KEY, "1");
    else localStorage.removeItem(WANTED_KEY);
  } catch {
    // storage is off: the box simply starts unticked next time
  }
}

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("no database"));
  });
}

async function withStore<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const request = run(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(request.result);
      tx.onerror = () => reject(tx.error ?? new Error("storage failed"));
      tx.onabort = () => reject(tx.error ?? new Error("storage failed"));
    });
  } finally {
    db.close();
  }
}

/** True if the database is there at all. Opening it would create it, and nothing may be created unasked. */
async function exists(): Promise<boolean> {
  if (typeof indexedDB === "undefined" || typeof indexedDB.databases !== "function") return false;
  try {
    return (await indexedDB.databases()).some((d) => d.name === DB);
  } catch {
    return false;
  }
}

/** With nothing left in it, the database itself goes. */
async function dropIfEmpty(): Promise<void> {
  if (!(await exists())) return;
  const left = await withStore("readonly", (store) => store.count());
  if (left !== 0) return;
  await new Promise<void>((resolve) => {
    const request = indexedDB.deleteDatabase(DB);
    request.onsuccess = request.onerror = request.onblocked = () => resolve();
  });
}

const toBase64 = (bytes: Uint8Array): string => btoa(String.fromCharCode(...bytes));
const fromBase64 = (text: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

/** `key` is null once the copy is being forgotten: the row may still be there, unreadable, to be deleted. */
function session(): { id: string; key: string | null } | null {
  try {
    const parsed: unknown = JSON.parse(sessionStorage.getItem(SESSION_KEY) ?? "null");
    if (typeof parsed !== "object" || parsed === null) return null;
    const { id, key } = parsed as { id?: unknown; key?: unknown };
    return typeof id === "string" ? { id, key: typeof key === "string" ? key : null } : null;
  } catch {
    return null;
  }
}

/** Keeps this talk for a reload of this tab, replacing whatever the tab kept before. */
export function keepTalk(talk: KeptTalk): Promise<void> {
  return inTurn(() => keepNow(talk));
}

async function keepNow(talk: KeptTalk): Promise<void> {
  const id = session()?.id ?? crypto.randomUUID();
  const raw = crypto.getRandomValues(new Uint8Array(32));
  const key = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt"]);
  const head = new TextEncoder().encode(JSON.stringify({ title: talk.title, code: talk.code, ...(talk.url ? { url: talk.url } : {}) }));
  const plain = new Uint8Array(4 + head.length + talk.pdf.byteLength);
  new DataView(plain.buffer).setUint32(0, head.length);
  plain.set(head, 4);
  plain.set(new Uint8Array(talk.pdf), 4 + head.length);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plain);
  const row: Row = { iv, data, at: Date.now() };
  await withStore("readwrite", (store) => store.put(row, id));
  sessionStorage.setItem(SESSION_KEY, JSON.stringify({ id, key: toBase64(raw) }));
}

/** The talk this tab kept before it was reloaded, or null. Anything unreadable is deleted. */
export async function restoreTalk(): Promise<KeptTalk | null> {
  const held = session();
  if (!held) return null;
  try {
    // A forgetting that the last page did not live to finish is finished here.
    if (held.key === null || !(await exists())) throw new Error("nothing kept");
    const row = (await withStore("readonly", (store) => store.get(held.id) as IDBRequest<Row | undefined>)) ?? null;
    if (!row) throw new Error("nothing kept");
    const key = await crypto.subtle.importKey("raw", fromBase64(held.key), "AES-GCM", false, ["decrypt"]);
    const plain = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: row.iv }, key, row.data));
    const headLength = new DataView(plain.buffer).getUint32(0);
    const head = JSON.parse(new TextDecoder().decode(plain.subarray(4, 4 + headLength))) as { title?: unknown; code?: unknown; url?: unknown };
    if (typeof head.title !== "string" || typeof head.code !== "string") throw new Error("damaged");
    return { pdf: plain.slice(4 + headLength).buffer, title: head.title, code: head.code, ...(typeof head.url === "string" ? { url: head.url } : {}) };
  } catch {
    await forgetTalk();
    return null;
  }
}

/**
 * Keeping and forgetting run one after another, never across each other, and `keepSettled`
 * resolves when all of it is done: a page about to go waits for that, so a deletion is never
 * cut off half way.
 */
let queue: Promise<void> = Promise.resolve();
const inTurn = (work: () => Promise<void>): Promise<void> => {
  const run = queue.then(work);
  queue = run.catch(() => {});
  return run;
};
export const keepSettled = (): Promise<void> => queue;

/** Deletes what this tab kept, and its key. */
export function forgetTalk(): Promise<void> {
  return inTurn(forgetNow);
}

async function forgetNow(): Promise<void> {
  const held = session();
  if (!held) return;
  // The key goes first, and at once: from here the copy can't be read. The row's id stays until
  // the row is gone, so that a page reloaded in the middle of this finishes the job.
  try {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify({ id: held.id }));
  } catch {
    // storage is off: there is nothing to finish either
  }
  try {
    if (await exists()) {
      await withStore("readwrite", (store) => store.delete(held.id));
      await dropIfEmpty();
    }
  } catch {
    // unreadable without its key in any case
  }
  try {
    sessionStorage.removeItem(SESSION_KEY);
  } catch {
    // nothing to remove
  }
}

/** Deletes copies left by tabs that were closed without leaving their talk. */
export function sweepKept(): Promise<void> {
  return inTurn(sweepNow);
}

async function sweepNow(): Promise<void> {
  if (!(await exists())) return;
  try {
    const db = await open();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE, "readwrite");
      const cursor = tx.objectStore(STORE).openCursor();
      cursor.onsuccess = () => {
        const at = cursor.result;
        if (!at) return;
        if (Date.now() - (at.value as Row).at > STALE_MS) at.delete();
        at.continue();
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    });
    db.close();
    await dropIfEmpty();
  } catch {
    // no storage: nothing was kept
  }
}
