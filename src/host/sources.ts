// Where the room host gets time and randomness, where its bots think, and where it keeps its rooms. Rooms take these as
// interfaces, so tests drive them with a fake clock and fixed numbers; the real ones use the platform's timers and its
// crypto RNG (Node and browsers both have it). Bots think on another thread where the platform has one (R-043): the
// server's worker threads, the page's Web Worker; the inline thinker here is for tests and the fallback. The server
// keeps rooms on disk; single player keeps none.

import { chooseAction } from "../engine/ai/bot.ts";
import type { Why } from "../engine/ai/why.ts";
import { explained } from "../engine/ai/why.ts";
import type { Action, SeatView } from "../engine/games.ts";
import type { Seed } from "../engine/rng.ts";
import { JOIN_CODE_LENGTH, JOIN_CODE_LETTERS } from "../protocol/parse.ts";
import type { RoomRecord } from "./room-record.ts";

export type Cancel = () => void;

/** Where the host writes a line about something that went wrong. */
export type Log = (line: string) => void;

/**
 * Where rooms are kept between restarts. Both calls hand off and return; neither may call back into the room, and
 * neither may throw: a store that can't write logs it and tries again.
 */
export interface RoomStore {
  /** The room's latest record; called on every change, so a store should batch its writes. */
  save(record: RoomRecord): void;
  /** The room has closed. */
  remove(code: string): void;
}

export const noStore: RoomStore = {
  save() {},
  remove() {},
};

export interface Timers {
  /** Runs `run` after `ms` milliseconds unless the returned function is called first. */
  after(ms: number, run: () => void): Cancel;
  /** The time in milliseconds since 1970: a time saved with a room still means the same after a restart. */
  now(): number;
}

export interface Randomness {
  /** A deal's seed: 128 bits nobody can guess. */
  seed(): Seed;
  /** A seat token: 32 hex digits. */
  token(): string;
  /** A join code of JOIN_CODE_LENGTH letters from JOIN_CODE_LETTERS. */
  code(): string;
}

/** Where a bot works out its move (R-043). */
export interface Thinker {
  /**
   * Works out the move for the seat whose view this is and calls `done` with it (null: the bot found none), once, now
   * or later, and never after the returned function was called. The bot plays as `character` (R-098; The Professor,
   * the full bot, when none is given).
   */
  think(view: SeatView, done: (action: Action | null, why?: Why) => void, character?: string): Cancel;
}

/** Thinks on the caller's own thread, at once: for tests, and where no other thread can be had. */
export const inlineThinker: Thinker = {
  think(view, done, character) {
    const { result, why } = explained(() => chooseAction(view, character));
    done(result, why);
    return () => {};
  },
};

export const realTimers: Timers = {
  after(ms, run) {
    const id = setTimeout(run, ms);
    return () => clearTimeout(id);
  },
  now: () => Date.now(),
};

function randomBytes(n: number): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(n));
}

/** A uniformly random letter of JOIN_CODE_LETTERS: bytes past the last whole multiple are drawn again, not wrapped. */
function randomLetter(): string {
  const n = JOIN_CODE_LETTERS.length;
  const limit = 256 - (256 % n);
  for (;;) {
    const byte = randomBytes(1)[0] ?? limit;
    if (byte < limit) return JOIN_CODE_LETTERS.charAt(byte % n);
  }
}

export const cryptoRandomness: Randomness = {
  seed() {
    const [a = 0, b = 0, c = 0, d = 0] = crypto.getRandomValues(new Uint32Array(4));
    return [a, b, c, d];
  },
  token() {
    return Array.from(randomBytes(16), (byte) => byte.toString(16).padStart(2, "0")).join("");
  },
  code() {
    return Array.from({ length: JOIN_CODE_LENGTH }, randomLetter).join("");
  },
};
