// Deals of the tiles a seat can't see to the seats that hold them, each consistent with everything the seat knows
// for certain (knowledge.ts): how many tiles each seat holds, which tiles are gone, which suits a seat has shown it is
// out of, and that a seat which played to a trick with the trump double called doesn't hold the double.
//
// Every consistent deal is equally likely (soft evidence from bids and play comes later, R-042 stage 4). To sample
// without bias however tight the constraints are, the deals are counted exactly first: the number of ways to deal the
// tiles from each one on, for each count of places left in each seat's hand (few enough to count them all). A tile
// then goes to each seat that may hold it in proportion to the deals that remain after it, which picks every
// consistent deal with the same chance; rejection or greedy dealing would favour some. When there are no more deals
// than the caller wants, every one of them is listed instead, so the answer is exact.

import type { RngState } from "../rng.ts";
import { next } from "../rng.ts";
import type { PerSeat, Seat } from "../seats.ts";
import type { Tile } from "../tiles.ts";
import { isDouble } from "../tiles.ts";
import { isTrump } from "../core/contract.ts";
import type { Knowledge } from "./knowledge.ts";
import { couldHold } from "./knowledge.ts";

/** One deal: the tiles each seat holds (this seat's own hand at its place). */
export type Deal = PerSeat<readonly Tile[]>;

/** What is dealt: each unseen tile with the seats that may hold it, and how many tiles each seat holds. */
interface DealSpace {
  readonly tiles: readonly Tile[];
  /** Per tile, the seats that may hold it. */
  readonly holders: readonly (readonly Seat[])[];
  /** Per seat, how many unseen tiles it holds (this seat: none). */
  readonly sizes: readonly number[];
}

/** The deals found: all of them when `exact`, else a uniform sample. */
export interface Deals {
  readonly deals: readonly Deal[];
  readonly exact: boolean;
}

/**
 * Whether the trump double was called on the trick in progress and `seat` followed the lead without it. The leader is
 * not ruled out: the call is offered whether or not the bidder holds the double (t42/play.ts offersCall).
 */
function passedOverCalledDouble(k: Knowledge, doubleCalled: boolean, seat: Seat, tile: Tile): boolean {
  if (!doubleCalled || !isDouble(tile) || !isTrump(tile, k.contract)) return false;
  return k.trick.slice(1).some((p) => p.seat === seat);
}

function dealSpace(k: Knowledge, handCounts: readonly number[], doubleCalled: boolean): DealSpace {
  const seats = handCounts.map((_, s) => s as Seat).filter((s) => s !== k.me);
  return {
    tiles: k.unseen,
    holders: k.unseen.map((t) =>
      seats.filter((s) => couldHold(k, s, t) && !passedOverCalledDouble(k, doubleCalled, s, t)),
    ),
    sizes: handCounts.map((n, s) => (s === k.me ? 0 : n)),
  };
}

/** The number of ways to deal the tiles from the `from`th on, with `left` places left in each seat's hand. */
class DealCounter {
  private readonly known = new Map<string, number>();

  private readonly space: DealSpace;

  constructor(space: DealSpace) {
    this.space = space;
  }

  count(from: number, left: readonly number[]): number {
    if (from === this.space.tiles.length) return left.every((n) => n === 0) ? 1 : 0;
    const key = `${from}:${left.join(",")}`;
    const known = this.known.get(key);
    if (known !== undefined) return known;
    let ways = 0;
    for (const seat of this.space.holders[from] ?? []) {
      if ((left[seat] ?? 0) > 0) ways += this.count(from + 1, placed(left, seat));
    }
    this.known.set(key, ways);
    return ways;
  }
}

/** `left` with one place fewer at `seat`. */
function placed(left: readonly number[], seat: Seat): number[] {
  return left.map((n, s) => (s === seat ? n - 1 : n));
}

/** Every deal, in a fixed order. */
function everyDeal(space: DealSpace, counter: DealCounter): number[][] {
  const out: number[][] = [];
  const walk = (from: number, left: readonly number[], owners: readonly number[]): void => {
    if (from === space.tiles.length) {
      out.push([...owners]);
      return;
    }
    for (const seat of space.holders[from] ?? []) {
      const after = placed(left, seat);
      if ((left[seat] ?? 0) > 0 && counter.count(from + 1, after) > 0) walk(from + 1, after, [...owners, seat]);
    }
  };
  walk(0, space.sizes, []);
  return out;
}

/** One deal drawn with every consistent deal equally likely: who holds each tile, and the next state. */
function drawDeal(space: DealSpace, counter: DealCounter, rng: RngState): [number[], RngState] {
  let state = rng;
  let left: readonly number[] = space.sizes;
  const owners: number[] = [];
  for (let from = 0; from < space.tiles.length; from++) {
    const choices = (space.holders[from] ?? []).filter((s) => (left[s] ?? 0) > 0);
    const weights = choices.map((s) => counter.count(from + 1, placed(left, s)));
    const [r, after] = next(state);
    state = after;
    let point = (r / 2 ** 32) * weights.reduce((sum, w) => sum + w, 0);
    let i = 0;
    while (i < choices.length - 1 && point >= (weights[i] ?? 0)) point -= weights[i++] ?? 0;
    const seat = choices[i] ?? 0;
    owners.push(seat);
    left = placed(left, seat);
  }
  return [owners, state];
}

/** The hands of a deal, from who holds each unseen tile. */
function handsOf(k: Knowledge, space: DealSpace, owners: readonly number[]): Deal {
  return space.sizes.map((_, seat) => (seat === k.me ? k.hand : space.tiles.filter((_t, i) => owners[i] === seat)));
}

/**
 * Up to `most` deals of the unseen tiles consistent with `k`, where each seat holds `handCounts` tiles and
 * `doubleCalled` says the trump double was called on the trick in progress: every deal when there are no more than
 * `most`, else `most` drawn with `rng`, each consistent deal equally likely.
 */
export function consistentDeals(
  k: Knowledge,
  table: { readonly handCounts: readonly number[]; readonly doubleCalled: boolean },
  most: number,
  rng: RngState,
): Deals {
  const space = dealSpace(k, table.handCounts, table.doubleCalled);
  const counter = new DealCounter(space);
  const total = counter.count(0, space.sizes);
  if (total <= most) return { deals: everyDeal(space, counter).map((o) => handsOf(k, space, o)), exact: true };
  const deals: Deal[] = [];
  let state = rng;
  for (let n = 0; n < most; n++) {
    const [owners, after] = drawDeal(space, counter, state);
    state = after;
    deals.push(handsOf(k, space, owners));
  }
  return { deals, exact: false };
}
