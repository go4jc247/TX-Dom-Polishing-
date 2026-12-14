// Which tile a Texas Moon bot gives up when it can't win the trick (John, 2026-12-14). A tile is worth what it can
// still catch, not how high it is: a tile that no one can lead into is dead, so it goes first. The 0-0 and, unless ones
// are trump, the 1-1 are dead from the start, as no one can lead a blank or a one to them; a 6-6 is dead once no six is
// left to be led. Against an open bid the tiles to catch are the bidder's; otherwise every other player's.
//
// A live tile is also kept safe: if a tile it can't beat may be led in its suit, the bot would have to follow with it,
// so another tile of that suit kept beside it protects it ("keep two of something"; a third of the suit can go). The
// bot gives up the tile whose loss leaves its hand catching the most; among those, the one it needs least.

import type { Seat } from "../../seats.ts";
import { seatsOf } from "../../seats.ts";
import type { Tile } from "../../tiles.ts";
import type { Suit } from "../../core/contract.ts";
import { follows, isTrump, ledSuit, rankIn } from "../../core/contract.ts";
import { MOON_SEAT_RING } from "../../moon/state.ts";
import type { Knowledge } from "../knowledge.ts";
import { possibleTiles } from "../knowledge.ts";
import { keepValue } from "../reading.ts";

/** A trump is kept over any plain tile while a plain tile can go. */
const TRUMP_WORTH = 1000;

/** A live tile that a led tile could pull out of the hand is worth this share of what it catches. */
const UNSAFE_SHARE = 0.5;

/** The tiles that `t`'s holder may yet have to answer: the bidder's while its bid is open, else everyone else's. */
export function rivalsTiles(k: Knowledge, open: boolean): Tile[] {
  const rivals: readonly Seat[] = open ? [k.bidder] : seatsOf(MOON_SEAT_RING).filter((s) => s !== k.me);
  return [...new Set(rivals.flatMap((s) => possibleTiles(k, s)))];
}

/** The suits a plain tile follows: its two ends, or one for a double. */
function suitsOf(t: Tile): Suit[] {
  return [...new Set([Number(t[0]), Number(t[1])])] as Suit[];
}

/** How many of `theirs`, led, `t` would follow and beat: what it can still catch. */
export function catches(k: Knowledge, t: Tile, theirs: readonly Tile[]): number {
  return theirs.filter((u) => {
    const suit = ledSuit(u, k.contract);
    return follows(t, suit, k.contract) && rankIn(t, suit, k.contract) > rankIn(u, suit, k.contract);
  }).length;
}

/** Whether `t` is safe in `hand`: each suit of it in which a tile it can't beat may be led holds another of the hand. */
function isSafe(k: Knowledge, t: Tile, hand: readonly Tile[], theirs: readonly Tile[]): boolean {
  return suitsOf(t).every((suit) => {
    const pulled = theirs.some(
      (u) => ledSuit(u, k.contract) === suit && rankIn(u, suit, k.contract) > rankIn(t, suit, k.contract),
    );
    return !pulled || hand.some((o) => o !== t && follows(o, suit, k.contract));
  });
}

/** What `hand` can still catch: each live tile's catches, halved when it could be pulled out unprotected. */
export function handWorth(k: Knowledge, hand: readonly Tile[], theirs: readonly Tile[]): number {
  let worth = 0;
  for (const t of hand) {
    if (isTrump(t, k.contract)) {
      worth += TRUMP_WORTH;
      continue;
    }
    const caught = catches(k, t, theirs);
    if (caught > 0) worth += caught * (isSafe(k, t, hand, theirs) ? 1 : UNSAFE_SHARE);
  }
  return worth;
}

/**
 * The tile to give up from `legal`: the one whose loss leaves the hand worth the most (`handWorth`); on a tie the one
 * needed least, then the first in hand order.
 */
export function deadFirst(k: Knowledge, legal: readonly Tile[], open: boolean): Tile {
  const theirs = rivalsTiles(k, open);
  const left = (t: Tile): number =>
    handWorth(
      k,
      k.hand.filter((h) => h !== t),
      theirs,
    );
  const [first, ...rest] = legal;
  if (first === undefined) throw new Error("deadFirst() needs at least one tile");
  let best = first;
  for (const t of rest) {
    const [a, b] = [left(t), left(best)];
    if (a > b || (a === b && keepValue(k, t) < keepValue(k, best))) best = t;
  }
  return best;
}
