// Which tile a Texas Moon bot gives up when it can't win the trick (John, 2026-12-14). A tile is worth what it can
// still catch, not how high it is: a tile that no one can lead into is dead, so it goes first. The 0-0 and, unless ones
// are trump, the 1-1 are dead from the start, as no one can lead a blank or a one to them; a 6-6 is dead once no six is
// left to be led. Against an open bid the tiles to catch are the bidder's; otherwise every other player's.
//
// A live tile is also kept safe: if a tile it can't beat may be led in its suit, the bot would have to follow with it,
// so another tile of that suit kept beside it protects it ("keep two of something"; a third of the suit can go). The
// bot gives up the tile whose loss leaves its hand catching the most; among those, the one it needs least. Against an
// open bid each of the bidder's tiles counts by its chance of being in the bidder's hand (bidder-read.ts), when known.

import type { Seat } from "../../seats.ts";
import { seatsOf } from "../../seats.ts";
import type { Tile } from "../../tiles.ts";
import type { Suit } from "../../core/contract.ts";
import { follows, isTrump, ledSuit, rankIn } from "../../core/contract.ts";
import { MOON_SEAT_RING } from "../../moon/state.ts";
import type { Knowledge } from "../knowledge.ts";
import { possibleTiles } from "../knowledge.ts";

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

/** Each rival tile's chance of being held: from the reading of the bidder's hand where there is one, else 1. */
export type Odds = ReadonlyMap<Tile, number> | null;

/** A tile held with less chance than this pulls nothing out of the hand. */
const PULL_MIN = 0.05;

const chance = (odds: Odds, u: Tile): number => odds?.get(u) ?? (odds === null ? 1 : 0);

/** How many of `theirs`, led, `t` would follow and beat, each counted by its chance of being held: what it can catch. */
export function catches(k: Knowledge, t: Tile, theirs: readonly Tile[], odds: Odds = null): number {
  let caught = 0;
  for (const u of theirs) {
    const suit = ledSuit(u, k.contract);
    if (follows(t, suit, k.contract) && rankIn(t, suit, k.contract) > rankIn(u, suit, k.contract))
      caught += chance(odds, u);
  }
  return caught;
}

/** Whether `t` is safe in `hand`: each suit of it in which a tile it can't beat may be led holds another of the hand. */
function isSafe(k: Knowledge, t: Tile, hand: readonly Tile[], theirs: readonly Tile[], odds: Odds): boolean {
  return suitsOf(t).every((suit) => {
    const pulled = theirs.some(
      (u) =>
        chance(odds, u) >= PULL_MIN &&
        ledSuit(u, k.contract) === suit &&
        rankIn(u, suit, k.contract) > rankIn(t, suit, k.contract),
    );
    return !pulled || hand.some((o) => o !== t && follows(o, suit, k.contract));
  });
}

/** Whether some tile the rivals may hold, led, would call for `t`: it could take that lead in place of another. */
function absorbs(k: Knowledge, t: Tile, theirs: readonly Tile[], odds: Odds): boolean {
  if (isTrump(t, k.contract)) return true;
  return theirs.some((u) => chance(odds, u) >= PULL_MIN && follows(t, ledSuit(u, k.contract), k.contract));
}

/** What `hand` can still catch: each live tile's catches, halved when it could be pulled out unprotected. */
export function handWorth(k: Knowledge, hand: readonly Tile[], theirs: readonly Tile[], odds: Odds = null): number {
  let worth = 0;
  for (const t of hand) {
    if (isTrump(t, k.contract)) {
      worth += TRUMP_WORTH;
      continue;
    }
    const caught = catches(k, t, theirs, odds);
    if (caught > 0) worth += caught * (isSafe(k, t, hand, theirs, odds) ? 1 : UNSAFE_SHARE);
  }
  return worth;
}

/**
 * The tile to give up from `legal`: the one whose loss leaves the hand worth the most (`handWorth`), and of those one
 * that no lead can call for. A tie between tiles still equal is broken by `salt`, a number from the position, so the
 * bot doesn't always lean the same way (John, 2026-12-14: "it should randomly pick an option"); the same position always
 * gets the same pick, as the engine never uses Math.random.
 */
export function deadFirst(k: Knowledge, legal: readonly Tile[], open: boolean, odds: Odds = null, salt = 0): Tile {
  const theirs = rivalsTiles(k, open);
  // A tile no lead can call for can't even take a lead in place of a live one: it goes before one that can (John's
  // bug report: throw the 3-3 that no three can be led to, keep the 3-1 that takes the 1-1).
  const scored = legal.map((t) => ({
    t,
    left: handWorth(
      k,
      k.hand.filter((h) => h !== t),
      theirs,
      odds,
    ),
    idle: absorbs(k, t, theirs, odds) ? 1 : 0,
  }));
  const top = Math.max(...scored.map((x) => x.left));
  const best = scored.filter((x) => x.left >= top - 1e-9);
  const idlest = Math.min(...best.map((x) => x.idle));
  const tied = best.filter((x) => x.idle === idlest).map((x) => x.t);
  const pick = tied[Math.abs(salt) % tied.length];
  if (pick === undefined) throw new Error("deadFirst() needs at least one tile");
  return pick;
}
