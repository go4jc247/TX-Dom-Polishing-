// Trying a trump (R-106): from the deal until trump is named, a tap on one of your tiles sorts your hand as if a trump
// were named, to practise seeing what the hand would look like. Each tile has its cycle of trumps to try: a non-double
// a-b (a above b) tries a, then b, then no trumps; a double a-a tries a, then doubles, then no trumps; then back to the
// start. A tap on a tile that is not a trump under the trump being tried starts its cycle afresh; a tap on one that is
// goes on to the next trump in its cycle. Under a tried trump the trumps lie first, the trump number on top, then your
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

/** The trump a tap on `tile` tries next, when `tried` is being tried now (null: none). */
export function nextTried(tile: Tile, tried: Tried | null): Tried {
  const cycle = trumpCycle(tile);
  if (tried === null || !isTrump(tile, tried)) return cycle[0] ?? NO_TRUMP;
  const at = cycle.findIndex((c) => same(c, tried));
  return cycle[(at + 1) % cycle.length] ?? NO_TRUMP;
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
