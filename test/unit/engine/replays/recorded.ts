// Recorded Texas 42 games: the seeds and moves of whole games, and a digest of the state, events and seat 0's view
// after every step. They were recorded before the engine was generalised for more games (docs/PLAN-TN51-MOON.md
// stage 1), so replaying them checks the engine still plays every game exactly as it did.

import { createHash } from "node:crypto";
import type { Seed } from "../../../../src/engine/rng.ts";
import type { Seat } from "../../../../src/engine/seats.ts";
import type { Options } from "../../../../src/engine/t42/options.ts";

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

/** JSON with every object's keys sorted, so the digest doesn't depend on the order fields were written in. */
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (typeof value !== "object" || value === null) return value;
  const entries = Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1));
  return Object.fromEntries(entries.map(([key, inner]) => [key, canonical(inner)]));
}

/**
 * A short digest of a step. The top-level `game` field of the state and the view is left out: it names the game and
 * came in with the games registry, after these games were recorded.
 */
export function stepDigest(state: object, events: readonly unknown[], view: object): string {
  const strip = (whole: object): unknown => Object.fromEntries(Object.entries(whole).filter(([key]) => key !== "game"));
  const text = JSON.stringify(canonical({ state: strip(state), events, view: strip(view) }));
  return createHash("sha256").update(text).digest("hex").slice(0, 16);
}
