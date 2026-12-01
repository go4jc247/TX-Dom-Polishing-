// Recorded Texas 42 games: the seeds and moves of whole games, and a digest of the state, events and every seat's view
// after every step. First recorded from the engine before it was generalised for more games (commit 708c149,
// docs/PLAN-TN51-MOON.md stage 1), and again for R-046's bidding, so replaying them checks the engine still plays every
// game exactly as it did.

import { createHash } from "node:crypto";
import type { Seed } from "../../../../src/engine/rng.ts";
import type { Seat } from "../../../../src/engine/seats.ts";
import type { Options } from "../../../../src/engine/t42/options.ts";
import { T42 } from "../../../../src/engine/t42/ruleset.ts";
import type { Action, BidEntry } from "../../../../src/engine/t42/state.ts";
import { movedBeforeR031 } from "../t42/fixtures.ts";

/** A player's move, or the host dealing the next hand. */
export type RecordedMove = { readonly seat: Seat; readonly action: unknown } | { readonly deal: Seed };

export interface RecordedGame {
  readonly options: Options;
  readonly seed: Seed;
  readonly moves: readonly RecordedMove[];
  /** One digest for the new game, then one after each move. */
  readonly digests: readonly string[];
}

export const RECORDED_FILE = new URL("t42-games.json", import.meta.url);

/** The seats of a Texas 42 table, whose views each step's digest covers. */
export const RECORDED_SEATS: readonly Seat[] = [0, 1, 2, 3];

/** JSON with every object's keys sorted, so the digest doesn't depend on the order fields were written in. */
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (typeof value !== "object" || value === null) return value;
  const entries = Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1));
  return Object.fromEntries(entries.map(([key, inner]) => [key, canonical(inner)]));
}

/**
 * The seats sitting out as they were written when these games were recorded: one seat (the Nello partner) or null.
 * They became a list for Tennessee 51; a list of more than one seat is left as it is, so it can't match a recording.
 */
function asRecorded(sittingOut: unknown): unknown {
  if (!Array.isArray(sittingOut) || sittingOut.length > 1) return sittingOut;
  return sittingOut[0] ?? null;
}

/**
 * A view's moves as recorded. Nello with a bid under 42, declared or named after it, came in with R-031, after these
 * games were recorded, so it is left out; every other move stays, in its order.
 */
function asRecordedMoves(legal: unknown, whole: object): unknown {
  if (!Array.isArray(legal)) return legal;
  const high = "high" in whole ? (whole.high as BidEntry | null)?.bid : undefined;
  return (legal as Action[]).filter((move) => movedBeforeR031(T42, high, move));
}

const AS_RECORDED: { readonly [key: string]: (value: unknown, whole: object) => unknown } = {
  sittingOut: asRecorded,
  legal: asRecordedMoves,
};

/**
 * A state or view as recorded. The top-level `game` field is left out: it names the game and came in with the games
 * registry, after these games were recorded.
 */
function recordedShape(whole: object): unknown {
  const kept = Object.entries(whole).filter(([key]) => key !== "game");
  return Object.fromEntries(
    kept.map(([key, value]) => {
      const shape = AS_RECORDED[key];
      return [key, shape === undefined ? value : shape(value, whole)];
    }),
  );
}

/**
 * An event as recorded: `contractSet` gained the seats sitting out with Tennessee 51 (the same list the state holds,
 * which the digest checks), so it is left out of the event.
 */
function recordedEvent(event: unknown): unknown {
  if (typeof event !== "object" || event === null || !("type" in event) || event.type !== "contractSet") return event;
  return Object.fromEntries(Object.entries(event).filter(([key]) => key !== "sittingOut"));
}

/** A short digest of a step, of the state, events and every seat's view, in the shape they were recorded in. */
export function stepDigest(state: object, events: readonly unknown[], views: readonly object[]): string {
  const step = { state: recordedShape(state), events: events.map(recordedEvent), views: views.map(recordedShape) };
  const text = JSON.stringify(canonical(step));
  return createHash("sha256").update(text).digest("hex").slice(0, 16);
}
