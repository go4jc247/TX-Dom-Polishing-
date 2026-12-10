// Where the study page keeps its results: the browser's database (IndexedDB), which holds far more than page storage
// (Deep mode writes tens of thousands of lines a night). Results kept in page storage by version 15.70 are still read.

const DB = "tx-dom-study";
const STORE = "results";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("the study's database would not open"));
  });
}

function done<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("the study's database failed"));
  });
}

function oldText(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** The text kept under `key`, or null. */
export async function readText(key: string): Promise<string | null> {
  try {
    const db = await openDb();
    const value: unknown = await done(db.transaction(STORE).objectStore(STORE).get(key));
    return typeof value === "string" ? value : oldText(key);
  } catch {
    return oldText(key);
  }
}

/** Keeps `value` under `key`; false when the browser refused. */
export async function writeText(key: string, value: string): Promise<boolean> {
  try {
    const db = await openDb();
    await done(db.transaction(STORE, "readwrite").objectStore(STORE).put(value, key));
    return true;
  } catch {
    return false;
  }
}

/** A small setting kept in page storage, or null. */
export function readSetting(key: string): string | null {
  return oldText(key);
}

export function writeSetting(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // A setting not kept is only typed again next time.
  }
}
