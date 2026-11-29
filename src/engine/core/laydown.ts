// Lay-down: the bidder shows their hand and takes every remaining trick. It is allowed only when it is certain from
// what the bidder can see (their own hand and the tiles already played), whatever the hidden tiles are and however
// the others play, so offering it never leaks anyone's hand and a claim can't be wrong (RULES-T42.md 7.14).
//
// The bidder leads trumps from the top until nobody else can hold one, then the rest. Each holder must follow trump,
// so after as many trump leads as there are hidden trumps, none are left: those leads must each beat every hidden
// trump. After that a lead wins when no hidden tile of its suit outranks it.

import type { Tile } from "../tiles.ts";
import type { Contract } from "./contract.ts";
import { follows, isTrump, ledSuit, rankIn } from "./contract.ts";

function trumpRanks(tiles: readonly Tile[], c: Contract): number[] {
  return tiles
    .filter((t) => isTrump(t, c))
    .map((t) => rankIn(t, "trump", c))
    .sort((a, b) => b - a);
}

/** Whether the bidder's trumps draw every hidden trump, each lead winning its trick. */
function drawsTrumps(hand: readonly Tile[], hidden: readonly Tile[], c: Contract): boolean {
  const theirs = trumpRanks(hidden, c);
  const [theirBest] = theirs;
  if (theirBest === undefined) return true;
  const ours = trumpRanks(hand, c);
  const lastNeeded = ours[theirs.length - 1];
  return lastNeeded !== undefined && lastNeeded > theirBest;
}

function topOfItsSuit(t: Tile, hidden: readonly Tile[], c: Contract): boolean {
  const suit = ledSuit(t, c);
  const rank = rankIn(t, suit, c);
  return !hidden.some((h) => follows(h, suit, c) && rankIn(h, suit, c) > rank);
}

/** `hidden`: every tile not in the bidder's hand and not yet played. */
export function layDownIsCertain(hand: readonly Tile[], hidden: readonly Tile[], c: Contract): boolean {
  if (c.kind === "nello" || hand.length === 0) return false;
  if (!drawsTrumps(hand, hidden, c)) return false;
  return hand.filter((t) => !isTrump(t, c)).every((t) => topOfItsSuit(t, hidden, c));
}
