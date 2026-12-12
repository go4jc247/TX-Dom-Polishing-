// How a Texas Moon bot judges a hand: the tricks it expects to take with each contract it could name, from the hand's
// shape (shape.ts, as in the partnership games), by weights fitted from simulated hands (ai/moon/weights.ts, from
// `node tools/calibrate-bots.ts moon`), and from that its chance of taking the tricks bid. The same measure picks the
// bid, which tile the bid winner trades for the widow (or none) and the trump it names.

import type { Tile } from "../../tiles.ts";
import { DOUBLE_SIX_PIPS, MOON_SET, tile } from "../../tiles.ts";
import type { Contract } from "../../core/contract.ts";
import { layDownIsCertain } from "../../core/laydown.ts";
import type { MoonBid } from "../../moon/state.ts";
import { MOON_HAND_SIZE } from "../../moon/state.ts";
import type { Kind, PointsModel } from "../bidding.ts";
import { logistic, predicted } from "../bidding.ts";
import type { TileSet } from "../shape.ts";
import { shapeOf } from "../shape.ts";

/**
 * Texas Moon's fitted model: the tricks the bidder takes for each contract kind, and the chance of taking all seven, a
 * logistic curve in the tricks expected (the normal curve the other bids use is poor at the very top of the range).
 */
export interface MoonBiddingModel {
  readonly tricks: { readonly [K in Kind]: PointsModel };
  readonly allTricks: { readonly centre: number; readonly slope: number };
}

/** A hand as the bid winner would play it: its tiles, and the tile left face up in the widow spot, out of play. */
export interface MoonHand {
  readonly tiles: readonly Tile[];
  readonly shown: Tile;
}

/**
 * How a hand stands with one contract: the tricks expected, whether it could lay down at its first lead, and whether
 * nobody else can hold the top trump (the bidder has it, it lies out of play, or nothing is trump).
 */
export interface Prospect {
  readonly contract: Contract;
  readonly kind: Kind;
  readonly expected: number;
  readonly certain: boolean;
  readonly topTrump: boolean;
}

/** A hand's best chance of taking the tricks bid, and the most tricks it expects with any contract (the tie-break). */
export interface Standing {
  readonly chance: number;
  readonly expected: number;
}

/** The tiles in play once `shown` lies face up out of it. */
export function setWithout(shown: Tile): TileSet {
  return { tiles: MOON_SET.filter((t) => t !== shown), pips: DOUBLE_SIX_PIPS };
}

/** How `hand` stands with each of `contracts`. */
export function prospects(model: MoonBiddingModel, hand: MoonHand, contracts: readonly Contract[]): Prospect[] {
  const set = setWithout(hand.shown);
  const hidden = set.tiles.filter((t) => !hand.tiles.includes(t));
  return contracts.flatMap((contract): Prospect[] => {
    if (contract.kind === "nello") return [];
    const expected = predicted(model.tricks[contract.kind], shapeOf(set, hand.tiles, contract));
    const certain = layDownIsCertain(hand.tiles, hidden, contract);
    const top = topTrumpOf(contract);
    const topTrump = top === null || !hidden.includes(top);
    return [{ contract, kind: contract.kind, expected, certain, topTrump }];
  });
}

/** The trump that beats every other: the trump suit's double, or with doubles trump the 6-6. Nothing with no trump. */
function topTrumpOf(contract: Contract): Tile | null {
  if (contract.kind === "pip") return tile(contract.pip, contract.pip);
  return contract.kind === "doubles" ? tile(6, 6) : null;
}

/** The chance of taking at least the tricks `bid` asks for, with the contract of `prospect`. */
export function chanceOf(model: MoonBiddingModel, prospect: Prospect, bid: MoonBid): number {
  if (prospect.certain) return 1;
  // A shoot with the top trump in another hand loses the trick it takes (John, 2026-12-12): the fitted curve counts a
  // missing top trump as one weakness among many, so it judged such shoots near even and they were made one in four.
  if (bid.tricks === MOON_HAND_SIZE && !prospect.topTrump) return 0;
  if (bid.tricks === MOON_HAND_SIZE) {
    const { centre, slope } = model.allTricks;
    return logistic(slope * (prospect.expected - centre));
  }
  // Tricks come whole, so taking at least `bid.tricks` is landing above half a trick less.
  const z = (prospect.expected - bid.tricks + 0.5) / model.tricks[prospect.kind].spread;
  return logistic(1.702 * z);
}

/** The prospect most likely to make `bid` (on a tie, the one expecting more tricks, then the first). */
export function bestProspect(model: MoonBiddingModel, choices: readonly Prospect[], bid: MoonBid): Prospect {
  const [first, ...rest] = choices;
  if (first === undefined) throw new Error("bestProspect needs at least one contract");
  let best = first;
  let bestChance = chanceOf(model, first, bid);
  for (const p of rest) {
    const chance = chanceOf(model, p, bid);
    if (chance > bestChance || (chance === bestChance && p.expected > best.expected)) {
      best = p;
      bestChance = chance;
    }
  }
  return best;
}

export function standingOf(model: MoonBiddingModel, choices: readonly Prospect[], bid: MoonBid): Standing {
  const best = bestProspect(model, choices, bid);
  return { chance: chanceOf(model, best, bid), expected: Math.max(...choices.map((p) => p.expected)) };
}

/** Whether `a` bids better than `b`: a better chance of making the bid, or as good a chance and more tricks. */
export function bidsBetter(a: Standing, b: Standing): boolean {
  return a.chance > b.chance || (a.chance === b.chance && a.expected > b.expected);
}

/** The hands the bid winner may keep once it has seen `widow`: its own (first), or `widow` traded for any one tile. */
export function handsWithWidow(tiles: readonly Tile[], widow: Tile): MoonHand[] {
  const traded = tiles.map((given) => ({ tiles: [...tiles.filter((t) => t !== given), widow], shown: given }));
  return [{ tiles, shown: widow }, ...traded];
}

/** Of `hands`, each with its prospects, the one that bids `bid` best (the first on a tie: keeping before trading). */
export function bestHand(
  model: MoonBiddingModel,
  hands: readonly (readonly Prospect[])[],
  bid: MoonBid,
): { readonly index: number; readonly standing: Standing } {
  const [first, ...rest] = hands;
  if (first === undefined) throw new Error("bestHand needs at least one hand");
  let index = 0;
  let best = standingOf(model, first, bid);
  for (const [i, choices] of rest.entries()) {
    const standing = standingOf(model, choices, bid);
    if (bidsBetter(standing, best)) [best, index] = [standing, i + 1];
  }
  return { index, standing: best };
}
