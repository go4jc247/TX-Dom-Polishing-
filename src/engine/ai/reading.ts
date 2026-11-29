// Questions a bot asks about the current trick: would this tile take it, and could someone still to play take it
// back? Answers use only what the seat knows (see knowledge.ts). "Could" is cautious: a seat that hasn't shown it is
// out of the led suit might still be, so it might trump in.

import type { Seat } from "../seats.ts";
import type { Tile } from "../tiles.ts";
import { countPoints, isDouble } from "../tiles.ts";
import type { Play } from "../core/contract.ts";
import { follows, isTrump, ledSuit, rankIn, trickWinner } from "../core/contract.ts";
import type { Knowledge } from "./knowledge.ts";
import { onMyTeam, possibleTiles, seatsAfterMe } from "./knowledge.ts";

/** The current trick with this seat's `tile` added. */
export function withMine(k: Knowledge, tile: Tile): Play[] {
  return [...k.trick, { seat: k.me, tile }];
}

/** Whether `seat` playing `tile` would take the trick `plays` so far. */
function takes(plays: readonly Play[], seat: Seat, tile: Tile, k: Knowledge): boolean {
  return trickWinner([...plays, { seat, tile }], k.contract).seat === seat;
}

/** Whether this seat's `tile` would be winning the trick once played. */
export function wouldLead(k: Knowledge, tile: Tile): boolean {
  return k.trick.length === 0 || takes(k.trick, k.me, tile, k);
}

/** Whether `seat` might hold a tile that takes `plays` from whoever is winning it. */
function couldTake(k: Knowledge, plays: readonly Play[], seat: Seat): boolean {
  return possibleTiles(k, seat).some((t) => takes(plays, seat, t, k));
}

/** Whether a seat on the other team from the trick's current winner, still to play after this seat, could take it. */
export function couldBeTaken(k: Knowledge, plays: readonly Play[]): boolean {
  const winner = trickWinner(plays, k.contract).seat;
  const rivals = seatsAfterMe(k).filter((s) => onMyTeam(k, s) !== onMyTeam(k, winner));
  return rivals.some((s) => couldTake(k, plays, s));
}

/** Whether `tile` is the highest tile of its suit still in play, so only a trump (or nothing) can beat it. */
export function isBoss(k: Knowledge, tile: Tile): boolean {
  const suit = ledSuit(tile, k.contract);
  const rank = rankIn(tile, suit, k.contract);
  return !k.unseen.some((t) => follows(t, suit, k.contract) && rankIn(t, suit, k.contract) > rank);
}

/** Whether `seat` might still hold a trump. */
export function mightHoldTrump(k: Knowledge, seat: Seat): boolean {
  return possibleTiles(k, seat).some((t) => isTrump(t, k.contract));
}

export function countOn(plays: readonly Play[]): number {
  return plays.reduce((sum, p) => sum + countPoints(p.tile), 0);
}

/**
 * How much this seat would rather keep `tile` than throw it away: trumps most, then tiles that still win their suit,
 * doubles and high tiles. Count is left out; callers weigh it themselves, since throwing count is good when partner
 * wins the trick and bad when the other team does.
 */
export function keepValue(k: Knowledge, tile: Tile): number {
  const suit = ledSuit(tile, k.contract);
  const rank = rankIn(tile, suit, k.contract);
  if (isTrump(tile, k.contract)) return 30 + rank;
  const boss = isBoss(k, tile) ? 12 : 0;
  const double = isDouble(tile) ? 4 : 0;
  return boss + double + rank;
}

/** The tile with the lowest score (the first such in hand order on a tie). */
export function lowest(tiles: readonly Tile[], score: (t: Tile) => number): Tile {
  const [first, ...rest] = tiles;
  if (first === undefined) throw new Error("lowest() needs at least one tile");
  let best = first;
  let bestScore = score(first);
  for (const t of rest) {
    const s = score(t);
    if (s < bestScore) {
      best = t;
      bestScore = s;
    }
  }
  return best;
}
