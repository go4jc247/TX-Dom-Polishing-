// The chance a Texas 42 hand makes each bid (R-042 stage 3), cheap enough to run at every bid. Offline, seeded hands
// were dealt out many times and every deal solved double-dummy for every contract (tools/bid-deals.ts); a logistic
// curve per bid level was fitted to those results from a few features of the hand (tools/fit-bidding.ts), then
// corrected against real play, since a solver that sees every hand is optimistic (the calibration). The fitted numbers
// are data (ai/t42/chance-curves.ts, ai/t42/chance-calibration.ts), written by the tools, never by hand. The features
// are hand-features.ts's.

import type { Contract } from "../core/contract.ts";
import { laysDown, maskOf, MOST_FEATURES, writeFeatures } from "./hand-features.ts";
import type { Tile } from "../tiles.ts";
import { DOUBLE_SIX } from "../tiles.ts";
import { playedOut } from "./sweep-odds.ts";

/** The ways a hand's chances are judged: one fitted curve set each. */
export type ChanceKind = "pip" | "doublesFollow" | "doubles" | "noTrump" | "nello" | "nelloDoubles";

/**
 * Per bid level (Nello: one), the weights of a logistic curve over the kind's features: `rows`, each once, and `at`,
 * per level the row it uses (levels no hand can tell apart, such as 33 and 34, share one).
 */
export interface Curves {
  readonly rows: readonly (readonly number[])[];
  readonly at: readonly number[];
}

/** A logistic correction of a fitted chance from real play: a * logit(chance) + b, plus what partner's bid tells. */
export interface Calibration {
  readonly scale: number;
  readonly shift: number;
  /** Added when partner has bid (they hold something), and when partner passed. */
  readonly partnerBid: number;
  readonly partnerPassed: number;
  /** Added per bid level above the lowest (points bids: the higher the bid, the less room to lose a trick in play). */
  readonly perLevel: number;
}

export interface ChanceModel {
  readonly curves: { readonly [K in ChanceKind]: Curves };
  /** For points bids, for bids of every trick (42, 84), and for Nello. */
  readonly calibration: { readonly points: Calibration; readonly allTricks: Calibration; readonly nello: Calibration };
}

/** What partner did in the auction so far, as the calibration reads it. */
export type PartnerSaid = "bid" | "passed" | "nothing";

export function kindOf(c: Contract): ChanceKind {
  if (c.kind === "nello") return c.doublesOwnSuit ? "nelloDoubles" : "nello";
  if (c.kind === "doubles") return c.followMe ? "doublesFollow" : "doubles";
  return c.kind;
}

/** The log-odds of a certainty (a hand that lays down): large enough that any correction leaves it at 1. */
const SURE = 1000;

export function logistic(x: number): number {
  return 1 / (1 + Math.exp(-x));
}

export function logit(p: number): number {
  const q = Math.min(1 - 1e-6, Math.max(1e-6, p));
  return Math.log(q / (1 - q));
}

/** The dot product of a curve row with the features. */
function oddsOf(row: readonly number[], features: ArrayLike<number>): number {
  let odds = 0;
  for (let i = 0; i < row.length; i++) odds += (row[i] ?? 0) * (features[i] ?? 0);
  return odds;
}

/** The fitted curves' log-odds per level, never rising from one level to the next. */
function rawOdds(curves: Curves, features: ArrayLike<number>): number[] {
  const out: number[] = [];
  for (const row of curves.at) out.push(Math.min(out.at(-1) ?? SURE, oddsOf(curves.rows[row] ?? [], features)));
  return out;
}

/** Raises each level of `best` to the curves' log-odds for `features` where they are higher, in place. */
function bestOdds(curves: Curves, features: ArrayLike<number>, best: number[]): void {
  let below = SURE;
  for (let level = 0; level < curves.at.length; level++) {
    below = Math.min(below, oddsOf(curves.rows[curves.at[level] ?? 0] ?? [], features));
    best[level] = Math.max(best[level] ?? -SURE, below);
  }
}

/** The fitted (uncalibrated) chance per level, never rising from one level to the next. */
export function rawChances(curves: Curves, features: readonly number[]): number[] {
  return rawOdds(curves, features).map(logistic);
}

function correct(cal: Calibration, odds: number, partner: PartnerSaid, level: number): number {
  const said = partner === "bid" ? cal.partnerBid : partner === "passed" ? cal.partnerPassed : 0;
  return logistic(cal.scale * odds + cal.shift + said + cal.perLevel * level);
}

/** A fitted chance corrected against real play; `level`: the points bid's level above the lowest. */
export function calibrated(cal: Calibration, chance: number, partner: PartnerSaid, level = 0): number {
  return correct(cal, logit(chance), partner, level);
}

/**
 * The best chance over `contracts` (all trump contracts, or all Nellos) of making each bid level (index 0 = 30 up to
 * 12 = 42 and every trick) with `hand` (a mask, hand-features.ts); a Nello's is one chance whatever the level. The
 * correction keeps the curves' order (its scale is positive), so the best contract is the one with the best odds. A
 * hand that could lay down at its first lead makes every level: the curves, fitted to ordinary hands, would understate it.
 * With `playOut` (the bot's own hand, not the many hands it imagines for others), a hand with one off has its chance of
 * every trick, and of 30, played out by sweep-odds.ts instead.
 */
export function bestChances(
  model: ChanceModel,
  hand: number,
  contracts: readonly Contract[],
  partner: PartnerSaid,
  playOut = false,
): number[] {
  const features = new Float64Array(MOST_FEATURES);
  const levels = model.curves[kindOf(contracts[0] ?? { kind: "noTrump" })].at.length;
  const best = new Array<number>(levels).fill(-SURE);
  const last = levels - 1;
  const { points, allTricks } = model.calibration;
  const tiles = DOUBLE_SIX.filter((t) => (hand & maskOf([t])) !== 0);
  let everyTrick = 0;
  let thirty = 0;
  for (const c of contracts) {
    const curves = model.curves[kindOf(c)];
    if (laysDown(hand, c)) {
      best.fill(SURE);
      everyTrick = 1;
      continue;
    }
    const own = new Array<number>(levels).fill(-SURE);
    bestOdds(curves, features.subarray(0, writeFeatures(hand, c, features)), own);
    own.forEach((x, i) => (best[i] = Math.max(best[i] ?? -SURE, x)));
    if (c.kind === "nello") continue;
    // a hand with one off is judged by playing it out (sweep-odds.ts), not by the curves
    const out = playOut ? playedOut(tiles, c) : null;
    const swept = out?.sweep ?? null;
    thirty = Math.max(thirty, out?.thirty ?? 0);
    everyTrick = Math.max(everyTrick, swept ?? correct(allTricks, own[last] ?? -SURE, partner, 0));
  }
  if (contracts[0]?.kind === "nello") return best.map((x) => correct(model.calibration.nello, x, partner, 0));
  const chances = best.map((x, i) => (i === last ? everyTrick : correct(points, x, partner, i)));
  // a hand that takes every trick makes every lower bid too; a played-out hand's 30 is judged the same way
  return chances.map((x, i) => Math.max(x, everyTrick, i === 0 ? thirty : 0));
}

/** The chance of making each bid level naming `c` (`bestChances` for the one contract). */
export function chancesWith(model: ChanceModel, hand: readonly Tile[], c: Contract, partner: PartnerSaid): number[] {
  return bestChances(model, maskOf(hand), [c], partner, true);
}
