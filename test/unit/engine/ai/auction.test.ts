// Texas 42's bidding by expected marks (ai/auction.ts) on Josh's positions (R-042): what each level costs (32 can't
// lose a ten-count trick, 33 is about as easy), 84 with the double to its off but not with a bare straight off, and
// Nello played regular and with doubles as a suit of their own, each only where the table plays it. Also: the hand
// features match the plain definitions, and a bid decision is quick and the same every time.

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  auctionBid,
  auctionContract,
  auctionFitOf,
  chanceOf,
  choicesOf,
  outlookOf,
} from "../../../../src/engine/ai/auction.ts";
import type { Contract } from "../../../../src/engine/core/contract.ts";
import { isTrump } from "../../../../src/engine/core/contract.ts";
import { nelloExposure } from "../../../../src/engine/ai/shape.ts";
import { seedRng, shuffle } from "../../../../src/engine/rng.ts";
import { nelloChoices } from "../../../../src/engine/t42/bidding.ts";
import { chooseAction } from "../../../../src/engine/ai/bot.ts";
import { featuresOf, maskOf } from "../../../../src/engine/ai/hand-features.ts";
import { T42_CHANCES } from "../../../../src/engine/ai/t42/chance-model.ts";
import { chancesWith } from "../../../../src/engine/ai/chances.ts";
import { seatAt } from "../../../../src/engine/seats.ts";
import type { Tile } from "../../../../src/engine/tiles.ts";
import type { Bid } from "../../../../src/engine/t42/bidding.ts";
import { newGame } from "../../../../src/engine/t42/game.ts";
import type { Options } from "../../../../src/engine/t42/options.ts";
import { DEFAULT_OPTIONS } from "../../../../src/engine/t42/options.ts";
import { T42 } from "../../../../src/engine/t42/ruleset.ts";
import type { Action } from "../../../../src/engine/t42/state.ts";
import type { SeatView } from "../../../../src/engine/t42/view.ts";
import { view } from "../../../../src/engine/t42/view.ts";
import { inPlay, must, pass, points, testSeed } from "../t42/fixtures.ts";
import { SIX_TRUMPS, SIXES } from "./hands.ts";

const MODEL = T42_CHANCES;

/** The view of the seat that bids after `before`, holding `hand`; the other tiles dealt in order to the others. */
function biddingView(
  hand: readonly Tile[],
  before: readonly Action[],
  options: Partial<Options> = {},
  marks: [number, number] = [0, 0],
): SeatView {
  const start = { ...newGame(T42, { ...DEFAULT_OPTIONS, ...options }, testSeed(1)).state, marks };
  const seat = seatAt(T42.seatRing, start.turn + before.length);
  const rest = T42.tiles.filter((t) => !hand.includes(t));
  const others = [0, 1, 2].map((n) => rest.slice(7 * n, 7 * n + 7));
  const hands = [0, 1, 2, 3].map((s) => (s === seat ? hand : (others[(s - seat + 3) % 4] ?? [])));
  let state = { ...start, hands };
  for (const action of before) state = must(state, state.turn, action).state;
  return view(state, seat);
}

function bidOf(v: SeatView): Bid | null {
  const action = chooseAction(v);
  return action?.type === "bid" ? action.bid : null;
}

const bid = (n: number, marks = 1, nello = false): Bid => ({ points: n, marks, nello });

function chance(hand: readonly Tile[], b: Bid, options: Partial<Options> = {}): number {
  const choices = choicesOf({ options: { ...DEFAULT_OPTIONS, ...options } });
  return chanceOf(outlookOf(MODEL, maskOf(hand), choices, "nothing"), b);
}

/** Five sixes with the double, and the 5-4 off with the double-five over it: every trick is safe. */
const COVERED_OFF: readonly Tile[] = ["66", "65", "64", "63", "62", "55", "54"];
/** Six sixes with the double and the 5-4 off bare: the double-five takes it unless partner holds it. */
const BARE_OFF: readonly Tile[] = ["66", "65", "64", "63", "62", "61", "54"];

test("32 can't lose a ten-count trick, and 33 is about as easy as 32", () => {
  // Losing the bare 5-4 to the double-five gives the other side 11 (the trick and the five-five's ten): 31 survives
  // that, 32 doesn't; 33 fails on almost the same losses. (Most of what 33 is below 32 is the calibration's step a
  // level, about 0.035 here: in real play each higher bid is made a little less often.)
  const at = (n: number): number => chance(BARE_OFF, bid(n));
  assert.ok(at(31) - at(32) > 0.08, `31 ${at(31)}, 32 ${at(32)}`);
  assert.ok(Math.abs(at(32) - at(33)) < 0.05, `32 ${at(32)}, 33 ${at(33)}`);
  const opening = bidOf(biddingView(BARE_OFF, []));
  assert.ok(opening !== null && opening.marks === 1 && !opening.nello, JSON.stringify(opening));
});

test("84 is bid with the double to the off, not with a bare straight off", () => {
  assert.deepEqual(bidOf(biddingView(COVERED_OFF, [])), bid(42, 2));
  const bare = bidOf(biddingView(BARE_OFF, []));
  assert.ok(bare !== null && bare.marks === 1, JSON.stringify(bare));
});

/** Low tiles and no doubles: every lead can be ducked with doubles played high (regular Nello). */
const LOW: readonly Tile[] = ["10", "20", "21", "30", "31", "40", "50"];
/** The five low doubles: safe as a suit of their own (below the 5-5 and 6-6), caught as the top of their suits. */
const LOW_DOUBLES: readonly Tile[] = ["00", "11", "22", "33", "44", "50", "10"];

/** Josh's partner's hand (R-050): two doubles, three blanks and three losers. It takes every trick only with luck. */
const WEAK: readonly Tile[] = ["22", "65", "30", "20", "43", "64", "00"];
/** The scores tried, as marks per team: at 5 each, being set on 3 marks costs no more than partner set on 84. */
const SCORES: readonly [number, number][] = [
  [0, 0],
  [5, 5],
  [5, 3],
  [3, 5],
];

test("a bot bids over its partner's bid only with confidence: not over 84 on a weak hand, still on a lay-down", () => {
  const b84: Action = { type: "bid", bid: bid(42, 2) };
  for (const marks of SCORES)
    assert.equal(bidOf(biddingView(WEAK, [b84, pass], {}, marks)), null, `marks ${JSON.stringify(marks)}`);
  assert.deepEqual(bidOf(biddingView(COVERED_OFF, [points(30), pass])), bid(42, 2));
});

test("Nello is bid on a hand that loses every trick, regular and with doubles as their own suit", () => {
  const regular = bidOf(biddingView(LOW, [], { nelloDoubles: "regular" }));
  assert.ok(regular?.nello === true, JSON.stringify(regular));
  const ownSuit = bidOf(biddingView(LOW_DOUBLES, [], { nelloDoubles: "ownSuit" }));
  assert.ok(ownSuit?.nello === true, JSON.stringify(ownSuit));
  const notThatWay = bidOf(biddingView(LOW_DOUBLES, [], { nelloDoubles: "regular" }));
  assert.ok(notThatWay?.nello !== true, JSON.stringify(notThatWay));
});

test("the bidder of a Nello at a table where the bidder picks names the way its hand loses every trick", () => {
  const v = biddingView(LOW_DOUBLES, [], { nelloDoubles: "bidderPicks" });
  const won = bidOf(v);
  assert.ok(won?.nello === true, JSON.stringify(won));
  const contracts: Contract[] = [
    { kind: "nello", doublesOwnSuit: false },
    { kind: "nello", doublesOwnSuit: true },
  ];
  const named = auctionContract(MODEL, { ...v, high: { seat: v.seat, bid: won } }, contracts);
  assert.deepEqual(named, { kind: "nello", doublesOwnSuit: true });
});

test("a bid decision is the same every time and quick", () => {
  const v = biddingView(BARE_OFF, [pass, points(31)]);
  const first = auctionBid(MODEL, v);
  const start = performance.now();
  for (let i = 0; i < 20; i++) assert.deepEqual(auctionBid(MODEL, v), first);
  assert.ok((performance.now() - start) / 20 < 25, "under 25 ms a decision");
});

test("the hand features match their plain definitions: trumps held, and Nello's exposure (shape.ts)", () => {
  let rng = seedRng([42, 3, 0, 0]);
  for (let i = 0; i < 200; i++) {
    const [tiles, next] = shuffle(T42.tiles, rng);
    rng = next;
    const hand = tiles.slice(0, 7);
    for (const pip of T42.pips) {
      const c: Contract = { kind: "pip", pip };
      assert.equal(featuresOf(hand, c)[1], hand.filter((t) => isTrump(t, c)).length);
    }
    for (const c of nelloChoices({ ...DEFAULT_OPTIONS, nelloDoubles: "bidderPicks" }))
      assert.equal(Math.round((featuresOf(hand, c)[2] ?? 0) * 10), nelloExposure(T42, hand, c));
  }
});

// The searching bot's deal weights from the auction (auctionFitOf, R-062): seats 1 and 2 passed, seat 0 bid 30 and
// named sixes; seen from seat 2. Six trumps with the double are a strong hand, seat 3's tiles a weak one.
const [SIX_STRONG = [], , SIX_THIRD = [], SIX_WEAK = []] = SIX_TRUMPS;

/** The fit seat 2 gives the dealt `hands` after seat 1's and seat 2's passes and seat 0's 30 in sixes. */
function fitAfter30(hands: readonly (readonly Tile[])[]): number {
  const start = inPlay({ hands: SIX_TRUMPS, bidder: 0, bid: bid(30), contract: SIXES });
  const bids = [
    { seat: 1 as const, bid: null },
    { seat: 2 as const, bid: null },
    { seat: 0 as const, bid: bid(30) },
  ];
  return auctionFitOf(MODEL, view({ ...start, bids }, 2), hands);
}

test("the auction fit weighs a passer by its chance of missing a bid, the winner by the contract it named", () => {
  const fit = fitAfter30([SIX_STRONG, SIX_WEAK, SIX_THIRD, SIX_WEAK]);
  const named = chancesWith(MODEL, SIX_STRONG, SIXES, "nothing")[0] ?? 0;
  assert.ok(Math.abs(fit - (1 - chance(SIX_WEAK, bid(30))) * named) < 1e-12);
});

test("the auction fit makes a strong hand for a seat that passed less likely than a weak one", () => {
  const weak = fitAfter30([SIX_STRONG, SIX_WEAK, SIX_THIRD, SIX_WEAK]);
  assert.ok(fitAfter30([SIX_STRONG, SIX_STRONG, SIX_THIRD, SIX_WEAK]) < weak);
});

test("the auction fit doesn't judge the viewing seat's own hand, though it passed", () => {
  const strong = fitAfter30([SIX_STRONG, SIX_WEAK, SIX_STRONG, SIX_WEAK]);
  assert.equal(fitAfter30([SIX_STRONG, SIX_WEAK, SIX_WEAK, SIX_WEAK]), strong);
});
