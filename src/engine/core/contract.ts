// What the bid winner chose to play, and the rules that follow from it: which tiles are trump, what suit a lead
// calls for, what a player may follow with, and who wins a trick (docs/RULES-T42.md sections 3 and 4).
//
// A contract is a plain tagged union, not a class per kind, on purpose: it lives inside the game state, which is
// saved as JSON, sent to clients and replayed, so it must stay plain data. The functions here switch on `kind`, and
// the compiler checks each switch covers every kind.

import type { Pip, Tile } from "../tiles.ts";
import { hasPip, high, isDouble, otherEnd } from "../tiles.ts";
import type { Seat } from "../seats.ts";

export type Contract =
  | { readonly kind: "pip"; readonly pip: Pip }
  /** Doubles are trump. `followMe`: a follower with no double must play a tile with the led double's pip. */
  | { readonly kind: "doubles"; readonly followMe: boolean }
  /** Nothing is trump; doubles are the high tile of their suit. */
  | { readonly kind: "noTrump" }
  /** The bidder must lose every trick; the partner sits out. `doublesOwnSuit`: doubles form a seventh suit. */
  | { readonly kind: "nello"; readonly doublesOwnSuit: boolean };

/** A suit a lead can call for: a pip, trump, or (Nello with doubles as their own suit) the doubles. */
export type Suit = Pip | "trump" | "doubles";

export interface Play {
  readonly seat: Seat;
  readonly tile: Tile;
}

/** The contracts that name a trump (or none): each pip, doubles with each Doubles Follow Me choice, and no trump. */
export function trumpContracts(pips: readonly Pip[], followMe: readonly boolean[]): Contract[] {
  const byPip: Contract[] = pips.map((pip) => ({ kind: "pip", pip }));
  const doubles: Contract[] = followMe.map((follow) => ({ kind: "doubles", followMe: follow }));
  return [...byPip, ...doubles, { kind: "noTrump" }];
}

export function isTrump(t: Tile, c: Contract): boolean {
  if (c.kind === "pip") return hasPip(t, c.pip);
  if (c.kind === "doubles") return isDouble(t);
  return false;
}

function doublesAreASuit(c: Contract): boolean {
  return c.kind === "nello" && c.doublesOwnSuit;
}

/** The suit a led tile calls for. A non-trump lead calls for its high end: leading the 5-2 leads fives. */
export function ledSuit(t: Tile, c: Contract): Suit {
  if (doublesAreASuit(c) && isDouble(t)) return "doubles";
  if (isTrump(t, c)) return "trump";
  return high(t);
}

/** Whether `t` follows `suit`. A trump tile belongs only to trump, never to the suits of its pips. */
export function follows(t: Tile, suit: Suit, c: Contract): boolean {
  if (suit === "trump") return isTrump(t, c);
  if (suit === "doubles") return isDouble(t);
  if (isTrump(t, c) || (doublesAreASuit(c) && isDouble(t))) return false;
  return hasPip(t, suit);
}

/**
 * A suit's double outranks every other end, which runs up to 7 in the double-seven set: ranking it 7 would tie the
 * double with the 7 of its suit.
 */
const DOUBLE_RANK = 8;

/** A tile's rank within a suit it follows; higher wins. A suit's double is its top tile. */
export function rankIn(t: Tile, suit: Suit, c: Contract): number {
  if (suit === "doubles") return high(t);
  if (suit === "trump") {
    if (c.kind === "doubles") return high(t);
    if (c.kind === "pip") return isDouble(t) ? DOUBLE_RANK : otherEnd(t, c.pip);
    return 0;
  }
  return isDouble(t) ? DOUBLE_RANK : otherEnd(t, suit);
}

export interface FollowRules {
  /** Call for the Double is in force this trick: whoever holds the trump double must play it. */
  readonly forceTrumpDouble: boolean;
}

/** The tiles in `hand` a player may play onto a trick that `lead` opened (any tile when leading). */
export function legalPlays(hand: readonly Tile[], lead: Tile | null, c: Contract, rules: FollowRules): Tile[] {
  if (lead === null) return [...hand];
  const suit = ledSuit(lead, c);
  const called = calledDouble(hand, suit, c, rules);
  if (called.length > 0) return called;
  const following = hand.filter((t) => follows(t, suit, c));
  if (following.length > 0) return following;
  const followMe = followingTheDouble(hand, lead, suit, c);
  return followMe.length > 0 ? followMe : [...hand];
}

/** Call for the Double: the trump double, if this hand holds it and the call is in force. */
function calledDouble(hand: readonly Tile[], suit: Suit, c: Contract, rules: FollowRules): Tile[] {
  if (suit !== "trump" || c.kind !== "pip" || !rules.forceTrumpDouble) return [];
  return hand.filter((t) => isDouble(t) && hasPip(t, c.pip));
}

/** Doubles Follow Me, for a player with no double: the tiles with the led double's pip. */
function followingTheDouble(hand: readonly Tile[], lead: Tile, suit: Suit, c: Contract): Tile[] {
  if (suit !== "trump" || c.kind !== "doubles" || !c.followMe) return [];
  return hand.filter((t) => hasPip(t, high(lead)));
}

/** The play that wins a complete trick: the highest trump if any was played, else the highest of the led suit. */
export function trickWinner(plays: readonly Play[], c: Contract): Play {
  const [first] = plays;
  if (first === undefined) throw new Error("trickWinner needs at least one play");
  const trumped = plays.some((p) => isTrump(p.tile, c));
  const suit = trumped ? "trump" : ledSuit(first.tile, c);
  let best = first;
  for (const p of plays) {
    if (
      follows(p.tile, suit, c) &&
      (!follows(best.tile, suit, c) || rankIn(p.tile, suit, c) > rankIn(best.tile, suit, c))
    ) {
      best = p;
    }
  }
  return best;
}
