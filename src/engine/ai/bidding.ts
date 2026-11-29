// How a bot bids and names its contract. For each contract it could name, it predicts the points its team takes from
// the hand's shape (shape.ts), and from that the chance of making each bid. The weights come from simulating many
// thousands of hands played out by these bots (tools/calibrate-bots.ts), so the bids match how the bots really play.

import type { Tile } from "../tiles.ts";
import type { Bid } from "../t42/bidding.ts";
import { ALL_POINTS } from "../t42/bidding.ts";
import type { Contract } from "../core/contract.ts";
import { layDownIsCertain } from "../core/laydown.ts";
import { DOUBLE_SIX, DOUBLE_SIX_PIPS } from "../tiles.ts";
import type { Shape } from "./shape.ts";
import { nelloExposure, shapeOf } from "./shape.ts";

/** Linear weights over a Shape, plus how far real results scatter around the prediction. */
interface PointsModel {
  readonly base: number;
  readonly weights: { readonly [K in keyof Shape]: number };
  readonly spread: number;
}

/** The contract kinds judged by a points model; Nello has its own curve. */
export type Kind = Exclude<Contract["kind"], "nello">;

const MODELS: { readonly [K in Kind]: PointsModel } = {
  // From `node tools/calibrate-bots.ts 4000`; run it again after changing how bots play.
  pip: {
    base: 11.67,
    weights: {
      trumps: 3.46,
      topTrumps: 1.31,
      sideDoubles: 2.09,
      coveredOffs: 0.59,
      looseCount: -0.36,
      voids: 0.28,
      count: 0.3,
    },
    spread: 9.83,
  },
  doubles: {
    base: 12.77,
    weights: {
      trumps: 2.86,
      topTrumps: 0.74,
      sideDoubles: 0,
      coveredOffs: 0,
      looseCount: -0.49,
      voids: 0.56,
      count: 0.56,
    },
    spread: 9.11,
  },
  noTrump: {
    base: 14.62,
    weights: {
      trumps: 0,
      topTrumps: 0,
      sideDoubles: 2.95,
      coveredOffs: 1.31,
      looseCount: -0.63,
      voids: -0.11,
      count: 0.39,
    },
    spread: 10.22,
  },
};

/**
 * Chance of making a Nello bid: a logistic curve in ln(1 + exposure), also fitted by simulation. The logarithm fits the
 * real rates: one or two exposed tiles already cost a lot, the twentieth hardly matters.
 */
const NELLO = { centre: 1.91, slope: 2.236 };

/** A bot bids only what it expects to make at least this often. */
const CONFIDENCE = 0.7;
/** 42 and mark bids lose the hand on a single trick, so they need more certainty. */
const ALL_POINTS_CONFIDENCE = 0.85;
/** Partner already holds the bid: raise it only with this many points to spare. */
const PARTNER_MARGIN = 4;

function logistic(x: number): number {
  return 1 / (1 + Math.exp(-x));
}

export function expectedPoints(hand: readonly Tile[], c: Contract & { kind: Kind }): number {
  const model = MODELS[c.kind];
  const shape = shapeOf(hand, c);
  let points = model.base;
  for (const key of Object.keys(model.weights) as (keyof Shape)[]) points += model.weights[key] * shape[key];
  return points;
}

/** Chance of taking at least `points` with contract `c` (normal curve, by its logistic approximation). */
function chanceOfPoints(hand: readonly Tile[], c: Contract & { kind: Kind }, points: number): number {
  const z = (expectedPoints(hand, c) - points) / MODELS[c.kind].spread;
  return logistic(1.702 * z);
}

export function nelloChance(hand: readonly Tile[], c: Contract & { kind: "nello" }): number {
  return logistic(NELLO.slope * (NELLO.centre - Math.log1p(nelloExposure(hand, c))));
}

/**
 * Chance of making `points` naming `c`. A hand that could lay down at its first lead takes every trick, so it makes
 * any bid; the fitted curves, built to judge ordinary hands, would understate it.
 */
export function chanceWith(hand: readonly Tile[], c: Contract, points: number): number {
  if (c.kind === "nello") return nelloChance(hand, c);
  const unseen = DOUBLE_SIX.filter((t) => !hand.includes(t));
  if (layDownIsCertain(hand, unseen, c)) return 1;
  return chanceOfPoints(hand, c, points);
}

/** Every trump, doubles and no-trump contract, for judging a bid before its contract choices are known. */
export const PLAIN_CONTRACTS: readonly Contract[] = [
  ...DOUBLE_SIX_PIPS.map((pip): Contract => ({ kind: "pip", pip })),
  { kind: "doubles", followMe: true },
  { kind: "noTrump" },
];

const NELLO_CONTRACT: Contract & { kind: "nello" } = { kind: "nello", doublesOwnSuit: false };

/** The chance of making `bid`, naming the best contract for it. */
export function chanceOfBid(hand: readonly Tile[], bid: Bid): number {
  if (bid.nello) return nelloChance(hand, NELLO_CONTRACT);
  return Math.max(...PLAIN_CONTRACTS.map((c) => chanceWith(hand, c, bid.points)));
}

function confidenceFor(bid: Bid): number {
  return bid.points === ALL_POINTS ? ALL_POINTS_CONFIDENCE : CONFIDENCE;
}

/** A bid's size on one scale: points, then one more per mark above the first. */
function bidValue(b: Bid): number {
  return b.points + b.marks - 1;
}

/**
 * The bid to make from `choices`, or null to pass: the biggest one this hand is confident of making. `partnerHigh` is
 * the standing high bid when partner made it; then the bot only takes the bid over with points to spare.
 */
export function chooseBid(hand: readonly Tile[], choices: readonly Bid[], partnerHigh: Bid | null): Bid | null {
  let best: Bid | null = null;
  for (const b of choices) {
    if (chanceOfBid(hand, b) < confidenceFor(b)) continue;
    if (best === null || bidValue(b) > bidValue(best)) best = b;
  }
  if (best === null || partnerHigh === null) return best;
  return bidValue(best) >= bidValue(partnerHigh) + PARTNER_MARGIN ? best : null;
}

/** The contract to name from `choices` for the winning `bid`: the one most likely to make it. */
export function chooseContract(hand: readonly Tile[], choices: readonly Contract[], bid: Bid): Contract {
  const points = bid.points;
  const [first, ...rest] = choices;
  if (first === undefined) throw new Error("chooseContract needs at least one contract");
  let best = first;
  let bestChance = chanceWith(hand, first, points);
  for (const c of rest) {
    const chance = chanceWith(hand, c, points);
    if (chance > bestChance) {
      best = c;
      bestChance = chance;
    }
  }
  return best;
}
