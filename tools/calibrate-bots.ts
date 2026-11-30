// Fits the bots' bidding weights (src/engine/ai/bidding.ts) to how the bots really play. It deals many hands and, for
// each seat and each contract it could name, plays the whole hand out with bots and records the points the seat's
// team took. A least-squares fit of points against the hand's shape gives each contract kind's weights and spread; for
// Nello, a logistic fit of "never took a trick" against exposure. Each partnership game is fitted on its own, by its
// ruleset (seats, set, hand size, who sits out a Nello). Run: node tools/calibrate-bots.ts <t42|tn51> [deals]

import type { Seed } from "../src/engine/rng.ts";
import type { Seat } from "../src/engine/seats.ts";
import { atSeat, nextSeat, seatsOf } from "../src/engine/seats.ts";
import type { Tile } from "../src/engine/tiles.ts";
import { countPoints } from "../src/engine/tiles.ts";
import type { Kind } from "../src/engine/ai/bidding.ts";
import { plainContracts } from "../src/engine/ai/bidding.ts";
import { chooseAction } from "../src/engine/ai/bot.ts";
import type { Shape } from "../src/engine/ai/shape.ts";
import { nelloExposure, shapeOf } from "../src/engine/ai/shape.ts";
import type { Contract } from "../src/engine/core/contract.ts";
import { takenTrick, trickIsComplete, withPlay } from "../src/engine/core/trick.ts";
import { newGame } from "../src/engine/t42/game.ts";
import type { PartnershipGameId, Ruleset } from "../src/engine/t42/ruleset.ts";
import { opponentsOf, teamMatesOf } from "../src/engine/t42/ruleset.ts";
import { rulesetOf } from "../src/engine/t42/rulesets.ts";
import { trickPoints } from "../src/engine/t42/play.ts";
import { DEFAULT_OPTIONS } from "../src/engine/t42/options.ts";
import type { GameState } from "../src/engine/t42/state.ts";
import { view } from "../src/engine/t42/view.ts";

const FEATURES: readonly (keyof Shape)[] = [
  "trumps",
  "topTrumps",
  "sideDoubles",
  "coveredOffs",
  "looseCount",
  "voids",
  "count",
];

/**
 * A hand ready for `bidder`'s first lead with `contract`, with `sittingOut` out of it (a Nello's). Call for the Double
 * is off: it only moves the double.
 */
function startHand(dealt: GameState, bidder: Seat, contract: Contract, sittingOut: readonly Seat[] = []): GameState {
  const rules = rulesetOf(dealt.game);
  const bid = { points: rules.minBid, marks: 1, nello: contract.kind === "nello" };
  const entry = { seat: bidder, bid: contract.kind === "nello" ? { ...bid, points: rules.allPoints } : bid };
  return {
    ...dealt,
    options: { ...DEFAULT_OPTIONS, callForDouble: false },
    phase: "play",
    bids: [entry],
    high: entry,
    contract,
    sittingOut,
    turn: bidder,
  };
}

/**
 * Who may sit out `bidder`'s Nello: the team-mates, and where the bidder also picks an opponent, each choice of one.
 * Without an auction there is nothing to choose an opponent by, so each is played: the fit is the average over them.
 */
function nelloSitOuts(rules: Ruleset, bidder: Seat): Seat[][] {
  const mates = teamMatesOf(rules, bidder);
  if (!rules.nelloOpponentSitsOut) return [mates];
  return opponentsOf(rules, bidder).map((opponent) => [...mates, opponent].sort((a, b) => a - b));
}

/** Points taken by each side of a game's table, indexed by side (`SeatRing.sideOf`); a side yet to take any is missing. */
type SidePoints = number[];

function credit(points: SidePoints, side: number, amount: number): void {
  points[side] = (points[side] ?? 0) + amount;
}

/** The points `seat`'s side took. */
function pointsOf(points: SidePoints, rules: Ruleset, seat: Seat): number {
  return points[rules.seatRing.sideOf(seat)] ?? 0;
}

/**
 * Plays every trick with bots, past the point where the engine would end the hand, and returns the points each side
 * took. A bot's lay-down gives its side the rest, as the engine does.
 */
function playOut(start: GameState): SidePoints {
  let state = start;
  const points: SidePoints = [];
  const { seatRing } = rulesetOf(state.game);
  while (state.hands.some((h, seat) => !state.sittingOut.some((out) => out === seat) && h.length > 0)) {
    const action = chooseAction(view(state, state.turn));
    if (action?.type === "layDown") {
      const rest = state.hands.flat();
      const taken = rest.reduce((sum, t) => sum + countPoints(t), 0) + atSeat(state.hands, state.turn).length;
      credit(points, seatRing.sideOf(state.turn), taken);
      return points;
    }
    if (action?.type !== "play") throw new Error(`bot made no play: ${JSON.stringify(action)}`);
    state = afterPlay(state, action.tile, points);
  }
  return points;
}

function afterPlay(state: GameState, tile: Tile, points: SidePoints): GameState {
  const seat = state.turn;
  const { seatRing } = rulesetOf(state.game);
  const { hands, trick } = withPlay(state.hands, state.trick, { seat, tile });
  if (!trickIsComplete(trick, seatRing.seats - state.sittingOut.length)) {
    return { ...state, hands, trick, turn: nextSeat(seatRing, seat, state.sittingOut) };
  }
  if (state.contract === null) throw new Error("no contract");
  const taken = takenTrick(trick, state.contract, trickPoints);
  credit(points, seatRing.sideOf(taken.winner), taken.points);
  return { ...state, hands, trick: [], tricks: [...state.tricks, taken], turn: taken.winner };
}

/** Solves the least-squares fit of `ys` against `rows` (each with a leading 1) by the normal equations. */
function leastSquares(rows: readonly number[][], ys: readonly number[]): number[] {
  const n = rows[0]?.length ?? 0;
  // The augmented matrix [XᵀX | Xᵀy], stored flat, n rows of n + 1.
  const width = n + 1;
  const a = new Array<number>(n * width).fill(0);
  const at = (i: number, j: number): number => a[i * width + j] ?? 0;
  const add = (i: number, j: number, v: number): void => {
    a[i * width + j] = at(i, j) + v;
  };
  rows.forEach((row, r) => {
    const y = ys[r] ?? 0;
    row.forEach((xi, i) => {
      row.forEach((xj, j) => add(i, j, xi * xj));
      add(i, n, xi * y);
    });
  });
  for (let i = 0; i < n; i++) add(i, i, 1e-6);
  for (let col = 0; col < n; col++) {
    const pivot = at(col, col);
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const f = at(r, col) / pivot;
      for (let c = col; c <= n; c++) add(r, c, -f * at(col, c));
    }
  }
  return Array.from({ length: n }, (_, i) => at(i, n) / at(i, i));
}

/** Fits P(success) = logistic(b0 + b1·x) by Newton's method. */
function logisticFit(xs: readonly number[], ok: readonly boolean[]): [number, number] {
  let b0 = 0;
  let b1 = 0;
  for (let step = 0; step < 50; step++) {
    let g0 = 0;
    let g1 = 0;
    let h00 = 0;
    let h01 = 0;
    let h11 = 0;
    xs.forEach((x, i) => {
      const p = 1 / (1 + Math.exp(-(b0 + b1 * x)));
      const err = (ok[i] ? 1 : 0) - p;
      const w = p * (1 - p);
      g0 += err;
      g1 += err * x;
      h00 += w;
      h01 += w * x;
      h11 += w * x * x;
    });
    const det = h00 * h11 - h01 * h01;
    b0 += (h11 * g0 - h01 * g1) / det;
    b1 += (h00 * g1 - h01 * g0) / det;
  }
  return [b0, b1];
}

function report(kind: Kind, rows: number[][], ys: number[]): void {
  const w = leastSquares(rows, ys);
  const sse = rows.reduce((sum, row, r) => {
    const fit = row.reduce((s, x, i) => s + x * (w[i] ?? 0), 0);
    return sum + ((ys[r] ?? 0) - fit) ** 2;
  }, 0);
  const spread = Math.sqrt(sse / Math.max(1, rows.length - w.length));
  const [base = 0, ...rest] = w;
  const weights = FEATURES.map((f, i) => `${f}: ${(rest[i] ?? 0).toFixed(2)}`).join(", ");
  console.log(`${kind}: { base: ${base.toFixed(2)}, weights: { ${weights} }, spread: ${spread.toFixed(2)} }`);
}

/**
 * Only hands someone might bid with are fitted, so the weights describe the hands that matter, not the far more
 * common hopeless ones (a pip with one trump), which would otherwise dominate the fit.
 */
function worthBidding(shape: Shape, kind: Kind): boolean {
  return kind === "noTrump" ? shape.sideDoubles >= 3 : shape.trumps >= 3;
}

/**
 * Nello hands are fitted below this exposure, for the same reason. Exposure counts unseen tiles, so it runs higher with
 * the double-seven set's longer suits and bigger rest of the set. Each game's line keeps the bands of exposure where
 * Nello was made about three times in ten or more (Texas 42: 36% just below 10, 17% above; Tennessee 51: 29% just
 * below 16, 17% above).
 */
const NELLO_WORTH_BIDDING: { readonly [Id in PartnershipGameId]: number } = { t42: 10, tn51: 16 };

/** How often Nello was made at each exposure, to check the logistic curve fits the real rates. */
function nelloTable(xs: readonly number[], ok: readonly boolean[]): void {
  const bands = [0, 1, 3, 6, 10, 16, 20, 30, Infinity];
  for (let b = 0; b + 1 < bands.length; b++) {
    const lo = bands[b] ?? 0;
    const hi = bands[b + 1] ?? Infinity;
    const inBand = xs.flatMap((x, i) => (x >= lo && x < hi ? [ok[i] === true] : []));
    const made = inBand.filter(Boolean).length;
    console.log(`  nello exposure ${lo}..${hi - 1}: made ${made} of ${inBand.length}`);
  }
}

/** What the simulation records: for each contract kind, each hand's shape and its team's points; for Nello, each hand's exposure and whether it was made. */
interface Samples {
  readonly rows: Record<Kind, number[][]>;
  readonly ys: Record<Kind, number[]>;
  readonly nelloX: number[];
  readonly nelloOk: boolean[];
}

const NELLO: Contract = { kind: "nello", doublesOwnSuit: false };

/** Plays out one seat's hand of one deal with every contract worth fitting, adding what happened to `samples`. */
function sampleSeat(samples: Samples, dealt: GameState, bidder: Seat): void {
  const rules = rulesetOf(dealt.game);
  const hand = atSeat(dealt.hands, bidder);
  for (const c of plainContracts(rules)) {
    if (c.kind === "nello") continue;
    const shape = shapeOf(rules, hand, c);
    if (!worthBidding(shape, c.kind)) continue;
    samples.rows[c.kind].push([1, ...FEATURES.map((f) => shape[f])]);
    samples.ys[c.kind].push(pointsOf(playOut(startHand(dealt, bidder, c)), rules, bidder));
  }
  for (const out of nelloSitOuts(rules, bidder)) {
    const ours = pointsOf(playOut(startHand(dealt, bidder, NELLO, out)), rules, bidder);
    samples.nelloX.push(nelloExposure(rules, hand, NELLO));
    samples.nelloOk.push(ours === 0);
  }
}

function simulate(rules: Ruleset, deals: number): Samples {
  const samples: Samples = {
    rows: { pip: [], doubles: [], noTrump: [] },
    ys: { pip: [], doubles: [], noTrump: [] },
    nelloX: [],
    nelloOk: [],
  };
  for (let d = 0; d < deals; d++) {
    const seed: Seed = [d + 1, 0x42, 0x7e, 0x51];
    const dealt = newGame(rules, DEFAULT_OPTIONS, seed).state;
    for (const bidder of seatsOf(rules.seatRing)) sampleSeat(samples, dealt, bidder);
  }
  return samples;
}

function reportNello(game: PartnershipGameId, xs: readonly number[], ok: readonly boolean[]): void {
  nelloTable(xs, ok);
  const bidding = xs.flatMap((x, i) => (x < NELLO_WORTH_BIDDING[game] ? [i] : []));
  const [b0, b1] = logisticFit(
    bidding.map((i) => Math.log1p(xs[i] ?? 0)),
    bidding.map((i) => ok[i] === true),
  );
  const made = `made ${ok.filter(Boolean).length} of ${ok.length}`;
  console.log(`nello: { centre: ${(-b0 / b1).toFixed(2)}, slope: ${(-b1).toFixed(3)} }  (${made})`);
}

function main(): void {
  const game = process.argv[2];
  if (game !== "t42" && game !== "tn51") throw new Error("usage: node tools/calibrate-bots.ts <t42|tn51> [deals]");
  const deals = Number(process.argv[3] ?? 2000);
  const { rows, ys, nelloX, nelloOk } = simulate(rulesetOf(game), deals);
  for (const kind of ["pip", "doubles", "noTrump"] as const) report(kind, rows[kind], ys[kind]);
  reportNello(game, nelloX, nelloOk);
}

main();
