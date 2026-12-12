// When a Texas Moon bot shoots the moon: John's rule (2026-12-12), which replaced the fitted formula's chance for the
// shoot. A hand is a shoot hand when, with a trump or with none, the bidder holds the top two trumps in play and at
// least three trumps, and every tile outside trump wins its suit when led: a double, a tile nothing left in play beats,
// or at most one off covered by its own double. Nothing else: never a straight off. The bot bids before it sees the
// widow, so it counts the tiles the widow could be (each it doesn't hold) that leave it, keeping the best seven of the
// eight, a shoot hand; it shoots when at least SHOOT_WIDOWS of them do.
//
// Measured (450 games each, all three bots alike): the formula shot in 69% of hands and made 46%, and 94% of games
// were won by a shoot; this rule shoots in 20% of hands and makes 76%, and 57% of games are won by a shoot.

import type { Pip, Tile } from "../../tiles.ts";
import { hasPip, high, isDouble, MOON_SET, otherEnd, tile } from "../../tiles.ts";
import type { Contract } from "../../core/contract.ts";

/** A bot shoots when at least this many of the widow's possible tiles (15 in all) leave it a shoot hand. */
export const SHOOT_WIDOWS = 10;
/** The trumps a shoot hand holds at least, the top two of them among them. */
const MIN_TRUMPS = 3;
/** The offs covered by their own double a shoot hand may hold. */
const MAX_COVERED = 1;

/** A tile's rank within `pip`'s suit: the double highest, then by the other end. */
function rank(t: Tile, pip: Pip): number {
  return isDouble(t) ? 7 : otherEnd(t, pip);
}

/** Whether the bidder holds the top two of `trump`'s tiles still in play, and at least three trumps. */
function controlsTrump(hand: readonly Tile[], shown: Tile, trump: Pip): boolean {
  const inPlay = MOON_SET.filter((t) => t !== shown && hasPip(t, trump));
  const top = [...inPlay].sort((a, b) => rank(b, trump) - rank(a, trump)).slice(0, 2);
  return hand.filter((t) => hasPip(t, trump)).length >= MIN_TRUMPS && top.every((t) => hand.includes(t));
}

/** The offs covered by their own double in `hand`, or null when one is a straight off (nothing over it held). */
function coveredOffs(hand: readonly Tile[], shown: Tile, trump: Pip | null): number | null {
  const isTrump = (t: Tile): boolean => trump !== null && hasPip(t, trump);
  const unseen = MOON_SET.filter((t) => t !== shown && !hand.includes(t) && !isTrump(t));
  let covered = 0;
  for (const t of hand) {
    if (isTrump(t) || isDouble(t)) continue;
    const suit = high(t);
    if (!unseen.some((u) => hasPip(u, suit) && rank(u, suit) > rank(t, suit))) continue;
    if (!hand.includes(tile(suit, suit))) return null;
    covered++;
  }
  return covered;
}

/** Whether `hand`, with `shown` face up out of play, is a shoot hand naming `contract`. Doubles trump never is. */
export function isShootHand(hand: readonly Tile[], shown: Tile, contract: Contract): boolean {
  if (contract.kind !== "pip" && contract.kind !== "noTrump") return false;
  const trump = contract.kind === "pip" ? contract.pip : null;
  if (trump !== null && !controlsTrump(hand, shown, trump)) return false;
  const covered = coveredOffs(hand, shown, trump);
  return covered !== null && covered <= MAX_COVERED;
}

/** How many of the tiles the widow could be leave `hand` a shoot hand, keeping the best seven of the eight. */
export function shootWidows(hand: readonly Tile[], contracts: readonly Contract[]): number {
  const widows = MOON_SET.filter((t) => !hand.includes(t));
  return widows.filter((widow) => {
    const eight = [...hand, widow];
    return eight.some((out) => {
      const kept = eight.filter((t) => t !== out);
      return contracts.some((c) => isShootHand(kept, out, c));
    });
  }).length;
}
