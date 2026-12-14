// The game history kept on this device (John, 2026-12-13: "unlimited history"): every game, saved as each round
// ends (host/history.ts), in the browser's IndexedDB, which holds far more than localStorage (thousands of games),
// and the player's tag as a spare (player-who.ts). Game Settings downloads them all as one file (`historyFile`) to be
// read and checked. Where IndexedDB can't open (a private window, or tests), nothing is kept and the counts are zero:
// the game plays on.

import type { HistoryEntry } from "../../host/history.ts";

const DB_NAME = "tx-dom";
const DB_VERSION = 1;
const GAMES = "games";
const META = "meta";
const TAG = "playerTag";

/** The history file Game Settings downloads: every kept game, oldest first, stamped with the app's version. */
export function historyFile(entries: readonly HistoryEntry[], version: string, now: number): string {
  const games = [...entries].sort((a, b) => a.endedAt.localeCompare(b.endedAt));
  return JSON.stringify({
    app: "tx-dom",
    kind: "game history",
    version,
    exportedAt: new Date(now).toISOString(),
    games,
  });
}

/** The history file's name for a day: "tx-dom-history-2026-12-13.json". */
export function historyFileName(now: number): string {
  return `tx-dom-history-${new Date(now).toISOString().slice(0, 10)}.json`;
}

/** A request's answer as a promise. */
function done<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB failed"));
  });
}

/** The history in IndexedDB; every call answers even when the database can't be had. */
export class HistoryDb {
  readonly #db: Promise<IDBDatabase | null>;

  constructor(factory: IDBFactory | undefined) {
    this.#db = factory === undefined ? Promise.resolve(null) : HistoryDb.#open(factory);
  }

  static async #open(factory: IDBFactory): Promise<IDBDatabase | null> {
    try {
      const request = factory.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(GAMES)) db.createObjectStore(GAMES, { keyPath: "id" });
        if (!db.objectStoreNames.contains(META)) db.createObjectStore(META);
      };
      return await done(request);
    } catch {
      return null;
    }
  }

  async #store(name: string, mode: IDBTransactionMode): Promise<IDBObjectStore | null> {
    const db = await this.#db;
    return db === null ? null : db.transaction(name, mode).objectStore(name);
  }

  /** Keeps a game as it stands; the same game kept again (after a later round) replaces itself. */
  async keep(entry: HistoryEntry): Promise<void> {
    try {
      const store = await this.#store(GAMES, "readwrite");
      if (store !== null) await done(store.put(entry));
    } catch {
      // Storage full or refused: the game isn't kept, and play goes on.
    }
  }

  /** Every kept game. */
  async all(): Promise<HistoryEntry[]> {
    try {
      const store = await this.#store(GAMES, "readonly");
      return store === null ? [] : ((await done(store.getAll())) as HistoryEntry[]);
    } catch {
      return [];
    }
  }

  /** How many games are kept. */
  async count(): Promise<number> {
    try {
      const store = await this.#store(GAMES, "readonly");
      return store === null ? 0 : await done(store.count());
    } catch {
      return 0;
    }
  }

  /** The player's tag kept here as a spare, or null. */
  async tag(): Promise<string | null> {
    try {
      const store = await this.#store(META, "readonly");
      const tag: unknown = store === null ? null : await done(store.get(TAG));
      return typeof tag === "string" ? tag : null;
    } catch {
      return null;
    }
  }

  /** Keeps the player's tag as a spare. */
  async keepTag(tag: string): Promise<void> {
    try {
      const store = await this.#store(META, "readwrite");
      if (store !== null) await done(store.put(tag, TAG));
    } catch {
      // As in keep.
    }
  }
}
