// Lay-down: a player shows their hand and takes every remaining trick for their team (RULES-T42.md 7.14). Any player
// may, at any point in the play, their turn or not (R-068). It is allowed only when it is certain from what that player
// can see (their own hand and the tiles already played), whatever the hidden tiles are and however the others play, so
// offering it never leaks anyone's hand and a claim can't be wrong.
//
// On lead, they lead trumps from the top until nobody else can hold one, then the rest. Each holder must follow trump,
// so after as many trump leads as there are hidden trumps, none are left: those leads must each beat every hidden
// trump. After that a lead wins when no hidden tile of its suit outranks it. Not on lead, they must first be sure to
// win the trick being played, whatever is led and played to it, with a tile that leaves a hand certain on lead.
//
// John (2026-12-07) adds a second claim to a points bid: a trump no hidden tile outranks wins whatever trick it is
// played to, so a player holding trumps like that has their tricks' points for sure, and when those points alone make
// the bid (the bidder's side) or set it (the other side), they may lay down too. Each claim names the tiles it rests
// on, so the table can show why.

import type { PerSeat, Seat } from "../seats.ts";
import { atSeat } from "../seats.ts";
import type { Tile } from "../tiles.ts";
import type { Contract, Play } from "./contract.ts";
import { follows, isTrump, ledSuit, legalPlays, rankIn, trickWinner } from "./contract.ts";
import type { Trick } from "./trick.ts";
import { playedTiles } from "./trick.ts";

function trumpRanks(tiles: readonly Tile[], c: Contract): number[] {
  return tiles
    .filter((t) => isTrump(t, c))
    .map((t) => rankIn(t, "trump", c))
    .sort((a, b) => b - a);
}

/**
 * Whether the bidder's trumps draw every hidden trump, each lead winning its trick. One seat might hold every hidden
 * trump, but never more tiles than the bidder has left (on lead, every seat holds as many), so the leads needed are
 * the hidden trumps or the bidder's tiles, whichever is fewer (R-068).
 */
function drawsTrumps(hand: readonly Tile[], hidden: readonly Tile[], c: Contract): boolean {
  const theirs = trumpRanks(hidden, c);
  const [theirBest] = theirs;
  if (theirBest === undefined) return true;
  const ours = trumpRanks(hand, c);
  const lastNeeded = ours[Math.min(theirs.length, hand.length) - 1];
  return lastNeeded !== undefined && lastNeeded > theirBest;
}

function topOfItsSuit(t: Tile, hidden: readonly Tile[], c: Contract): boolean {
  const suit = ledSuit(t, c);
  const rank = rankIn(t, suit, c);
  return !hidden.some((h) => follows(h, suit, c) && rankIn(h, suit, c) > rank);
}

/** Why a lay-down is certain: every trick left from `key` on, or sure tricks (`keys`) whose points decide the bid. */
export type LayDownClaim =
  | { readonly kind: "sweep"; readonly key: Tile }
  | {
      readonly kind: "sure";
      readonly keys: readonly Tile[];
      readonly points: number;
      readonly outcome: "made" | "set";
    };

/** The trumps in `tiles` that no hidden tile outranks, highest first: each wins whatever trick it is played to. */
export function bossTrumps(tiles: readonly Tile[], hidden: readonly Tile[], c: Contract): Tile[] {
  const [theirBest] = trumpRanks(hidden, c);
  return tiles
    .filter((t) => isTrump(t, c) && (theirBest === undefined || rankIn(t, "trump", c) > theirBest))
    .sort((a, b) => rankIn(b, "trump", c) - rankIn(a, "trump", c));
}

/** The tile a sweeping lay-down rests on, to show: the highest trump in `tiles`, else the highest tile of its suit. */
export function sweepKey(tiles: readonly Tile[], c: Contract): Tile {
  const order = (t: Tile): number => (isTrump(t, c) ? 100 : 0) + rankIn(t, ledSuit(t, c), c);
  return [...tiles].sort((a, b) => order(b) - order(a))[0] ?? "00";
}

/** `hidden`: every tile not in the bidder's hand and not yet played. */
export function layDownIsCertain(hand: readonly Tile[], hidden: readonly Tile[], c: Contract): boolean {
  if (c.kind === "nello" || hand.length === 0) return false;
  if (!drawsTrumps(hand, hidden, c)) return false;
  return hand.filter((t) => !isTrump(t, c)).every((t) => topOfItsSuit(t, hidden, c));
}

/** A hand being played, as much of any game's state as the lay-down rule reads. */
export interface HandInPlay {
  readonly phase: string;
  readonly turn: Seat;
  readonly hands: PerSeat<readonly Tile[]>;
  readonly contract: Contract | null;
  readonly trick: readonly Play[];
  readonly tricks: readonly Trick[];
  readonly callPending: boolean;
  /** Call for the Double is in force this trick (contract.ts FollowRules). */
  readonly doubleCalled: boolean;
}

/** Whether `seat` wins the trick `plays`, whatever hidden tile anyone still to play adds to it. */
function surelyWinning(plays: readonly Play[], seat: Seat, hidden: readonly Tile[], c: Contract): boolean {
  if (trickWinner(plays, c).seat !== seat) return false;
  const other: Seat = seat === 0 ? 1 : 0;
  return hidden.every((tile) => trickWinner([...plays, { seat: other, tile }], c).seat === seat);
}

/** A player thinking of laying down, and what they know: their tiles, the tiles hidden from them, the contract. */
interface Claimant {
  readonly seat: Seat;
  readonly tiles: readonly Tile[];
  readonly hidden: readonly Tile[];
  readonly contract: Contract;
}

/**
 * Whether the claimant has a tile to play to `trick` (led, not yet played to by them) that surely wins it and leaves
 * a hand certain on lead. `forces`: the Call for the Double rules to be sure under (both, for a lead not yet made).
 */
function answers(trick: readonly Play[], who: Claimant, forces: readonly boolean[]): boolean {
  const { seat, tiles, contract: c } = who;
  const lead = trick[0]?.tile ?? null;
  const unseen = who.hidden.filter((h) => !trick.some((p) => p.tile === h));
  return forces.every((forceTrumpDouble) =>
    legalPlays(tiles, lead, c, { forceTrumpDouble }).some(
      (t) =>
        surelyWinning([...trick, { seat, tile: t }], seat, unseen, c) &&
        layDownIsCertain(
          tiles.filter((x) => x !== t),
          unseen,
          c,
        ),
    ),
  );
}

/** Whether the claimant, not on lead, surely takes the trick being played (led or not) and every trick after it. */
function takesThisTrick(hand: HandInPlay, who: Claimant): boolean {
  const { seat, tiles, hidden, contract: c } = who;
  if (hand.trick.some((p) => p.seat === seat))
    return surelyWinning(hand.trick, seat, hidden, c) && layDownIsCertain(tiles, hidden, c);
  if (hand.trick.length > 0) return answers(hand.trick, who, [hand.doubleCalled]);
  return hidden.every((tile) => answers([{ seat: hand.turn, tile }], who, [false, true]));
}

/**
 * Whether `seat` may lay down now (R-068): any player, in the play, their turn or not, with two tricks or more left
 * and a claim that is certain whatever the hidden tiles are. Hidden is every tile of the game's `set` but their hand,
 * the tiles played and any tile `shown` face up out of play. Never in a Nello, where the bidder must lose every trick.
 */
export function mayLayDown(hand: HandInPlay, seat: Seat, set: readonly Tile[], shown: readonly Tile[] = []): boolean {
  const { contract } = hand;
  if (hand.phase !== "play" || hand.callPending || contract === null || contract.kind === "nello") return false;
  const tiles = atSeat(hand.hands, seat);
  const playedToThis = hand.trick.some((p) => p.seat === seat);
  if (tiles.length + (playedToThis ? 1 : 0) < 2) return false;
  const hidden = hiddenFrom(hand, seat, set, shown);
  if (hand.trick.length === 0 && seat === hand.turn) return layDownIsCertain(tiles, hidden, contract);
  return takesThisTrick(hand, { seat, tiles, hidden, contract });
}

/** Every tile of `set` hidden from `seat`: not in their hand, not played, not `shown` face up. */
export function hiddenFrom(hand: HandInPlay, seat: Seat, set: readonly Tile[], shown: readonly Tile[] = []): Tile[] {
  const seen = new Set([...atSeat(hand.hands, seat), ...playedTiles(hand.tricks, hand.trick), ...shown]);
  return set.filter((t) => !seen.has(t));
}
