// A Texas 42 hand's chance of taking every trick when it has one off (John's 84 bidding, 2026-12-05). The curves in
// chances.ts were fitted to ordinary hands and read one-off hands poorly, so for a hand whose tiles outside trump can
// lose in exactly one suit, this plays the bidder's line out against many deals of the tiles it can't see: trumps
// from the top, then every other suit high to low, the off's suit last (its double just before the off). The
// opponents defend as if they could see every hand: an opponent beats a lead whenever he can, and keeps a tile that
// beats the off when he can. A trump loss is real; an off loss is scaled by how easily real opponents spot the off's
// suit: a suit with many tiles that could be an off (sixes) is guarded more often than one with few (twos), found by
// playing hands against the bots (DETECTED). Two suits that can lose, even each under its double, is no 84 (John).

import type { Contract, Suit } from "../core/contract.ts";
import { follows, isTrump, ledSuit, rankIn } from "../core/contract.ts";
import type { RngState } from "../rng.ts";
import { seedRng, shuffle } from "../rng.ts";
import type { Tile } from "../tiles.ts";
import { DOUBLE_SIX, isDouble } from "../tiles.ts";

/** Deals of the unseen tiles each estimate plays out. */
export const SWEEP_DEALS = 400;

/**
 * How often real opponents set an off that perfect ones would, by how many tiles of its suit could be an off (index 1
 * = one, as the 2-1 with blanks trump; 4 = four, as a six). From John's hand with each off, 1,000 deals each against
 * the bots (version 15.25).
 */
export const DETECTED: readonly number[] = [0, 0.67, 0.77, 0.99, 1];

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

/** The tile an opponent plays to `lead` in `suit`: one that beats it if he can, else the one he needs least. */
function answer(hand: Tile[], lead: Tile, suit: Suit, offSuit: Suit, c: Contract): { tile: Tile; beats: boolean } {
  const top = rankIn(lead, suit, c);
  const following = hand.filter((t) => follows(t, suit, c));
  const beating = following.filter((t) => rankIn(t, suit, c) > top);
  const first = beating[0];
  if (first !== undefined) return { tile: first, beats: true };
  // void in the suit led with a trump left: he trumps it
  const ruff = following.length === 0 && suit !== "trump" ? hand.find((t) => isTrump(t, c)) : undefined;
  if (ruff !== undefined) return { tile: ruff, beats: true };
  // void in a trump lead's suit, or following low: keep the off's suit, highest last
  const pool = following.length > 0 ? following : hand;
  const needed = (t: Tile): number => (follows(t, offSuit, c) ? 100 + rankIn(t, offSuit, c) : 0);
  const [least] = [...pool].sort((x, y) => needed(x) - needed(y));
  return { tile: least ?? lead, beats: false };
}

/** One deal: whether the bidder loses a trump trick, or else loses the off's trick. */
function playOut(mine: readonly Tile[], theirs: Tile[][], offSuit: Suit, c: Contract): "trump" | "off" | null {
  const order = (t: Tile): number => {
    const suit = ledSuit(t, c);
    const group = suit === "trump" ? 0 : suit === offSuit ? 2 : 1;
    return group * 100 - rankIn(t, suit, c);
  };
  for (const lead of [...mine].sort((x, y) => order(x) - order(y))) {
    const suit = ledSuit(lead, c);
    for (const hand of theirs) {
      const played = answer(hand, lead, suit, offSuit, c);
      if (played.beats) return suit === offSuit ? "off" : "trump";
      hand.splice(hand.indexOf(played.tile), 1);
    }
  }
  return null;
}

/**
 * The chance `hand` takes every trick naming `c`, or null when this estimate doesn't apply (no tile outside trump can
 * lose, or not a points-trump contract): 0 with tiles that can lose in two suits or more.
 */
export function sweepChance(hand: readonly Tile[], c: Contract, deals = SWEEP_DEALS): number | null {
  if (c.kind !== "pip" || hand.length !== 7) return null;
  const exposed = exposedSuits(hand, c);
  const [offSuit] = exposed;
  if (offSuit === undefined) return null;
  if (exposed.length > 1) return 0;
  const unseen = DOUBLE_SIX.filter((t) => !hand.includes(t));
  let rng = seedFor(hand, c);
  let trumpLost = 0;
  let offLost = 0;
  for (let d = 0; d < deals; d++) {
    let dealt: Tile[];
    [dealt, rng] = shuffle(unseen, rng);
    // the opponents sit either side; the partner's 7 tiles (the middle) can't beat the bidder
    const lost = playOut(hand, [dealt.slice(0, 7), dealt.slice(14, 21)], offSuit, c);
    if (lost === "trump") trumpLost++;
    else if (lost === "off") offLost++;
  }
  const spotted = DETECTED[Math.min(possibleOffs(offSuit, c), DETECTED.length - 1)] ?? 1;
  return Math.max(0, 1 - (trumpLost + offLost * spotted) / deals);
}

/** The perfect-defence losses behind `sweepChance`, for calibrating DETECTED: trump losses, off losses, per deal. */
export function perfectLosses(hand: readonly Tile[], c: Contract, deals = SWEEP_DEALS): [number, number] {
  const [offSuit] = exposedSuits(hand, c);
  if (offSuit === undefined) return [0, 0];
  const unseen = DOUBLE_SIX.filter((t) => !hand.includes(t));
  let rng = seedFor(hand, c);
  let trump = 0;
  let off = 0;
  for (let d = 0; d < deals; d++) {
    let dealt: Tile[];
    [dealt, rng] = shuffle(unseen, rng);
    const lost = playOut(hand, [dealt.slice(0, 7), dealt.slice(14, 21)], offSuit, c);
    if (lost === "trump") trump++;
    else if (lost === "off") off++;
  }
  return [trump / deals, off / deals];
}
