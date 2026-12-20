// Every bot tournament mini game kept on this device in full (John, 2026-12-20: "keep a detailed block of everything
// that happens every game"): each mini game's record (engine/ai/tourney-record.ts, a line per hand) with who played and
// the app's version, in IndexedDB, which holds hundreds of thousands of them where localStorage holds a few hundred.
// One store per game, so Reset can clear one game and keep the others. Where IndexedDB can't open (a private window,
// or tests), nothing is kept: the tournament plays on.

/** The games, one store each (the engine's game ids; this folder doesn't import the engine). */
const GAMES = ["t42", "tn51", "moon"] as const;
type GameId = (typeof GAMES)[number];

const DB_NAME = "tx-dom-tourney";
const DB_VERSION = 1;

/** One mini game as kept: its number, who played (A, B, C in the lines), the app's version and a line per hand. */
export interface KeptGame {
  readonly i: number;
  readonly who: readonly string[];
  readonly version: string;
  readonly lines: readonly string[];
}

function done<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB failed"));
  });
}

export class TourneyRecords {
  readonly #db: Promise<IDBDatabase | null>;

  constructor(factory: IDBFactory | undefined) {
    this.#db = factory === undefined ? Promise.resolve(null) : TourneyRecords.#open(factory);
  }

  static async #open(factory: IDBFactory): Promise<IDBDatabase | null> {
    try {
      const request = factory.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        for (const game of GAMES)
          if (!request.result.objectStoreNames.contains(game))
            request.result.createObjectStore(game, { autoIncrement: true });
      };
      return await done(request);
    } catch {
      return null;
    }
  }

  async #store(game: GameId, mode: IDBTransactionMode): Promise<IDBObjectStore | null> {
    const db = await this.#db;
    return db === null ? null : db.transaction(game, mode).objectStore(game);
  }

  /** Keeps a finished mini game. */
  async keep(game: GameId, kept: KeptGame): Promise<void> {
    try {
      const store = await this.#store(game, "readwrite");
      if (store !== null) await done(store.add(kept));
    } catch {
      // Storage full or refused: this game isn't kept, and the tournament plays on.
    }
  }

  /** Every kept mini game of `game`, oldest first. */
  async all(game: GameId): Promise<KeptGame[]> {
    try {
      const store = await this.#store(game, "readonly");
      return store === null ? [] : ((await done(store.getAll())) as KeptGame[]);
    } catch {
      return [];
    }
  }

  /** How many mini games of each game are kept. */
  async counts(): Promise<{ [Game in GameId]: number }> {
    const count = async (game: GameId): Promise<number> => {
      try {
        const store = await this.#store(game, "readonly");
        return store === null ? 0 : await done(store.count());
      } catch {
        return 0;
      }
    };
    const [t42, tn51, moon] = await Promise.all(GAMES.map(count));
    return { t42: t42 ?? 0, tn51: tn51 ?? 0, moon: moon ?? 0 };
  }

  /** Forgets every kept mini game of `games` (Reset). */
  async clear(games: readonly GameId[]): Promise<void> {
    for (const game of games) {
      try {
        const store = await this.#store(game, "readwrite");
        if (store !== null) await done(store.clear());
      } catch {
        // As in keep.
      }
    }
  }
}
