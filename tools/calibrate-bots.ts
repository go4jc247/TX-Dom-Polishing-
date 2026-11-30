// Fits the bots' bidding weights (src/engine/ai/bidding.ts) to how the bots really play. It deals many hands and, for
// each seat and each contract it could name, plays the whole hand out with bots and records the points the seat's
// team took. A least-squares fit of points against the hand's shape gives each contract kind's weights and spread; for
// Nello, a logistic fit of "never took a trick" against exposure. Each partnership game is fitted on its own, by its
// ruleset (seats, set, hand size, who sits out a Nello); Texas Moon by calibrate-moon.ts. The fits are fit.ts's.
// Run: node tools/calibrate-bots.ts <t42|tn51|moon> [deals]

import type { Seed } from "../src/engine/rng.ts";
import type { Seat } from "../src/engine/seats.ts";
import { atSeat, nextSeat, seatsOf } from "../src/engine/seats.ts";
import type { Tile } from "../src/engine/tiles.ts";
import { countPoints } from "../src/engine/tiles.ts";
import type { Kind } from "../src/engine/ai/bidding.ts";
import { plainContracts } from "../src/engine/ai/bidding.ts";
import { chooseAction } from "../src/engine/ai/bot.ts";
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
import { calibrateMoon } from "./calibrate-moon.ts";
import { logisticFit, printBands, reportPoints, SHAPE_FEATURES, shapeRow, worthBidding } from "./fit.ts";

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

/**
 * Nello hands are fitted below this exposure, for the reason `worthBidding` gives (fit.ts). Exposure counts unseen
 * tiles, so it runs higher with the double-seven set's longer suits and bigger rest of the set. Each game's line keeps
 * the bands of exposure where Nello was made about three times in ten or more (Texas 42: 36% just below 10, 17% above;
 * Tennessee 51: 29% just below 16, 17% above).
 */
const NELLO_WORTH_BIDDING: { readonly [Id in PartnershipGameId]: number } = { t42: 10, tn51: 16 };

/** How often Nello was made at each exposure, to check the logistic curve fits the real rates. */
function nelloTable(xs: readonly number[], ok: readonly boolean[]): void {
  printBands([0, 1, 3, 6, 10, 16, 20, 30, Infinity], xs, ok, (band) => {
    return `  nello exposure ${band.lo}..${band.hi - 1}: made ${band.made} of ${band.of}`;
  });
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
    samples.rows[c.kind].push(shapeRow(shape, SHAPE_FEATURES));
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
  const deals = Number(process.argv[3] ?? 2000);
  if (game === "moon") return calibrateMoon(deals);
  if (game !== "t42" && game !== "tn51") throw new Error("usage: node tools/calibrate-bots.ts <t42|tn51|moon> [deals]");
  const { rows, ys, nelloX, nelloOk } = simulate(rulesetOf(game), deals);
  for (const kind of ["pip", "doubles", "noTrump"] as const) reportPoints(kind, SHAPE_FEATURES, rows[kind], ys[kind]);
  reportNello(game, nelloX, nelloOk);
}

main();
