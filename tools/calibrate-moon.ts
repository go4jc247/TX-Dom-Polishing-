// Fits Texas Moon's bidding weights (src/engine/ai/moon/weights.ts) to how the Moon bots play. For many seeded deals,
// each seat in turn is made the bid winner with each contract worth fitting: it keeps its dealt hand, the widow lies
// face up out of play, and the bots play the hand out twice, once for a bid of 5 tricks and once for a shoot. A
// least-squares fit of the bidder's tricks (at 5) against the hand's shape gives each contract kind's weights and
// spread; a logistic fit of "took all seven" (in the shoot) against the tricks that fit predicts gives the curve for
// bids of all seven. Texas Moon has no count, so the count features are left out of the fit. Run through
// `node tools/calibrate-bots.ts moon [deals]`.

import type { Seed } from "../src/engine/rng.ts";
import type { Seat } from "../src/engine/seats.ts";
import { atSeat, seatsOf } from "../src/engine/seats.ts";
import type { Kind } from "../src/engine/ai/bidding.ts";
import { chooseAction } from "../src/engine/ai/bot.ts";
import { setWithout } from "../src/engine/ai/moon/judge.ts";
import type { Shape } from "../src/engine/ai/shape.ts";
import { shapeOf } from "../src/engine/ai/shape.ts";
import type { Contract } from "../src/engine/core/contract.ts";
import { moonContractChoices } from "../src/engine/moon/bidding.ts";
import { applyMoon, newMoonGame } from "../src/engine/moon/game.ts";
import type { MoonBid, MoonState } from "../src/engine/moon/state.ts";
import { MOON_SEAT_RING } from "../src/engine/moon/state.ts";
import { moonView } from "../src/engine/moon/view.ts";
import { DEFAULT_OPTIONS } from "../src/engine/t42/options.ts";
import { logisticFit, printBands, reportPoints, SHAPE_FEATURES, shapeRow, worthBidding } from "./fit.ts";

const MOON_FEATURES = SHAPE_FEATURES.filter((f) => f !== "count" && f !== "looseCount");
const KINDS: readonly Kind[] = ["pip", "doubles", "noTrump"];
/** Call for the Double is off: it only moves the double. */
const OPTIONS = { ...DEFAULT_OPTIONS, callForDouble: false };
const BID_OF_FIVE: MoonBid = { tricks: 5, shoot: false };
const SHOOT: MoonBid = { tricks: 7, shoot: true };

/** A hand ready for `bidder`'s first lead with `contract` and `bid`, the widow face up out of play. */
function startHand(dealt: MoonState, bidder: Seat, contract: Contract, bid: MoonBid): MoonState {
  const entry = { seat: bidder, bid };
  return {
    ...dealt,
    options: OPTIONS,
    phase: "play",
    widowShown: true,
    bids: [entry],
    high: entry,
    contract,
    turn: bidder,
  };
}

/** Plays the hand out with bots and returns the tricks the bidder took. */
function bidderTricks(start: MoonState, bidder: Seat): number {
  let state = start;
  while (state.phase === "play") {
    const action = chooseAction(moonView(state, state.turn));
    const applied = applyMoon(state, state.turn, action);
    if (!applied.ok) throw new Error(`bot move refused: ${applied.message}`);
    state = applied.state;
  }
  if (state.result === null) throw new Error("the hand ended without a result");
  return atSeat(state.result.tricks, bidder);
}

/** For each contract kind: each sample's shape, the tricks taken at a bid of 5, and whether a shoot took all seven. */
interface Samples {
  readonly shapes: Record<Kind, Shape[]>;
  readonly tricks: Record<Kind, number[]>;
  readonly allSeven: Record<Kind, boolean[]>;
}

function sampleSeat(samples: Samples, dealt: MoonState, bidder: Seat): void {
  const hand = atSeat(dealt.hands, bidder);
  const set = setWithout(dealt.widow);
  for (const c of moonContractChoices(OPTIONS)) {
    if (c.kind === "nello") continue;
    const shape = shapeOf(set, hand, c);
    if (!worthBidding(shape, c.kind)) continue;
    samples.shapes[c.kind].push(shape);
    samples.tricks[c.kind].push(bidderTricks(startHand(dealt, bidder, c, BID_OF_FIVE), bidder));
    samples.allSeven[c.kind].push(bidderTricks(startHand(dealt, bidder, c, SHOOT), bidder) === 7);
  }
}

function simulate(deals: number): Samples {
  const samples: Samples = {
    shapes: { pip: [], doubles: [], noTrump: [] },
    tricks: { pip: [], doubles: [], noTrump: [] },
    allSeven: { pip: [], doubles: [], noTrump: [] },
  };
  for (let d = 0; d < deals; d++) {
    const seed: Seed = [d + 1, 0x3, 0x700, 0x21];
    const dealt = newMoonGame(OPTIONS, seed).state;
    for (const bidder of seatsOf(MOON_SEAT_RING)) sampleSeat(samples, dealt, bidder);
  }
  return samples;
}

/** How often all seven tricks were taken at each band of predicted tricks, to check the logistic curve fits. */
function allSevenTable(xs: readonly number[], ok: readonly boolean[]): void {
  printBands([-Infinity, 4, 5, 5.5, 6, 6.5, 7, Infinity], xs, ok, (band) => {
    return `  predicted ${band.lo}..${band.hi}: all seven ${band.made} of ${band.of}`;
  });
}

/** Hands predicted below this many tricks are left out of the all-seven fit: nobody would bid seven on them. */
const ALL_SEVEN_FROM = 5;

export function calibrateMoon(deals: number): void {
  const samples = simulate(deals);
  const xs: number[] = [];
  const ok: boolean[] = [];
  for (const kind of KINDS) {
    const rows = samples.shapes[kind].map((shape) => shapeRow(shape, MOON_FEATURES));
    const fit = reportPoints(kind, MOON_FEATURES, rows, samples.tricks[kind]);
    rows.forEach((row) => xs.push(row.reduce((sum, x, i) => sum + x * (fit.coefficients[i] ?? 0), 0)));
    ok.push(...samples.allSeven[kind]);
  }
  allSevenTable(xs, ok);
  const fitted = xs.flatMap((x, i) => (x >= ALL_SEVEN_FROM ? [i] : []));
  const [b0, b1] = logisticFit(
    fitted.map((i) => xs[i] ?? 0),
    fitted.map((i) => ok[i] === true),
  );
  const made = `all seven ${ok.filter(Boolean).length} of ${ok.length}`;
  console.log(`allTricks: { centre: ${(-b0 / b1).toFixed(2)}, slope: ${b1.toFixed(3)} }  (${made})`);
}
