// Keeps the single-player room in the browser's storage, in the server's save format, so a reloaded page (or a phone
// that dropped the app from memory) carries on the same game. A single player is in one room at a time, so one key
// holds it; a room that closes removes it only if it is still the one stored.

import type { RoomRecord } from "../../host/room-record.ts";
import type { SavedRoom } from "../../host/saved.ts";
import { fromSaved, toSaved } from "../../host/saved.ts";
import { replayDeals } from "../../host/match.ts";
import type { RoomStore } from "../../host/sources.ts";

/** The parts of the browser's localStorage this uses; its calls may throw (storage full, or turned off). */
export interface KeyValue {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** A kept value, or null when there is none or storage can't be read. */
export function readKey(storage: KeyValue, key: string): string | null {
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

/** Keeps a value; with storage full or off, the choice lasts as long as the page. */
export function writeKey(storage: KeyValue, key: string, value: string): void {
  try {
    storage.setItem(key, value);
  } catch {
    // Nothing to do: the page carries on with the value it holds.
  }
}

/**
 * The game log Game Settings exports (R-067): the stored room as JSON, with its game, rules, players' names and the
 * match (first seed and every move, which replay the whole game), stamped with the app's version. Seat tokens are
 * left out. Every finished round's deal too, plain to read, with the bots' reasons, to review the bots' play for
 * errors; never those of the round being played, where they would show the other hands (John). Null when nothing is stored, it doesn't load, or no
 * game has started.
 */
export function gameLog(stored: string | null, version: string): string | null {
  if (stored === null) return null;
  let loaded: RoomRecord | string;
  try {
    loaded = fromSaved(JSON.parse(stored));
  } catch {
    return null;
  }
  if (typeof loaded === "string" || loaded.match === null) return null;
  const { format, code, game, options, players, match } = toSaved(loaded);
  const names = players.map((player) => player?.name ?? null);
  const log = { app: "tx-dom", version, format, code, game, options, players: names, match };
  if (match === null) return JSON.stringify(log, null, 2);
  const between = loaded.match.game.phase === "handOver" || loaded.match.game.phase === "gameOver";
  return JSON.stringify({ ...log, ...finishedRounds(match, between, { game, options }) }, null, 2);
}

/**
 * The match as the log shows it, and the deals of its finished rounds. The bots' reasons and the deals tell of the
 * hands: those of a round being played are kept out until it ends (John, 2026-12-14: lock it until the round is over,
 * not the game). `between`: no round is being played.
 */
function finishedRounds(
  match: NonNullable<SavedRoom["match"]>,
  between: boolean,
  rules: { readonly game: SavedRoom["game"]; readonly options: SavedRoom["options"] },
): { readonly match: NonNullable<SavedRoom["match"]>; readonly deals?: readonly unknown[] } {
  const current = between ? match.moves.length : roundStart(match.moves);
  const shown = { ...match, moves: match.moves.map((move, i) => (i < current ? move : withoutReason(move))) };
  const deals = replayDeals({ ...rules, seed: match.seed, firstEvent: match.firstEvent }, match.moves);
  const done = typeof deals === "string" ? [] : between ? deals : deals.slice(0, -1);
  return done.length === 0 ? { match: shown } : { match: shown, deals: done };
}

/** Where the round being played starts in `moves`: just after the last deal, or at the start. */
function roundStart(moves: readonly object[]): number {
  for (let i = moves.length - 1; i >= 0; i--) if ("deal" in (moves[i] ?? {})) return i + 1;
  return 0;
}

/** A saved move with the bot's reasons taken out. */
function withoutReason<M extends object>(move: M): M {
  return "why" in move ? { ...move, why: undefined } : move;
}

export class LocalStore implements RoomStore {
  readonly #storage: KeyValue;
  readonly #key: string;

  constructor(storage: KeyValue, key: string) {
    this.#storage = storage;
    this.#key = key;
  }

  save(record: RoomRecord): void {
    try {
      this.#storage.setItem(this.#key, JSON.stringify(toSaved(record)));
    } catch {
      // Storage is full or turned off: the game plays on and isn't kept.
    }
  }

  remove(code: string): void {
    try {
      if (this.#storedCode() === code) this.#storage.removeItem(this.#key);
    } catch {
      // As in save.
    }
  }

  /** The stored room, if there is one and it loads; one that doesn't is removed. */
  load(): RoomRecord[] {
    try {
      const text = this.#storage.getItem(this.#key);
      if (text === null) return [];
      const loaded = fromSaved(JSON.parse(text));
      if (typeof loaded !== "string") return [loaded];
      this.#storage.removeItem(this.#key);
    } catch {
      // Unreadable: start without it.
    }
    return [];
  }

  #storedCode(): string | null {
    const text = this.#storage.getItem(this.#key);
    if (text === null) return null;
    const saved: unknown = JSON.parse(text);
    const code = typeof saved === "object" && saved !== null ? (saved as { code?: unknown }).code : undefined;
    return typeof code === "string" ? code : null;
  }
}
