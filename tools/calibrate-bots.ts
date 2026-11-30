// Fits the bots' bidding weights (src/engine/ai/bidding.ts) to how the bots really play. It deals many hands and, for
// each seat and each contract it could name, plays the whole hand out with bots and records the points the seat's
// team took. A least-squares fit of points against the hand's shape gives each contract kind's weights and spread; for
// Nello, a logistic fit of "never took a trick" against exposure. Run: node tools/calibrate-bots.ts [deals]

import type { Seed } from "../src/engine/rng.ts";
import type { Seat } from "../src/engine/seats.ts";
import { atSeat, teamOf } from "../src/engine/seats.ts";
import { SEATS, TABLE, partnerOf, seatAfter } from "../src/engine/t42/table.ts";
import type { Tile } from "../src/engine/tiles.ts";
import { countPoints } from "../src/engine/tiles.ts";
import type { Kind } from "../src/engine/ai/bidding.ts";
import { PLAIN_CONTRACTS } from "../src/engine/ai/bidding.ts";
import { chooseAction } from "../src/engine/ai/bot.ts";
import type { Shape } from "../src/engine/ai/shape.ts";
import { nelloExposure, shapeOf } from "../src/engine/ai/shape.ts";
import type { Contract } from "../src/engine/core/contract.ts";
import { takenTrick, trickIsComplete, withPlay } from "../src/engine/core/trick.ts";
import { newGame } from "../src/engine/t42/game.ts";
import { T42 } from "../src/engine/t42/ruleset.ts";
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

/** A hand ready for `bidder`'s first lead with `contract`. Call for the Double is off: it only moves the double. */
function startHand(dealt: GameState, bidder: Seat, contract: Contract): GameState {
  const bid = { points: 30, marks: 1, nello: contract.kind === "nello" };
  const entry = { seat: bidder, bid: contract.kind === "nello" ? { ...bid, points: 42 } : bid };
  return {
    ...dealt,
    options: { ...DEFAULT_OPTIONS, callForDouble: false },
    phase: "play",
    bids: [entry],
    high: entry,
    contract,
    sittingOut: contract.kind === "nello" ? [partnerOf(bidder)] : [],
    turn: bidder,
  };
}

/**
 * Plays every trick with bots, past the point where the engine would end the hand, and returns the points each team
 * took. A bot's lay-down gives its team the rest, as the engine does.
 */
function playOut(start: GameState): [number, number] {
  let state = start;
  const points: [number, number] = [0, 0];
  while (state.hands.some((h, seat) => !state.sittingOut.some((out) => out === seat) && h.length > 0)) {
    const action = chooseAction(view(state, state.turn));
    if (action?.type === "layDown") {
      const rest = state.hands.flat();
      points[teamOf(state.turn)] +=
        rest.reduce((sum, t) => sum + countPoints(t), 0) + atSeat(state.hands, state.turn).length;
      return points;
    }
    if (action?.type !== "play") throw new Error(`bot made no play: ${JSON.stringify(action)}`);
    state = afterPlay(state, action.tile, points);
  }
  return points;
}

function afterPlay(state: GameState, tile: Tile, points: [number, number]): GameState {
  const seat = state.turn;
  const { hands, trick } = withPlay(state.hands, state.trick, { seat, tile });
  if (!trickIsComplete(trick, TABLE.seats - state.sittingOut.length)) {
    return { ...state, hands, trick, turn: seatAfter(seat, state.sittingOut) };
  }
  if (state.contract === null) throw new Error("no contract");
  const taken = takenTrick(trick, state.contract, trickPoints);
  points[teamOf(taken.winner)] += taken.points;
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

/** Nello hands are fitted below this exposure, for the same reason. */
const NELLO_WORTH_BIDDING = 10;

/** How often Nello was made at each exposure, to check the logistic curve fits the real rates. */
function nelloTable(xs: readonly number[], ok: readonly boolean[]): void {
  const bands = [0, 1, 3, 6, 10, 20, Infinity];
  for (let b = 0; b + 1 < bands.length; b++) {
    const lo = bands[b] ?? 0;
    const hi = bands[b + 1] ?? Infinity;
    const inBand = xs.flatMap((x, i) => (x >= lo && x < hi ? [ok[i] === true] : []));
    const made = inBand.filter(Boolean).length;
    console.log(`  nello exposure ${lo}..${hi - 1}: made ${made} of ${inBand.length}`);
  }
}

function main(): void {
  const deals = Number(process.argv[2] ?? 2000);
  const rows: Record<Kind, number[][]> = { pip: [], doubles: [], noTrump: [] };
  const ys: Record<Kind, number[]> = { pip: [], doubles: [], noTrump: [] };
  const nelloX: number[] = [];
  const nelloOk: boolean[] = [];
  const nello: Contract = { kind: "nello", doublesOwnSuit: false };
  for (let d = 0; d < deals; d++) {
    const seed: Seed = [d + 1, 0x42, 0x7e, 0x51];
    const dealt = newGame(T42, DEFAULT_OPTIONS, seed).state;
    for (const bidder of SEATS) {
      const hand = atSeat(dealt.hands, bidder);
      for (const c of PLAIN_CONTRACTS) {
        if (c.kind === "nello") continue;
        const shape = shapeOf(hand, c);
        if (!worthBidding(shape, c.kind)) continue;
        rows[c.kind].push([1, ...FEATURES.map((f) => shape[f])]);
        ys[c.kind].push(playOut(startHand(dealt, bidder, c))[teamOf(bidder)]);
      }
      const ours = playOut(startHand(dealt, bidder, nello))[teamOf(bidder)];
      nelloX.push(nelloExposure(hand, nello));
      nelloOk.push(ours === 0);
    }
  }
  for (const kind of ["pip", "doubles", "noTrump"] as const) report(kind, rows[kind], ys[kind]);
  nelloTable(nelloX, nelloOk);
  const bidding = nelloX.flatMap((x, i) => (x < NELLO_WORTH_BIDDING ? [i] : []));
  const [b0, b1] = logisticFit(
    bidding.map((i) => Math.log1p(nelloX[i] ?? 0)),
    bidding.map((i) => nelloOk[i] === true),
  );
  console.log(
    `nello: { centre: ${(-b0 / b1).toFixed(2)}, slope: ${(-b1).toFixed(3)} }  (made ${nelloOk.filter(Boolean).length} of ${nelloOk.length})`,
  );
}

main();
