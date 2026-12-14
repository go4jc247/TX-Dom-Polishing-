// How a bot bids and names its contract. For each contract it could name, it predicts the points its team takes from
// the hand's shape (shape.ts), and from that the chance of making each bid. The weights come from simulating many
// thousands of hands played out by these bots (tools/calibrate-bots.ts), so the bids match how the bots really play.
// Each game has its own fitted weights (ai/t42/weights.ts, ai/tn51/weights.ts); a bot judges a hand by its game's.

import type { Tile } from "../tiles.ts";
import type { Bid } from "../t42/bidding.ts";
import type { Ruleset } from "../t42/ruleset.ts";
import type { Contract } from "../core/contract.ts";
import { layDownIsCertain } from "../core/laydown.ts";
import type { Shape } from "./shape.ts";
import { nelloExposure, shapeOf } from "./shape.ts";
import { bidWord, contractWord, note, noting, percent, short } from "./why.ts";

/** Linear weights over a Shape, plus how far real results scatter around the prediction. */
export interface PointsModel {
  readonly base: number;
  readonly weights: { readonly [K in keyof Shape]: number };
  readonly spread: number;
}

/** The contract kinds judged by a points model; Nello has its own curve. */
export type Kind = Exclude<Contract["kind"], "nello">;

/**
 * One game's fitted model: points expected for each contract kind, and the chance of making Nello, a logistic curve in
 * ln(1 + exposure). The logarithm fits the real rates: one or two exposed tiles already cost a lot, the twentieth
 * hardly matters.
 */
export interface BiddingModel {
  readonly points: { readonly [K in Kind]: PointsModel };
  readonly nello: { readonly centre: number; readonly slope: number };
}

/** How a bot judges a hand in one game: the game's rules and the model fitted for it. */
export interface HandJudge {
  readonly rules: Ruleset;
  readonly model: BiddingModel;
}

/** A bot bids only what it expects to make at least this often. */
const CONFIDENCE = 0.7;
/** All-points bids, mark bids and Nellos at any level lose the hand on a single trick, so they need more certainty. */
const ALL_POINTS_CONFIDENCE = 0.85;
/** A team-mate already holds the bid: raise it only with this many points to spare. */
const TEAM_MATE_MARGIN = 4;

export function logistic(x: number): number {
  return 1 / (1 + Math.exp(-x));
}

/** What `model` predicts for a hand of `shape`. */
export function predicted(model: PointsModel, shape: Shape): number {
  let points = model.base;
  for (const key of Object.keys(model.weights) as (keyof Shape)[]) points += model.weights[key] * shape[key];
  return points;
}

export function expectedPoints(judge: HandJudge, hand: readonly Tile[], c: Contract & { kind: Kind }): number {
  return predicted(judge.model.points[c.kind], shapeOf(judge.rules, hand, c));
}

/** Chance of taking at least `points` with contract `c` (normal curve, by its logistic approximation). */
function chanceOfPoints(judge: HandJudge, hand: readonly Tile[], c: Contract & { kind: Kind }, points: number): number {
  const z = (expectedPoints(judge, hand, c) - points) / judge.model.points[c.kind].spread;
  return logistic(1.702 * z);
}

export function nelloChance(judge: HandJudge, hand: readonly Tile[], c: Contract & { kind: "nello" }): number {
  const { centre, slope } = judge.model.nello;
  return logistic(slope * (centre - Math.log1p(nelloExposure(judge.rules, hand, c))));
}

/**
 * Chance of making `points` naming `c`. A hand that could lay down at its first lead takes every trick, so it makes
 * any bid; the fitted curves, built to judge ordinary hands, would understate it.
 */
export function chanceWith(judge: HandJudge, hand: readonly Tile[], c: Contract, points: number): number {
  if (c.kind === "nello") return nelloChance(judge, hand, c);
  const unseen = judge.rules.tiles.filter((t) => !hand.includes(t));
  if (layDownIsCertain(hand, unseen, c)) return 1;
  return chanceOfPoints(judge, hand, c, points);
}

/** Every trump, doubles and no-trump contract of a game, for judging a bid before its contract choices are known. */
export function plainContracts(rules: Pick<Ruleset, "pips">): Contract[] {
  return [
    ...rules.pips.map((pip): Contract => ({ kind: "pip", pip })),
    { kind: "doubles", followMe: true },
    { kind: "noTrump" },
  ];
}

/**
 * The chance of making `bid`, naming the best contract for it. A Nello bid names the better of `nellos`, the Nellos
 * the table lets its bidder play (with Bidder picks, Regular or Doubles catch doubles: R-033).
 */
export function chanceOfBid(judge: HandJudge, hand: readonly Tile[], bid: Bid, nellos: readonly Contract[]): number {
  const contracts = bid.nello ? nellos : plainContracts(judge.rules);
  return Math.max(...contracts.map((c) => chanceWith(judge, hand, c, bid.points)));
}

function confidenceFor(judge: HandJudge, bid: Bid): number {
  return bid.nello || bid.points === judge.rules.allPoints ? ALL_POINTS_CONFIDENCE : CONFIDENCE;
}

/**
 * A bid's size on one scale, the auction's ladder (R-046): points, then one more per mark above the first; a 1-mark
 * Nello sits between all the points and 2 marks.
 */
export function bidValue(b: Bid): number {
  const nelloStep = b.nello && b.marks === 1 ? 0.5 : 0;
  return b.points + b.marks - 1 + nelloStep;
}

/**
 * The bid to make from `choices`, or null to pass: the biggest one this hand is confident of making. `teamHigh` is
 * the standing high bid when a team-mate made it; then the bot only takes the bid over with points to spare. `nellos`
 * are the Nellos the table lets a bidder play.
 */
export function chooseBid(
  judge: HandJudge,
  hand: readonly Tile[],
  choices: readonly Bid[],
  teamHigh: Bid | null,
  nellos: readonly Contract[],
): Bid | null {
  let best: Bid | null = null;
  const weighed: { bid: string; chance: number; needs: number }[] = [];
  for (const b of choices) {
    const chance = chanceOfBid(judge, hand, b, nellos);
    weighed.push({ bid: bidWord(b), chance: short(chance), needs: confidenceFor(judge, b) });
    if (chance < confidenceFor(judge, b)) continue;
    if (best === null || bidValue(b) > bidValue(best)) best = b;
  }
  const chosen =
    best === null || teamHigh === null || bidValue(best) >= bidValue(teamHigh) + TEAM_MATE_MARGIN ? best : null;
  noteBid(chosen, best, teamHigh, weighed);
  return chosen;
}

/** Why the bot bid or passed: the biggest bid it is confident of, and a team-mate's bid it won't take over lightly. */
function noteBid(chosen: Bid | null, best: Bid | null, teamHigh: Bid | null, weighed: readonly object[]): void {
  if (!noting()) return;
  const basic =
    chosen !== null
      ? `Bid ${bidWord(chosen)}: the biggest bid it is confident of making`
      : best !== null && teamHigh !== null
        ? `Passed: its team-mate's ${bidWord(teamHigh)} stands; ${bidWord(best)} isn't far enough above it`
        : "Passed: no bid it is confident of making";
  note(basic, { teamHigh: teamHigh === null ? null : bidWord(teamHigh), weighed });
}

/** The contract to name from `choices` for the winning `bid`: the one most likely to make it. */
export function chooseContract(
  judge: HandJudge,
  hand: readonly Tile[],
  choices: readonly Contract[],
  bid: Bid,
): Contract {
  const points = bid.points;
  const [first, ...rest] = choices;
  if (first === undefined) throw new Error("chooseContract needs at least one contract");
  let best = first;
  let bestChance = chanceWith(judge, hand, first, points);
  const weighed = [{ contract: contractWord(first), chance: short(bestChance) }];
  for (const c of rest) {
    const chance = chanceWith(judge, hand, c, points);
    weighed.push({ contract: contractWord(c), chance: short(chance) });
    if (chance > bestChance) {
      best = c;
      bestChance = chance;
    }
  }
  note(`Named ${contractWord(best)}: likeliest to make ${bidWord(bid)} (${percent(bestChance)})`, { weighed });
  return best;
}
