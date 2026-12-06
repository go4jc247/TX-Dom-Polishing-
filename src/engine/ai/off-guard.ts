// Defending a bid of every trick (84 and up), John's way (2026-12-05). One trick sets it, so count plays no part. The
// bidder hasn't laid down, so he has an off: a tile that can lose. Defenders look for it and keep two of its suit.
//
// Which bidder hands are likely: none that would lay down (he would have); an off usually lies under the bidder's own
// double of its suit, its high end (a straight off, with no double, is a risky bid and less likely); and a double he
// led early is seldom his off's suit, since he saves that double for just before the off. search-play.ts weighs each
// sampled deal by this, and asks guardChoice to break ties between tiles that set the bid equally often.
//
// The bidder's partner plays a decoy (John, 2026-12-05): a low off under a double he holds himself, kept with that
// double so the pair looks like the bidder's covered off, and let go on the second-to-last trick. decoyChoice breaks
// his ties between tiles that make the bid equally often. Count plays no part there (John, 2026-12-05): the rest of
// his ties go to unblockChoice: low tiles, keeping his high trumps.
//
// The bidder of every trick leads John's way (2026-12-05): trumps from the top while an opponent may hold one, then
// every suit that can't lose, the suit that can (the off's) last, each high to low, so the off's double goes just
// before the off. Played out against the bots this swept 2 to 9 points more often than the search's own leads.

import type { Contract, Play } from "../core/contract.ts";
import { follows, isTrump, ledSuit, rankIn } from "../core/contract.ts";
import { layDownIsCertain } from "../core/laydown.ts";
import type { Pip, Tile } from "../tiles.ts";
import { isDouble } from "../tiles.ts";

/** How likely a hand with a straight off is, against one whose off lies under its double. */
export const STRAIGHT_OFF = 0.35;
/** How likely an off is in a suit whose double the bidder has already led. */
export const EARLY_DOUBLE = 0.5;

/** The bidder's offs: his tiles that are neither trumps nor doubles. */
export function offsOf(hand: readonly Tile[], c: Contract): Tile[] {
  return hand.filter((t) => !isTrump(t, c) && !isDouble(t));
}

/** The suit an off is led as (its high end in a trump hand), or null for a trump. */
export function offSuit(off: Tile, c: Contract): Pip | null {
  const suit = ledSuit(off, c);
  return typeof suit === "number" ? suit : null;
}

const doubleOf = (suit: Pip): Tile => `${suit}${suit}`;

/**
 * How likely the bidder is to hold `hand` (his tiles left), given that he bid every trick and hasn't laid down:
 * 0 if he could lay it down against `hidden` (every tile he can't see), else lower for each straight off and each off
 * in a suit whose double is among the tiles he `led`.
 */
export function bidderHandWeight(
  hand: readonly Tile[],
  hidden: readonly Tile[],
  c: Contract,
  led: readonly Tile[],
): number {
  if (layDownIsCertain(hand, hidden, c)) return 0;
  let weight = 1;
  for (const off of offsOf(hand, c)) {
    const suit = offSuit(off, c);
    if (suit === null) continue;
    const double = doubleOf(suit);
    if (led.includes(double)) weight *= EARLY_DOUBLE;
    else if (!hand.includes(double)) weight *= STRAIGHT_OFF;
  }
  return weight;
}

/** How likely each suit is to hold the bidder's off: each sampled hand's offs, by the hand's weight. */
export function suspectSuits(
  hands: readonly { hand: readonly Tile[]; weight: number }[],
  c: Contract,
): Map<Pip, number> {
  const suspect = new Map<Pip, number>();
  for (const { hand, weight } of hands) {
    for (const off of offsOf(hand, c)) {
      const suit = offSuit(off, c);
      if (suit !== null) suspect.set(suit, (suspect.get(suit) ?? 0) + weight);
    }
  }
  return suspect;
}

const pipsOf = (t: Tile): number[] => [Number(t[0]), Number(t[1])];
const pipSum = (t: Tile): number => Number(t[0]) + Number(t[1]);

/**
 * Of `options` (tiles that set the bid equally often), the one to play: in the suit most likely to hold the off,
 * among those this hand can follow, it keeps its two best tiles, and the tiles that share a number with them (so a
 * double led in another suit can be followed without giving up a guard); trumps it keeps too. Then the lowest.
 */
export function guardChoice(
  hand: readonly Tile[],
  options: readonly Tile[],
  suspect: ReadonlyMap<Pip, number>,
  c: Contract,
): Tile {
  const canGuard = [...suspect].filter(([suit]) => hand.some((t) => follows(t, suit, c))).sort((a, b) => b[1] - a[1]);
  const suit = canGuard[0]?.[0];
  const guards =
    suit === undefined
      ? []
      : hand
          .filter((t) => follows(t, suit, c))
          .sort((a, b) => rankIn(b, suit, c) - rankIn(a, suit, c))
          .slice(0, 2);
  const ends = new Set(guards.flatMap(pipsOf));
  const keep = (t: Tile): number => {
    if (isTrump(t, c)) return 20;
    if (guards.includes(t)) return 10;
    return pipsOf(t).some((p) => ends.has(p)) ? 3 : 0;
  };
  const sorted = [...options].sort((a, b) => keep(a) - keep(b) || pipSum(a) - pipSum(b));
  return sorted[0] ?? options[0] ?? "00";
}

/** The partner's decoy: his lowest off whose suit's double he holds too, or null if he has none. */
export function decoyOf(hand: readonly Tile[], c: Contract): Tile | null {
  const covered = offsOf(hand, c)
    .filter((t) => {
      const suit = offSuit(t, c);
      return suit !== null && hand.includes(doubleOf(suit));
    })
    .sort((a, b) => pipSum(a) - pipSum(b));
  return covered[0] ?? null;
}

/**
 * Of `options` (tiles that make the bid equally often), the tiles the bidder's partner may play: the decoy on the
 * second-to-last trick (two tiles left), else anything but the decoy and its double while he has something else.
 */
export function decoyChoice(hand: readonly Tile[], options: readonly Tile[], c: Contract): readonly Tile[] {
  const decoy = decoyOf(hand, c);
  if (decoy === null) return options;
  if (hand.length === 2 && options.includes(decoy)) return [decoy];
  const suit = offSuit(decoy, c);
  const rest = options.filter((t) => t !== decoy && (suit === null || t !== doubleOf(suit)));
  return rest.length > 0 ? rest : options;
}

/**
 * The bidder's lead when bidding every trick (`hand`: his tiles, all legal to lead): his best trump while an opponent
 * may still hold one, else his tiles in suits that can't lose before those in a suit that can, each high to low.
 * `unseen`: every tile he can't see.
 */
export function bidderLead(
  hand: readonly Tile[],
  unseen: readonly Tile[],
  opponentsMayTrump: boolean,
  c: Contract,
): Tile {
  const trumps = hand.filter((t) => isTrump(t, c)).sort((a, b) => rankIn(b, "trump", c) - rankIn(a, "trump", c));
  const [topTrump] = trumps;
  if (opponentsMayTrump && topTrump !== undefined) return topTrump;
  const losing = new Set(
    hand
      .filter((t) => !isTrump(t, c))
      .filter((t) => {
        const suit = ledSuit(t, c);
        return unseen.some((u) => follows(u, suit, c) && rankIn(u, suit, c) > rankIn(t, suit, c));
      })
      .map((t) => ledSuit(t, c)),
  );
  const order = (t: Tile): number => {
    const suit = ledSuit(t, c);
    return (losing.has(suit) ? 100 : 0) - rankIn(t, suit, c);
  };
  return [...hand].sort((a, b) => order(a) - order(b))[0] ?? hand[0] ?? "00";
}

/**
 * Of `options` (tiles that make the bid equally often), the one the bidder's partner plays when bidding every trick,
 * with no thought of count (John, 2026-12-06): following suit, his lowest tile, keeping his high trumps since he can't
 * know who holds the rest; out of the suit, his smallest tile that isn't a trump. Leading, all of them.
 */
export function unblockChoice(options: readonly Tile[], trick: readonly Play[], c: Contract): readonly Tile[] {
  const [first] = trick;
  if (first === undefined || options.length < 2) return options;
  const suit = ledSuit(first.tile, c);
  const following = options.filter((t) => follows(t, suit, c));
  if (following.length > 0) {
    const [lowest] = [...following].sort((a, b) => rankIn(a, suit, c) - rankIn(b, suit, c));
    return lowest === undefined ? options : [lowest];
  }
  const pips = (t: Tile): number => Number(t[0]) + Number(t[1]) + (isTrump(t, c) ? 100 : 0);
  const [smallest] = [...options].sort((a, b) => pips(a) - pips(b));
  return smallest === undefined ? options : [smallest];
}
