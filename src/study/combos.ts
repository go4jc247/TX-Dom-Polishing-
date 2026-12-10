// The Tennessee 51 sweep study's hands (John, 2026-12-09): for each trump, a trump holding, and either a covered off
// (an off and its double) or none, with the highest other doubles filling the six tiles. Each hand gets a fixed
// number, and the numbers are cut into sections so several phones can share the work.

import type { Contract } from "../engine/core/contract.ts";
import { follows, isTrump, ledSuit, rankIn } from "../engine/core/contract.ts";
import type { Pip, Tile } from "../engine/tiles.ts";
import { DOUBLE_SEVEN, DOUBLE_SEVEN_PIPS, tile } from "../engine/tiles.ts";

/** Tiles in a Tennessee 51 hand. */
const HAND = 6;
/** The lowest trump a holding may reach: 1 = the trump double, 2 = the next highest ... 8 = the lowest. */
const DEEPEST = 6;
/** Trump holdings hold the double and two to four trumps in all. */
const FEWEST = 2;
const MOST = 4;

export interface Combo {
  /** The hand's number: the same on every phone. */
  readonly id: number;
  /** Positions in the trump suit, 1 = the trump double. */
  readonly holding: readonly number[];
  readonly pip: Pip;
  /** The covered off, or null for a hand of trumps and doubles only. */
  readonly off: Tile | null;
  readonly hand: readonly Tile[];
}

/** The trump suit from the top: the double, then the others by their other end, seven down to blank. */
export function trumpOrder(pip: Pip): Tile[] {
  const others = [...DOUBLE_SEVEN_PIPS].reverse().filter((p) => p !== pip);
  return [tile(pip, pip), ...others.map((p) => tile(pip, p))];
}

/** Every holding: the double plus up to three more of the top `DEEPEST`, two to four tiles in all. */
export function holdings(): number[][] {
  const out: number[][] = [];
  const grow = (from: number, held: number[]): void => {
    if (held.length >= FEWEST) out.push(held);
    if (held.length === MOST) return;
    for (let p = from; p <= DEEPEST; p++) grow(p + 1, [...held, p]);
  };
  grow(2, [1]);
  return out;
}

/** Whether `t` can lose a trick once trumps are gone: a tile outside the hand follows its suit and outranks it. */
function canLose(t: Tile, hand: readonly Tile[], c: Contract): boolean {
  const suit = ledSuit(t, c);
  return DOUBLE_SEVEN.some((u) => !hand.includes(u) && follows(u, suit, c) && rankIn(u, suit, c) > rankIn(t, suit, c));
}

/** The highest doubles outside trump and the off's suit, as many as the hand still needs. */
function fillers(pip: Pip, offPip: Pip | null, count: number): Tile[] {
  const pips = [...DOUBLE_SEVEN_PIPS].reverse().filter((p) => p !== pip && p !== offPip);
  return pips.slice(0, count).map((p) => tile(p, p));
}

/** The hand for a holding, a trump and an off (or none), or null when the off can't lose a trick. */
export function handOf(holding: readonly number[], pip: Pip, off: Tile | null): Tile[] | null {
  const order = trumpOrder(pip);
  const trumps = holding.map((p) => order[p - 1] ?? order[0] ?? tile(pip, pip));
  if (off === null) return [...trumps, ...fillers(pip, null, HAND - trumps.length)];
  const hi = Number(off[0]) as Pip;
  const hand = [...trumps, tile(hi, hi), off, ...fillers(pip, hi, HAND - trumps.length - 2)];
  return canLose(off, hand, { kind: "pip", pip }) ? hand : null;
}

/** Every off for a trump: a tile with neither end the trump, not a double. */
function offsFor(pip: Pip): Tile[] {
  const c: Contract = { kind: "pip", pip };
  return DOUBLE_SEVEN.filter((t) => t[0] !== t[1] && !isTrump(t, c));
}

/** Every hand in the study, numbered from 0: by holding, then trump (seven down), then off (none first). */
export function allCombos(): Combo[] {
  const out: Combo[] = [];
  for (const holding of holdings())
    for (const pip of [...DOUBLE_SEVEN_PIPS].reverse())
      for (const off of [null, ...offsFor(pip)]) {
        const hand = handOf(holding, pip, off);
        if (hand !== null) out.push({ id: out.length, holding, pip, off, hand });
      }
  return out;
}

export interface Share {
  /** Hands per section. */
  readonly size: number;
  /** Phones sharing the work. */
  readonly phones: number;
  /** This phone's number, 1 to `phones`. */
  readonly phone: number;
}

/** Whether hand `id` is in this phone's share: its section is phone, phone + phones, ... */
export function inShare(id: number, share: Share): boolean {
  return Math.floor(id / share.size) % share.phones === share.phone - 1;
}

/** The hand numbers this phone plays, in order, made as they are needed (Deep mode numbers millions). */
export function* idsOf(total: number, share: Share): Generator<number> {
  for (let start = (share.phone - 1) * share.size; start < total; start += share.phones * share.size)
    for (let id = start; id < Math.min(total, start + share.size); id++) yield id;
}

/** The hand numbers this phone plays, all at once. */
export function idsFor(total: number, share: Share): number[] {
  return [...idsOf(total, share)];
}
