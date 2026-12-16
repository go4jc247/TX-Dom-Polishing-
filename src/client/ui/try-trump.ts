// Trying a trump (R-106): from the deal until trump is named, a tap on one of your tiles sorts your hand as if a trump
// were named, to practise seeing what the hand would look like. Each tile has its cycle of trumps to try: a non-double
// a-b (a above b) tries a, then b, then no trumps; a double a-a tries a, then doubles, then no trumps; then back to the
// start. A tap on a tile that is not a trump under the trump being tried starts its cycle afresh. A tap on one that is
// shows whichever of its two trumps hasn't shown yet, and once both have, no trumps (John, 2026-12-16: the 6-6 tried
// for sixes, then doubles; a tap on the 4-4 then tries fours, not no trumps; another tap, no trumps). Under a tried trump the trumps lie first, the trump number on top, then your
// other doubles, then the rest; under no trumps the doubles lie first, then the rest, nothing marked.

import type { Contract } from "../../engine/core/contract.ts";
import { isTrump, rankIn } from "../../engine/core/contract.ts";
import type { Tile } from "../../engine/tiles.ts";
import { byHighFirst, high, isDouble, low } from "../../engine/tiles.ts";

/** A trump to try: a pip, doubles or no trumps (never Nello). */
export type Tried = Extract<Contract, { kind: "pip" | "doubles" | "noTrump" }>;

const NO_TRUMP: Tried = { kind: "noTrump" };

/** The trumps a tap on `tile` tries, in order. */
export function trumpCycle(tile: Tile): Tried[] {
  const second: Tried = isDouble(tile) ? { kind: "doubles", followMe: false } : { kind: "pip", pip: low(tile) };
  return [{ kind: "pip", pip: high(tile) }, second, NO_TRUMP];
}

function same(a: Tried, b: Tried): boolean {
  return a.kind === b.kind && (a.kind !== "pip" || (b.kind === "pip" && a.pip === b.pip));
}

/** A run of taps: the trump being tried, the tile tapped last (null: not known), which of its trumps have shown. */
export interface Trial {
  readonly tried: Tried;
  readonly tile: Tile | null;
  readonly seen: readonly Tried[];
}

/** The trial after a tap on `tile`, from `trial` (null: nothing tried yet). */
export function nextTrial(tile: Tile, trial: Trial | null): Trial {
  const [a = NO_TRUMP, b = NO_TRUMP] = trumpCycle(tile);
  if (trial === null || !isTrump(tile, trial.tried)) return { tried: a, tile, seen: [a] };
  const seen = trial.tile === tile ? trial.seen : [trial.tried];
  const next = [a, b].find((t) => !seen.some((s) => same(s, t)));
  return next === undefined ? { tried: NO_TRUMP, tile, seen: [] } : { tried: next, tile, seen: [...seen, next] };
}

/** Your tiles in order under a tried trump: trumps, highest first, then the other doubles, then the rest. */
export function triedOrder(tiles: readonly Tile[], tried: Tried): Tile[] {
  const group = (t: Tile): number => {
    if (isTrump(t, tried)) return 0;
    return isDouble(t) ? 1 : 2;
  };
  const rank = (t: Tile): number => (isTrump(t, tried) ? rankIn(t, "trump", tried) : 0);
  return [...tiles].sort((a, b) => group(a) - group(b) || rank(b) - rank(a) || byHighFirst(a, b));
}
