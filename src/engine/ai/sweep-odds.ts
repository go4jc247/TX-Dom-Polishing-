// A Texas 42 hand's chance of taking every trick when it has one off (John's 84 bidding, 2026-12-05). The curves in
// chances.ts were fitted to ordinary hands and read one-off hands poorly, so for a hand whose tiles outside trump can
// lose in exactly one suit, this plays the bidder's line out against many deals of the tiles it can't see: trumps
// from the top, then every other suit high to low, the off's suit last (its double just before the off). The
// opponents defend as if they could see every hand: an opponent beats a lead whenever he can, and keeps a tile that
// beats the off when he can. A trump loss is real; an off loss is scaled by how easily real opponents spot the off's
// suit: a suit with many tiles that could be an off (sixes) is guarded more often than one with few (twos), found by
// playing hands against the bots (DETECTED). Two suits that can lose, even each under its double, is no 84 (John).
// The same deals judge a bid of 30: it fails when the bidder loses a trick worth more than 12 points (the off's count
// and the count the opponents put on it), or a trump trick, which costs the lead as well (TRUMP_LOSS_AT_30, fitted to
// the same six hands' results at 30).

import type { Contract, Suit } from "../core/contract.ts";
import { follows, isTrump, ledSuit, rankIn } from "../core/contract.ts";
import type { RngState } from "../rng.ts";
import { seedRng, shuffle } from "../rng.ts";
import type { Pip, Tile } from "../tiles.ts";
import { DOUBLE_SIX, isDouble, tile } from "../tiles.ts";
import { COVERED_OFF, MEASURED_SWEEP, TRUMP_CONTROL } from "./sweep-tables.ts";

/** How often a small lost trump trick still sets a 30: the opponents take the lead and can cash more. */
export const TRUMP_LOSS_AT_30 = 0.5;

/** Deals of the unseen tiles each estimate plays out. */
export const SWEEP_DEALS = 200;

/**
 * How often real opponents set an off that perfect ones would, by how many tiles of its suit could be an off (index 1
 * = one, as the 2-1 with blanks trump; 4 = four, as a six). From John's hand with each off, 1,000 deals each against
 * the bots (version 15.25), against opponents who keep their high trumps (2026-12-05).
 */
export const DETECTED: readonly number[] = [0, 0.51, 0.57, 0.89, 0.93];

/** Whether `t` can lose a trick once trumps are drawn: a tile outside `hand` follows its suit and outranks it. */
function canLose(t: Tile, hand: readonly Tile[], c: Contract): boolean {
  const suit = ledSuit(t, c);
  const rank = rankIn(t, suit, c);
  return DOUBLE_SIX.some((h) => !hand.includes(h) && follows(h, suit, c) && rankIn(h, suit, c) > rank);
}

/** The suits in which the hand's tiles outside trump can lose a trick. */
export function exposedSuits(hand: readonly Tile[], c: Contract): Suit[] {
  const suits = new Set<Suit>();
  for (const t of hand) if (!isTrump(t, c) && canLose(t, hand, c)) suits.add(ledSuit(t, c));
  return [...suits];
}

/** How many tiles led as `suit` could be a bidder's off: not its double, and with a tile above them besides it. */
export function possibleOffs(suit: Suit, c: Contract): number {
  if (typeof suit !== "number") return 0;
  const double: Tile = `${suit}${suit}`;
  const inSuit = DOUBLE_SIX.filter((t) => follows(t, suit, c));
  return inSuit.filter(
    (t) =>
      ledSuit(t, c) === suit &&
      !isDouble(t) &&
      inSuit.some((u) => u !== double && rankIn(u, suit, c) > rankIn(t, suit, c)),
  ).length;
}

function seedFor(hand: readonly Tile[], c: Contract): RngState {
  const text = JSON.stringify([[...hand].sort(), c]);
  let a = 0x811c9dc5;
  let b = 0x9e3779b9;
  for (let i = 0; i < text.length; i++) {
    a = Math.imul(a ^ text.charCodeAt(i), 0x01000193) >>> 0;
    b = Math.imul(b ^ text.charCodeAt(i), 0x85ebca6b) >>> 0;
  }
  return seedRng([a, b, a ^ b, 0x243f6a88]);
}

/** A tile's count: 10 for the 5-5 and 6-4, 5 for the 5-0, 4-1 and 3-2. */
function countOf(t: Tile): number {
  const pips = Number(t[0]) + Number(t[1]);
  return pips === 10 ? 10 : pips === 5 ? 5 : 0;
}

/** The tiles `hand` may play to a lead in `suit`: its tiles of the suit, or any tile when it has none. */
function legalTo(hand: readonly Tile[], suit: Suit, c: Contract): readonly Tile[] {
  const following = hand.filter((t) => follows(t, suit, c));
  return following.length > 0 ? following : hand;
}

/**
 * The tile an opponent plays to `lead` in `suit`: one that beats it if he can, else the one he needs least: never a
 * trump he can keep, nor a guard of the off's suit, nor count.
 */
function answer(hand: Tile[], lead: Tile, suit: Suit, offSuit: Suit, c: Contract): { tile: Tile; beats: boolean } {
  const top = rankIn(lead, suit, c);
  const following = hand.filter((t) => follows(t, suit, c));
  const beating = following.filter((t) => rankIn(t, suit, c) > top);
  const first = beating[0];
  if (first !== undefined) return { tile: first, beats: true };
  // void in the suit led with a trump left: he trumps it
  const ruff = following.length === 0 && suit !== "trump" ? hand.find((t) => isTrump(t, c)) : undefined;
  if (ruff !== undefined) return { tile: ruff, beats: true };
  const needed = (t: Tile): number => {
    if (isTrump(t, c)) return 300 + rankIn(t, "trump", c);
    if (follows(t, offSuit, c)) return 100 + rankIn(t, offSuit, c);
    return countOf(t);
  };
  const [least] = [...legalTo(hand, suit, c)].sort((x, y) => needed(x) - needed(y));
  return { tile: least ?? lead, beats: false };
}

interface Outcome {
  /** The trick the bidder loses first, if any: a trump trick, or one in the off's suit. */
  readonly lost: "trump" | "off" | null;
  /** The points in that trick: 1, and the count of the bidder's lead and the opponents' tiles. */
  readonly points: number;
}

/** One deal: the bidder leads trumps from the top, then each other suit high to low, the off's suit last. */
function playOut(mine: readonly Tile[], theirs: Tile[][], offSuit: Suit, c: Contract): Outcome {
  const order = (t: Tile): number => {
    const suit = ledSuit(t, c);
    const group = suit === "trump" ? 0 : suit === offSuit ? 2 : 1;
    return group * 100 - rankIn(t, suit, c);
  };
  for (const lead of [...mine].sort((x, y) => order(x) - order(y))) {
    const suit = ledSuit(lead, c);
    let points = 1 + countOf(lead);
    let lost = false;
    for (const hand of theirs) {
      // once the trick is theirs, the other opponent puts his best count on it
      let tile: Tile;
      if (lost) {
        tile = [...legalTo(hand, suit, c)].sort((x, y) => countOf(y) - countOf(x))[0] ?? lead;
      } else {
        const played = answer(hand, lead, suit, offSuit, c);
        tile = played.tile;
        lost = played.beats;
      }
      points += countOf(tile);
      hand.splice(hand.indexOf(tile), 1);
    }
    if (lost) return { lost: suit === offSuit ? "off" : "trump", points };
  }
  return { lost: null, points: 0 };
}

/** How the deals of the unseen tiles go for `hand`: losses by kind, and off losses worth more than a 30 can spare. */
interface Tally {
  readonly deals: number;
  readonly trumpLost: number;
  readonly offLost: number;
  readonly trumpLostBig: number;
  readonly offLostBig: number;
}

function tally(hand: readonly Tile[], c: Contract, offSuit: Suit, deals: number): Tally {
  const unseen = DOUBLE_SIX.filter((t) => !hand.includes(t));
  let rng = seedFor(hand, c);
  let trumpLost = 0;
  let offLost = 0;
  let trumpLostBig = 0;
  let offLostBig = 0;
  for (let d = 0; d < deals; d++) {
    let dealt: Tile[];
    [dealt, rng] = shuffle(unseen, rng);
    // the opponents sit either side; the partner's 7 tiles (the middle) can't beat the bidder
    const out = playOut(hand, [dealt.slice(0, 7), dealt.slice(14, 21)], offSuit, c);
    const big = out.points > SPARE_AT_30;
    if (out.lost === "trump") {
      trumpLost++;
      if (big) trumpLostBig++;
    } else if (out.lost === "off") {
      offLost++;
      if (big) offLostBig++;
    }
  }
  return { deals, trumpLost, offLost, trumpLostBig, offLostBig };
}

/** The points a bid of 30 can lose and still make (42 in all). */
const SPARE_AT_30 = 12;

/** How the hand's one exposed suit goes, or null when the estimate doesn't apply: see `sweepChance`. */
function judged(hand: readonly Tile[], c: Contract, deals: number): { tally: Tally; spotted: number } | "two" | null {
  if (c.kind !== "pip" || hand.length !== 7) return null;
  // without the trump double, trump control is a third at best (John's floor is the top two): no 84, and the curves
  // judge its lower bids
  if (!hand.includes(`${c.pip}${c.pip}`)) return null;
  const exposed = exposedSuits(hand, c);
  const [offSuit] = exposed;
  if (offSuit === undefined) return null;
  if (exposed.length > 1) return "two";
  const spotted = DETECTED[Math.min(possibleOffs(offSuit, c), DETECTED.length - 1)] ?? 1;
  return { tally: tally(hand, c, offSuit, deals), spotted };
}

/**
 * The chance `hand` takes every trick naming `c`, or null when this estimate doesn't apply (no tile outside trump can
 * lose, not a points-trump contract, or no trump double): 0 with tiles that can lose in two suits or more.
 */
export function sweepChance(hand: readonly Tile[], c: Contract, deals = SWEEP_DEALS): number | null {
  const j = judged(hand, c, deals);
  if (j === null) return null;
  if (j === "two") return 0;
  const { tally: t, spotted } = j;
  return chartSweep(hand, c) ?? Math.max(0, 1 - (t.trumpLost + t.offLost * spotted) / t.deals);
}

/**
 * The chance the same hand makes 30: it fails when it loses a trick worth more than 30 can spare, and a lost trump
 * trick costs the lead too, so it counts at TRUMP_LOSS_AT_30. Null when `sweepChance` is null, or with two offs.
 */
export function thirtyChance(hand: readonly Tile[], c: Contract, deals = SWEEP_DEALS): number | null {
  const j = judged(hand, c, deals);
  if (j === null || j === "two") return null;
  const { tally: t, spotted } = j;
  const trumpSets = t.trumpLostBig + (t.trumpLost - t.trumpLostBig) * TRUMP_LOSS_AT_30;
  return Math.max(0, 1 - (trumpSets + t.offLostBig * spotted) / t.deals);
}

/**
 * The measured chance of every trick (sweep-tables.ts) for a hand whose one off is covered by its double, with nothing
 * else of the off's suit in hand: John's own measured rate for that trump holding and off where his study played it
 * (MEASURED_SWEEP), else trump control times the off's rate. Null for any other hand.
 */
export function chartSweep(hand: readonly Tile[], c: Contract): number | null {
  if (c.kind !== "pip") return null;
  const exposed = exposedSuits(hand, c);
  const [suit] = exposed;
  if (suit === undefined || exposed.length > 1 || typeof suit !== "number") return null;
  const double: Tile = `${suit}${suit}`;
  const ofSuit = hand.filter((t) => !isTrump(t, c) && follows(t, suit, c) && ledSuit(t, c) === suit);
  const [off] = ofSuit.filter((t) => t !== double);
  if (!hand.includes(double) || ofSuit.length !== 2 || off === undefined) return null;
  return chartFor(trumpsHeld(hand, c.pip), c.pip, off);
}

/** John's measured rate for these trumps and this off, else trump control times the off's rate; null if neither. */
function chartFor(held: number, pip: Pip, off: Tile): number | null {
  const measured = MEASURED_SWEEP[`${held}:${pip}:${off}`];
  if (measured !== undefined) return measured / 100;
  const rate = COVERED_OFF[pip]?.[off];
  return rate === undefined ? null : (TRUMP_CONTROL[held] ?? 0) * (rate / 100);
}

/** Which of the seven trumps of `pip` `hand` holds, as TRUMP_CONTROL's bits (bit 0 the double, then high to low). */
function trumpsHeld(hand: readonly Tile[], pip: Pip): number {
  const pips: readonly Pip[] = [6, 5, 4, 3, 2, 1, 0];
  const order = [tile(pip, pip), ...pips.filter((x) => x !== pip).map((x) => tile(x, pip))];
  return order.reduce((bits, t, i) => (hand.includes(t) ? bits | (1 << i) : bits), 0);
}

/** Both chances from one play-out (the bidding asks for both): `sweepChance` and `thirtyChance`. */
export function playedOut(
  hand: readonly Tile[],
  c: Contract,
  deals = SWEEP_DEALS,
): { readonly sweep: number; readonly thirty: number | null } | null {
  const j = judged(hand, c, deals);
  if (j === null) return null;
  if (j === "two") return { sweep: 0, thirty: null };
  const { tally: t, spotted } = j;
  const trumpSets = t.trumpLostBig + (t.trumpLost - t.trumpLostBig) * TRUMP_LOSS_AT_30;
  return {
    sweep: chartSweep(hand, c) ?? Math.max(0, 1 - (t.trumpLost + t.offLost * spotted) / t.deals),
    thirty: Math.max(0, 1 - (trumpSets + t.offLostBig * spotted) / t.deals),
  };
}

/** The perfect-defence tally behind both chances, for calibrating DETECTED and TRUMP_LOSS_AT_30. */
export function perfectTally(hand: readonly Tile[], c: Contract, deals = SWEEP_DEALS): Tally | null {
  const j = judged(hand, c, deals);
  return j === null || j === "two" ? null : j.tally;
}
