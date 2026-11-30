// Tennessee 51, rule by rule as docs/RULES-TN51.md gives them (section numbers in the test names), played by the
// partnership engine with the TN51 ruleset. Decisions taken in docs/PLAN-TN51-MOON.md: the dealer's left bids first
// and the dealer last; in Nello the bidder's team-mates sit out and the bidder picks which opponent does too.

import { test } from "node:test";
import assert from "node:assert/strict";
import type { PerSeat, Seat } from "../../../../src/engine/seats.ts";
import { atSeat, nextSeat, seatsOf } from "../../../../src/engine/seats.ts";
import type { Tile } from "../../../../src/engine/tiles.ts";
import { countPoints, DOUBLE_SEVEN } from "../../../../src/engine/tiles.ts";
import type { Contract } from "../../../../src/engine/core/contract.ts";
import type { Bid } from "../../../../src/engine/t42/bidding.ts";
import { bidChoices, contractChoices, isLegalBid } from "../../../../src/engine/t42/bidding.ts";
import { apply, applyHost, newGame } from "../../../../src/engine/t42/game.ts";
import { legalActions } from "../../../../src/engine/t42/moves.ts";
import { DEFAULT_OPTIONS, parseOptions } from "../../../../src/engine/t42/options.ts";
import { opponentsOf, teamMatesOf } from "../../../../src/engine/t42/ruleset.ts";
import type { GameState } from "../../../../src/engine/t42/state.ts";
import { GAMES } from "../../../../src/engine/games.ts";
import { TN51 } from "../../../../src/engine/tn51/ruleset.ts";
import type { PlaySetup } from "../t42/fixtures.ts";
import { accepted, inPlay, must, pass, points, testSeed } from "../t42/fixtures.ts";

const pts = (n: number): Bid => ({ points: n, marks: 1, nello: false });
const marks = (n: number, nello = false): Bid => ({ points: 51, marks: n, nello });
const NELLO: Contract = { kind: "nello", doublesOwnSuit: false };
const NELLO_DOUBLES: Contract = { kind: "nello", doublesOwnSuit: true };
const NO_TRUMP: Contract = { kind: "noTrump" };
const SEVENS: Contract = { kind: "pip", pip: 7 };

/** Six hands of six: the tiles given for some seats, the rest of the set dealt in order to the others. */
function handsWith(fixed: Partial<Record<Seat, readonly Tile[]>>): PerSeat<readonly Tile[]> {
  const given = new Set(Object.values(fixed).flat());
  const rest = DOUBLE_SEVEN.filter((t) => !given.has(t));
  return seatsOf(TN51.seatRing).map((seat) => fixed[seat] ?? rest.splice(0, 6));
}

function tn51Hand(setup: Omit<PlaySetup, "rules">): GameState {
  return inPlay({ ...setup, rules: TN51 });
}

function newTn51(n: number): GameState {
  return newGame(TN51, DEFAULT_OPTIONS, testSeed(n)).state;
}

/**
 * Plays on until `done`: a seat with tiles in `chosen` plays them in order, any other its first legal tile. Every
 * move must be accepted.
 */
function playUntil(
  start: GameState,
  chosen: Partial<Record<Seat, readonly Tile[]>>,
  done: (state: GameState) => boolean,
): GameState {
  const queues = new Map(Object.entries(chosen).map(([seat, tiles]) => [Number(seat), [...tiles]]));
  let state = start;
  while (!done(state)) {
    const tile = queues.get(state.turn)?.shift();
    const [first] = legalActions(state, state.turn);
    if (tile === undefined && first === undefined) throw new Error(`seat ${state.turn} has no move`);
    state = must(state, state.turn, tile === undefined ? (first ?? pass) : { type: "play", tile }).state;
  }
  return state;
}

function playUntilEnd(start: GameState, chosen: Partial<Record<Seat, readonly Tile[]>>): GameState {
  return playUntil(start, chosen, (state) => state.phase !== "play");
}

/** Every seat passes but the first, who bids `bid`; the auction ends after six. */
function auction(start: GameState, bid: Bid): GameState {
  let state = must(start, start.turn, { type: "bid", bid }).state;
  for (let i = 0; i < 5; i++) state = must(state, state.turn, pass).state;
  return state;
}

test("1.1 six seats, two teams of three: alternate seats are team-mates", () => {
  assert.equal(TN51.seatRing.seats, 6);
  assert.deepEqual(seatsOf(TN51.seatRing).map(TN51.seatRing.sideOf), [0, 1, 0, 1, 0, 1]);
  assert.deepEqual(teamMatesOf(TN51, 0), [2, 4]);
  assert.deepEqual(opponentsOf(TN51, 0), [1, 3, 5]);
  assert.deepEqual(teamMatesOf(TN51, 3), [1, 5]);
});

test("1.3-1.4 the double-seven set, 36 tiles, all dealt, six to each seat", () => {
  const state = newTn51(7);
  assert.equal(state.game, "tn51");
  assert.equal(state.hands.length, 6);
  for (const hand of state.hands) assert.equal(hand.length, 6);
  assert.deepEqual([...state.hands.flat()].sort(), [...DOUBLE_SEVEN].sort());
  assert.equal(DOUBLE_SEVEN.length, 36);
});

test("1.5-1.6 turn order runs round the six seats; the dealer moves one seat each hand", () => {
  const start = newTn51(8);
  assert.equal(start.turn, nextSeat(TN51.seatRing, start.dealer));
  let state = start;
  const order: Seat[] = [];
  for (let i = 0; i < 6; i++) {
    order.push(state.turn);
    state = must(state, state.turn, pass).state;
  }
  const expected = [1, 2, 3, 4, 5, 6].map((n) => ((start.dealer + n) % 6) as Seat);
  assert.deepEqual(order, expected, "the dealer's left bids first and the dealer last");
  const next = accepted(applyHost(state, { type: "nextHand", seed: testSeed(9) }));
  assert.equal(next.state.dealer, nextSeat(TN51.seatRing, start.dealer));
  const dealers = new Set(Array.from({ length: 40 }, (_, n) => newTn51(n).dealer));
  assert.equal(dealers.size, 6, "the first dealer is drawn from the seed, any of the six seats");
});

test("1.7 51 points in a hand: six tricks and 45 of count on 5-0, 4-1, 3-2, 7-3, 6-4 and 5-5", () => {
  const counting = DOUBLE_SEVEN.filter((t) => countPoints(t) > 0).sort();
  assert.deepEqual(counting, ["32", "41", "50", "55", "64", "73"]);
  const count = DOUBLE_SEVEN.reduce((sum, t) => sum + countPoints(t), 0);
  assert.equal(count, 45);
  assert.equal(TN51.handSize, 6);
  assert.equal(TN51.allPoints, TN51.handSize + count);
});

test("2.1/2.6 one bid or pass each; when all six pass the hand is thrown in and the next dealer deals", () => {
  let state = newTn51(10);
  for (let i = 0; i < 5; i++) state = must(state, state.turn, pass).state;
  const last = must(state, state.turn, pass);
  assert.deepEqual(last.events.at(-1), { type: "thrownIn" });
  assert.equal(last.state.phase, "handOver");
  assert.equal(last.state.bids.length, 6);
});

test("2.2 point bids run 34 to 51 for one mark, each beating the high bid", () => {
  const oneMark = bidChoices(TN51, null, DEFAULT_OPTIONS).filter((b) => b.marks === 1 && !b.nello);
  assert.deepEqual(
    oneMark.map((b) => b.points),
    Array.from({ length: 18 }, (_, i) => 34 + i),
  );
  assert.equal(isLegalBid(TN51, pts(33), null, DEFAULT_OPTIONS), false);
  assert.equal(isLegalBid(TN51, pts(52), null, DEFAULT_OPTIONS), false);
  assert.equal(isLegalBid(TN51, pts(40), pts(40), DEFAULT_OPTIONS), false);
  assert.equal(isLegalBid(TN51, pts(41), pts(40), DEFAULT_OPTIONS), true);
});

test("2.3 once the high bid is 51 no point bid is left, only 2x", () => {
  assert.deepEqual(bidChoices(TN51, pts(51), DEFAULT_OPTIONS), [marks(2), marks(2, true)]);
});

test("2.4 mark bids: 2x may open, then only one more mark; a mark bid is 51 points", () => {
  assert.equal(isLegalBid(TN51, marks(2), null, DEFAULT_OPTIONS), true);
  assert.equal(isLegalBid(TN51, marks(3), null, DEFAULT_OPTIONS), false);
  assert.equal(isLegalBid(TN51, marks(3), marks(2), DEFAULT_OPTIONS), true);
  assert.equal(isLegalBid(TN51, marks(4), marks(2), DEFAULT_OPTIONS), false);
  assert.equal(isLegalBid(TN51, { points: 42, marks: 2, nello: false }, null, DEFAULT_OPTIONS), false);
});

test("2.5 Nello may be declared with any bid, and is 1x only until someone bids 51 (when restricted)", () => {
  assert.equal(isLegalBid(TN51, { points: 34, marks: 1, nello: true }, null, DEFAULT_OPTIONS), true);
  assert.equal(isLegalBid(TN51, { points: 50, marks: 1, nello: true }, pts(49), DEFAULT_OPTIONS), true);
  assert.equal(isLegalBid(TN51, { points: 50, marks: 1, nello: true }, pts(50), DEFAULT_OPTIONS), false);
  assert.equal(isLegalBid(TN51, marks(1, true), null, DEFAULT_OPTIONS), true);
  assert.equal(isLegalBid(TN51, marks(2, true), pts(50), DEFAULT_OPTIONS), false);
  assert.equal(isLegalBid(TN51, marks(2, true), pts(51), DEFAULT_OPTIONS), true);
  const free = { ...DEFAULT_OPTIONS, nelloRestrictFirst: false };
  assert.equal(isLegalBid(TN51, marks(2, true), null, free), true);
});

test("3.1/3.3 the bid winner names a pip 0 to 7, doubles or no trump, or Nel-O where it could have declared it", () => {
  const kinds = (choices: Contract[]): string[] => choices.map((c) => (c.kind === "pip" ? `pip${c.pip}` : c.kind));
  const pipsAndMore = ["pip0", "pip1", "pip2", "pip3", "pip4", "pip5", "pip6", "pip7", "doubles", "noTrump"];
  assert.deepEqual(kinds(contractChoices(TN51, pts(40), null, DEFAULT_OPTIONS)), [...pipsAndMore, "nello", "nello"]);
  assert.deepEqual(kinds(contractChoices(TN51, pts(51), null, DEFAULT_OPTIONS)), [...pipsAndMore, "nello", "nello"]);
  assert.deepEqual(kinds(contractChoices(TN51, marks(2), pts(40), DEFAULT_OPTIONS)), pipsAndMore);
  const declaredOnly = { ...DEFAULT_OPTIONS, mustDeclareNello: true };
  assert.deepEqual(kinds(contractChoices(TN51, pts(40), null, declaredOnly)), pipsAndMore);
  assert.deepEqual(kinds(contractChoices(TN51, pts(51), null, declaredOnly)), pipsAndMore);
});

test("3.2 the bid winner names the contract and leads the first trick", () => {
  const start = newTn51(11);
  const bidder = start.turn;
  const state = auction(start, pts(34));
  assert.equal(state.phase, "contract");
  assert.equal(state.turn, bidder);
  const played = must(state, bidder, { type: "contract", contract: SEVENS }).state;
  assert.equal(played.phase, "play");
  assert.equal(played.turn, bidder);
  assert.deepEqual(played.sittingOut, []);
});

test("3.1.1/3.4 a declared Nello skips trump: the bidder picks how doubles play and which opponent sits out with their team-mates", () => {
  const start = newTn51(12);
  const bidder = start.turn;
  const state = auction(start, marks(1, true));
  assert.equal(state.phase, "contract");
  const offered = legalActions(state, bidder);
  const opponents = opponentsOf(TN51, bidder);
  assert.deepEqual(
    offered,
    [NELLO, NELLO_DOUBLES].flatMap((contract) =>
      opponents.map((opponentOut) => ({ type: "contract", contract, opponentOut })),
    ),
  );
  const [chosen] = opponents;
  if (chosen === undefined) throw new Error("no opponents");
  const after = must(state, bidder, { type: "contract", contract: NELLO, opponentOut: chosen });
  const out = [...teamMatesOf(TN51, bidder), chosen].sort((a, b) => a - b);
  assert.deepEqual(after.state.sittingOut, out);
  assert.deepEqual(after.events.at(-1), { type: "contractSet", seat: bidder, contract: NELLO, sittingOut: out });
  assert.equal(after.state.turn, bidder, "the bidder leads");
});

test("3.1.1 a Nello needs an opponent to sit out, and never a team-mate", () => {
  const start = newTn51(13);
  const bidder = start.turn;
  const state = auction(start, marks(1, true));
  assert.equal(apply(state, bidder, { type: "contract", contract: NELLO }).ok, false, "no opponent named");
  const [mate] = teamMatesOf(TN51, bidder);
  const refused = apply(state, bidder, { type: "contract", contract: NELLO, opponentOut: mate });
  assert.equal(refused.ok, false, "a team-mate already sits out");
  assert.equal(apply(state, bidder, { type: "contract", contract: NELLO, opponentOut: bidder }).ok, false);
});

test("3.1.2 in Nello three seats play: the turn passes over the four sitting out, a trick is three tiles", () => {
  const hands = handsWith({ 0: ["10", "20", "30", "40", "50", "60"], 1: ["11", "22", "33", "44", "55", "66"] });
  const state = tn51Hand({ hands, bidder: 0, bid: marks(1, true), contract: NELLO, opponentOut: 3 });
  assert.deepEqual(state.sittingOut, [2, 3, 4]);
  const first = must(state, 0, { type: "play", tile: "10" });
  assert.equal(first.state.turn, 1);
  const second = must(first.state, 1, { type: "play", tile: "11" });
  assert.equal(second.state.turn, 5, "seats 2, 3 and 4 sit out");
  const [last] = legalActions(second.state, 5);
  if (last?.type !== "play") throw new Error("seat 5 has no tile to play");
  const third = must(second.state, 5, last);
  assert.ok(third.events.some((e) => e.type === "trickWon" && e.seat === 1));
  assert.equal(third.state.tricks.length, 1);
  for (const seat of [2, 3, 4] as const) assert.deepEqual(legalActions(third.state, seat), []);
});

test("5.4 Nello made: the bidder loses all six tricks, and the bidder's team gains the marks", () => {
  const hands = handsWith({
    0: ["10", "20", "30", "40", "50", "60"],
    1: ["11", "22", "33", "44", "55", "66"],
  });
  const state = tn51Hand({ hands, bidder: 0, bid: marks(1, true), contract: NELLO, opponentOut: 3 });
  const after = playUntilEnd(state, { 0: atSeat(hands, 0), 1: atSeat(hands, 1) });
  assert.equal(after.tricks.length, 6);
  assert.equal(after.result?.outcome, "nelloMade");
  assert.deepEqual(after.marks, [1, 0]);
  assert.equal(after.hands[3]?.length, 6, "the opponent sitting out never plays");
});

test("5.4 Nello caught: the hand ends the moment the bidder takes a trick, and the defenders gain the marks", () => {
  const hands = handsWith({ 0: ["77", "10", "20", "30", "40", "50"] });
  const state = tn51Hand({ hands, bidder: 0, bid: marks(2, true), contract: NELLO, opponentOut: 5 });
  const after = playUntilEnd(state, { 0: ["77"] });
  assert.equal(after.tricks.length, 1);
  assert.equal(after.result?.outcome, "nelloCaught");
  assert.deepEqual(after.marks, [0, 2], "the bid's own marks, 2");
});

test("4 a double-seven suit's double is its top tile: the trump double takes the 7 of its suit", () => {
  const threes: Contract = { kind: "pip", pip: 3 };
  const hands = handsWith({ 0: ["73", "10", "20", "40", "50", "60"], 1: ["33", "11", "21", "41", "51", "61"] });
  const state = tn51Hand({ hands, bidder: 0, bid: pts(34), contract: threes, options: { callForDouble: false } });
  const after = playUntil(state, { 0: ["73"], 1: ["33"] }, (s) => s.tricks.length === 1);
  assert.equal(after.tricks[0]?.winner, 1);
});

test("5.1/5.3 set at 51: once the bidder's team can't reach the bid the hand ends, and the defenders gain the marks", () => {
  const hands = handsWith({ 0: ["10", "20", "30", "40", "50", "60"], 1: ["11", "22", "33", "44", "55", "66"] });
  const state = tn51Hand({ hands, bidder: 0, bid: pts(51), contract: NO_TRUMP });
  const after = playUntilEnd(state, { 0: ["10"], 1: ["11"] });
  assert.equal(after.tricks.length, 1, "set by the first trick the bidder's team loses");
  assert.equal(after.result?.outcome, "set");
  assert.deepEqual(after.marks, [0, 1]);
  assert.equal(after.phase, "handOver");
});

test("5.5 lay-down: offered at the bidder's lead only when certain, and it takes all 51 points", () => {
  const hands = handsWith({ 0: ["77", "76", "75", "74", "73", "72"] });
  const state = tn51Hand({ hands, bidder: 0, bid: pts(51), contract: SEVENS });
  assert.ok(legalActions(state, 0).some((a) => a.type === "layDown"));
  const after = must(state, 0, { type: "layDown" });
  assert.equal(after.state.result?.outcome, "made");
  assert.deepEqual(after.state.result?.points, [51, 0]);
  const unsure = handsWith({ 0: ["76", "75", "74", "73", "72", "71"] });
  const open = tn51Hand({ hands: unsure, bidder: 0, bid: pts(51), contract: SEVENS });
  assert.ok(!legalActions(open, 0).some((a) => a.type === "layDown"), "the 7-7 is still out");
});

test("3.2 Call for the Double is offered after a trump lead other than the double", () => {
  const hands = handsWith({ 0: ["76", "75", "74", "73", "72", "71"] });
  const state = tn51Hand({ hands, bidder: 0, bid: pts(40), contract: SEVENS });
  const led = must(state, 0, { type: "play", tile: "76" }).state;
  assert.deepEqual(legalActions(led, 0), [
    { type: "callDouble", call: true },
    { type: "callDouble", call: false },
  ]);
});

test("5.6 the game ends when a team reaches marks to win", () => {
  const hands = handsWith({ 0: ["77", "76", "75", "74", "73", "72"] });
  const state = tn51Hand({ hands, bidder: 0, bid: pts(51), contract: SEVENS, marks: [6, 3] });
  const after = must(state, 0, { type: "layDown" });
  assert.equal(after.state.phase, "gameOver");
  assert.equal(after.state.winner, 0);
});

test("6 the settings are Texas 42's, parsed the same way", () => {
  for (const input of [undefined, { marksToWin: 3 }, { nelloDoubles: "bidderPicks" }, { marksToWin: 4 }, 7]) {
    assert.deepEqual(GAMES.tn51.parseOptions(input), parseOptions(input));
  }
});

test("a bid from the registry's view: Tennessee 51's bid card offers 34 and up", () => {
  const state = GAMES.tn51.newGame(DEFAULT_OPTIONS, testSeed(14)).state;
  const seatView = GAMES.tn51.view(state, state.turn);
  assert.deepEqual(seatView.legal[0], points(34));
  assert.equal(seatView.handCounts.length, 6);
});
