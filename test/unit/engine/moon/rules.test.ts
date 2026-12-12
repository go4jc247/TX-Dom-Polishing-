// Texas Moon, rule by rule as docs/RULES-MOON.md gives them (section numbers in the test names), with the decisions
// taken in docs/PLAN-TN51-MOON.md: the dealer's left bids first and the dealer last; a later shoot may go over an
// earlier one; the widow spot is face up to everyone after the swap; Call for the Double and Doubles Follow Me as in
// Texas 42; a tie for the top score at 21 or more plays another hand.

import { test } from "node:test";
import assert from "node:assert/strict";
import type { PerSeat, Seat } from "../../../../src/engine/seats.ts";
import { nextSeat, seatsOf } from "../../../../src/engine/seats.ts";
import type { Tile } from "../../../../src/engine/tiles.ts";
import { isDouble, low, MOON_SET } from "../../../../src/engine/tiles.ts";
import type { Contract } from "../../../../src/engine/core/contract.ts";
import { moonBidChoices, moonContractChoices } from "../../../../src/engine/moon/bidding.ts";
import { applyMoon, applyMoonHost } from "../../../../src/engine/moon/game.ts";
import { legalMoonActions } from "../../../../src/engine/moon/moves.ts";
import { gameWinner, handScores } from "../../../../src/engine/moon/play.ts";
import type { MoonEvent, MoonState } from "../../../../src/engine/moon/state.ts";
import { MOON_SEAT_RING } from "../../../../src/engine/moon/state.ts";
import { moonView } from "../../../../src/engine/moon/view.ts";
import { testSeed } from "../t42/fixtures.ts";
import type { MoonSetup } from "./fixtures.ts";
import { acceptedMoon, bid, inTurn, moonInPlay, must, newMoon, PASS, playOut, SHOOT, tricks } from "./fixtures.ts";

const SIXES: Contract = { kind: "pip", pip: 6 };
const FIVES: Contract = { kind: "pip", pip: 5 };
const OTHERS: readonly Tile[] = ["43", "42", "41", "33", "32", "31", "11"];

/** Seat 0 holds every six and the 2-1: it takes six tricks, and seat 1's 2-2 takes the last. */
const SIX_TRICKS: PerSeat<readonly Tile[]> = [
  ["66", "65", "64", "63", "62", "61", "21"],
  ["55", "54", "53", "52", "51", "44", "22"],
  OTHERS,
];

/** Seat 0 holds every six and the 5-5: every trick is theirs, a certain lay-down from the first lead. */
const ALL_SEVEN: PerSeat<readonly Tile[]> = [
  ["66", "65", "64", "63", "62", "61", "55"],
  ["54", "53", "52", "51", "44", "22", "21"],
  OTHERS,
];

function sixTricks(setup: Partial<MoonSetup> = {}): MoonState {
  return moonInPlay({ hands: SIX_TRICKS, widow: "00", bidder: 0, bid: tricks(4), contract: SIXES, ...setup });
}

function handEnded(events: readonly MoonEvent[]): Extract<MoonEvent, { type: "handEnded" }> {
  const ended = events.find((e) => e.type === "handEnded");
  if (ended?.type !== "handEnded") throw new Error("the hand did not end");
  return ended;
}

/** The auction from a new game: each seat in turn makes the next move; the state after it. */
function auction(n: number, moves: readonly (typeof PASS)[]): MoonState {
  return inTurn(newMoon(n), moves).state;
}

test("1.1 three players, each for themselves: every seat is its own side", () => {
  assert.equal(MOON_SEAT_RING.seats, 3);
  assert.deepEqual(seatsOf(MOON_SEAT_RING).map(MOON_SEAT_RING.sideOf), [0, 1, 2]);
});

test("1.3-1.4 the 22-tile set (no blanks but the double blank): 7 tiles to each seat, the 22nd is the widow", () => {
  assert.equal(MOON_SET.length, 22);
  assert.ok(MOON_SET.every((t) => low(t) !== 0 || isDouble(t)));
  for (let n = 0; n < 20; n++) {
    const state = newMoon(n);
    assert.deepEqual(
      state.hands.map((h) => h.length),
      [7, 7, 7],
    );
    assert.deepEqual([...state.hands.flat(), state.widow].sort(), [...MOON_SET].sort());
    assert.equal(state.widowShown, false);
  }
});

test("1.5 a hand is 7 tricks of 3 tiles, turn passing to the left", () => {
  const { state } = playOut(sixTricks());
  assert.equal(state.tricks.length, 7);
  for (const trick of state.tricks) {
    assert.equal(trick.plays.length, 3);
    const [first, ...rest] = trick.plays.map((p) => p.seat);
    if (first === undefined) throw new Error("an empty trick");
    let seat: Seat = first;
    for (const next of rest) {
      seat = nextSeat(MOON_SEAT_RING, seat);
      assert.equal(next, seat);
    }
  }
});

test("1.6 and open question 6: the first dealer is drawn from the seed, then the deal passes to the left", () => {
  const dealers = new Set(Array.from({ length: 30 }, (_, n) => newMoon(n).dealer));
  assert.deepEqual([...dealers].sort(), [0, 1, 2]);
  let state = auction(4, [PASS, PASS, PASS]);
  for (let hand = 0; hand < 4; hand++) {
    const before = state.dealer;
    const dealt = acceptedMoon(applyMoonHost(state, { type: "nextHand", seed: testSeed(50 + hand) }), "dealing");
    assert.equal(dealt.state.dealer, nextSeat(MOON_SEAT_RING, before));
    state = inTurn(dealt.state, [PASS, PASS, PASS]).state;
  }
});

test("1.7 there is no count: every trick is worth 1 point, the 5-5 and 6-4 included", () => {
  const { events } = playOut(sixTricks());
  const won = events.filter((e) => e.type === "trickWon");
  assert.equal(won.length, 7);
  assert.ok(won.every((e) => e.type === "trickWon" && e.points === 1));
});

test("2.1 and decision 1: one bid or pass each, the dealer's left first and the dealer last", () => {
  for (let n = 0; n < 6; n++) {
    const start = newMoon(n);
    const left = nextSeat(MOON_SEAT_RING, start.dealer);
    assert.equal(start.turn, left);
    const { state } = inTurn(start, [PASS, PASS, bid(tricks(4))]);
    assert.deepEqual(
      state.bids.map((b) => b.seat),
      [left, nextSeat(MOON_SEAT_RING, left), start.dealer],
    );
    assert.equal(state.phase, "widow", "the auction ends after three");
    assert.equal(state.turn, start.dealer, "the dealer won it");
  }
});

test("2.2 bids are tricks, 4 to 7, and each must beat the high bid", () => {
  assert.deepEqual(moonBidChoices(null), [tricks(4), tricks(5), tricks(6), tricks(7), SHOOT]);
  assert.deepEqual(moonBidChoices(tricks(5)), [tricks(6), tricks(7), SHOOT]);
  const state = inTurn(newMoon(2), [bid(tricks(5))]).state;
  for (const low of [3, 4, 5, 8]) {
    assert.equal(applyMoon(state, state.turn, bid(tricks(low))).ok, false, `${low} over 5`);
  }
  assert.ok(applyMoon(state, state.turn, bid(tricks(6))).ok);
});

test("2.3 Shoot the Moon is offered over any plain bid, beats a plain 7, and only a shoot or a pass follows a 7", () => {
  assert.deepEqual(moonBidChoices(tricks(7)), [SHOOT]);
  const after7 = inTurn(newMoon(3), [bid(tricks(7))]).state;
  assert.deepEqual(legalMoonActions(after7, after7.turn), [bid(SHOOT), PASS]);
});

test("2.3 a shoot ends the auction (John): nobody after the shooter bids, shoots or passes; the shooter sees the widow", () => {
  assert.deepEqual(moonBidChoices(SHOOT), []);
  for (const before of [[], [bid(tricks(5))], [PASS, bid(tricks(7))]]) {
    const { state } = inTurn(newMoon(5), [...before, bid(SHOOT)]);
    const shooter = state.bids.at(-1)?.seat;
    assert.equal(state.phase, "widow");
    assert.deepEqual(state.high, { seat: shooter, bid: SHOOT });
    assert.equal(state.turn, shooter);
    const others = MOON_SEAT_RING.seats;
    for (let seat = 0; seat < others; seat++)
      assert.equal(applyMoon(state, seat as 0, PASS).ok, false, "no pass after a shoot");
  }
});

/** The hand from a new game: the auction's moves, the widow kept, sixes named, then played out; its result. */
function handAfter(n: number, moves: readonly (typeof PASS)[]): Extract<MoonEvent, { type: "handEnded" }>["result"] {
  const named = inTurn(newMoon(n), [...moves, { type: "keep" }, { type: "contract", contract: SIXES }]).state;
  return handEnded(playOut(named).events).result;
}

test("9.1 a shoot belongs to the winning bid only: the hand is played and scored as the bid that won", () => {
  for (let n = 0; n < 10; n++) {
    const plain = handAfter(n, [bid(tricks(5)), PASS, bid(tricks(6))]);
    assert.deepEqual(plain.bid, tricks(6));
    assert.ok(
      plain.scored.every((s) => Math.abs(s) < 21),
      "no seat plays a shoot nobody won with",
    );
    const shot = handAfter(n, [bid(tricks(5)), bid(SHOOT)]);
    assert.deepEqual(shot.bid, SHOOT);
    assert.equal(Math.abs(shot.scored[shot.bidder] ?? 0), 21, "the shooter plays the shoot");
  }
  assert.deepEqual(handScores(tricks(6), 0, [6, 1, 0]).scored, [6, 1, 0]);
});

test("2.4 and 9.2 no Nello: no bid declares it, no contract names it, and naming one is refused", () => {
  for (const options of [{}, { mustDeclareNello: true }, { nelloDoubles: "bidderPicks" as const }]) {
    const state = inTurn(newMoon(7, options), [bid(tricks(7)), PASS, PASS, { type: "keep" }]).state;
    assert.equal(state.phase, "contract");
    assert.ok(legalMoonActions(state, state.turn).every((a) => a.type === "contract" && a.contract.kind !== "nello"));
    const nello = { type: "contract", contract: { kind: "nello", doublesOwnSuit: false } };
    assert.equal(applyMoon(state, state.turn, nello).ok, false);
  }
});

test("2.5 all pass: the hand is thrown in, nobody scores, and the next dealer deals", () => {
  const applied = inTurn(newMoon(8), [PASS, PASS, PASS]);
  assert.equal(applied.state.phase, "handOver");
  assert.ok(applied.events.some((e) => e.type === "thrownIn"));
  assert.deepEqual(applied.state.scores, [0, 0, 0]);
  assert.equal(applied.state.result, null);
  const dealt = acceptedMoon(applyMoonHost(applied.state, { type: "nextHand", seed: testSeed(9) }), "dealing");
  assert.equal(dealt.state.handNo, 2);
});

test("3.1 the widow lies face down while bidding: no seat's view holds it", () => {
  let state = newMoon(10);
  for (const move of [bid(tricks(4)), bid(tricks(5)), PASS]) {
    for (const seat of seatsOf(MOON_SEAT_RING)) {
      const seen = moonView(state, seat);
      assert.equal(seen.widow, null);
      assert.ok(!JSON.stringify(seen).includes(`"${state.widow}"`), `seat ${seat} must not see the widow`);
    }
    state = must(state, state.turn, move).state;
  }
});

test("3.2 the bid winner sees the widow, alone, and may swap any one tile of the hand for it, or keep the hand", () => {
  const state = inTurn(newMoon(11), [bid(tricks(4)), bid(tricks(5)), PASS]).state;
  const bidder = state.turn;
  assert.equal(state.phase, "widow");
  assert.equal(moonView(state, bidder).widow, state.widow);
  for (const seat of seatsOf(MOON_SEAT_RING).filter((s) => s !== bidder)) {
    assert.equal(moonView(state, seat).widow, null);
    assert.deepEqual(legalMoonActions(state, seat), []);
  }
  const hand = state.hands[bidder] ?? [];
  assert.deepEqual(legalMoonActions(state, bidder), [
    ...hand.map((tile) => ({ type: "swap", tile })),
    { type: "keep" },
  ]);
  assert.equal(applyMoon(state, bidder, { type: "swap", tile: state.widow }).ok, false, "the widow isn't in the hand");
  const [given] = hand;
  if (given === undefined) throw new Error("an empty hand");
  const swapped = must(state, bidder, { type: "swap", tile: given }).state;
  assert.equal(swapped.hands[bidder]?.length, 7);
  assert.ok(swapped.hands[bidder]?.includes(state.widow));
  assert.equal(swapped.widow, given);
});

test("3.3 and decision 4: the tile left in the widow spot is then face up to everyone, and out of play", () => {
  const state = inTurn(newMoon(12), [bid(tricks(4)), PASS, PASS]).state;
  const bidder = state.turn;
  const [given] = state.hands[bidder] ?? [];
  if (given === undefined) throw new Error("an empty hand");
  const applied = must(state, bidder, { type: "swap", tile: given });
  assert.deepEqual(applied.events, [{ type: "widowShown", seat: bidder, swapped: true, shown: given }]);
  assert.ok(!JSON.stringify(applied.events).includes(`"${state.widow}"`), "the tile taken stays hidden");
  for (const seat of seatsOf(MOON_SEAT_RING)) assert.equal(moonView(applied.state, seat).widow, given);
  const kept = must(state, bidder, { type: "keep" });
  assert.deepEqual(kept.events, [{ type: "widowShown", seat: bidder, swapped: false, shown: state.widow }]);
  for (const seat of seatsOf(MOON_SEAT_RING)) assert.equal(moonView(kept.state, seat).widow, state.widow);
  const played = playOut(must(kept.state, bidder, { type: "contract", contract: SIXES }).state);
  const tiles = played.state.tricks.flatMap((t) => t.plays.map((p) => p.tile));
  assert.ok(!tiles.includes(state.widow), "the widow tile is never played");
  assert.equal(tiles.length, 21);
});

test("3.4 and 4.5 after the widow the bid winner names trump, then leads the first trick", () => {
  const state = inTurn(newMoon(13), [PASS, bid(tricks(6)), PASS, { type: "keep" }]).state;
  const bidder = state.high?.seat;
  assert.equal(state.phase, "contract");
  assert.equal(state.turn, bidder);
  const named = must(state, state.turn, { type: "contract", contract: FIVES });
  assert.deepEqual(named.events, [{ type: "contractSet", seat: bidder, contract: FIVES }]);
  assert.equal(named.state.phase, "play");
  assert.equal(named.state.turn, bidder);
});

test("4.1 and decision 5: trump is a pip 0 to 6, doubles with the table's Doubles Follow Me, or no trump", () => {
  const pips: Contract[] = [0, 1, 2, 3, 4, 5, 6].map((pip) => ({ kind: "pip", pip }) as Contract);
  const noTrump: Contract = { kind: "noTrump" };
  const doubles = (followMe: boolean): Contract => ({ kind: "doubles", followMe });
  const choices = (doublesFollowMe: "on" | "off" | "bidderPicks"): Contract[] =>
    moonContractChoices({ ...newMoon(1).options, doublesFollowMe });
  assert.deepEqual(choices("on"), [...pips, doubles(true), noTrump]);
  assert.deepEqual(choices("off"), [...pips, doubles(false), noTrump]);
  assert.deepEqual(choices("bidderPicks"), [...pips, doubles(true), doubles(false), noTrump]);
  assert.equal(newMoon(1).options.doublesFollowMe, "on", "the same default as Texas 42");
});

test("4.1 with the blanks gone, blank trump is the double blank alone", () => {
  const hands: PerSeat<readonly Tile[]> = [
    ["11", "21", "31", "41", "51", "61", "00"],
    ["66", "65", "64", "63", "62", "55", "54"],
    ["53", "52", "44", "43", "42", "33", "32"],
  ];
  const state = moonInPlay({ hands, widow: "22", bidder: 0, bid: tricks(4), contract: { kind: "pip", pip: 0 } });
  const led = must(state, 0, { type: "play", tile: "00" }).state;
  assert.deepEqual(legalMoonActions(led, 1).length, 7, "nobody else holds a blank, so anything may be played");
});

test("4.3 and decision 5: Call for the Double is offered in Moon, and forces the trump double out", () => {
  const hands: PerSeat<readonly Tile[]> = [
    ["54", "53", "66", "65", "64", "63", "62"],
    ["55", "61", "52", "51", "44", "22", "21"],
    OTHERS,
  ];
  const state = moonInPlay({ hands, widow: "00", bidder: 0, bid: tricks(4), contract: FIVES });
  const led = must(state, 0, { type: "play", tile: "54" }).state;
  assert.equal(led.callPending, true);
  assert.deepEqual(legalMoonActions(led, 0), [
    { type: "callDouble", call: true },
    { type: "callDouble", call: false },
  ]);
  const called = must(led, 0, { type: "callDouble", call: true }).state;
  assert.deepEqual(legalMoonActions(called, 1), [{ type: "play", tile: "55" }]);
  const off = moonInPlay({
    hands,
    widow: "00",
    bidder: 0,
    bid: tricks(4),
    contract: FIVES,
    options: { callForDouble: false },
  });
  assert.equal(must(off, 0, { type: "play", tile: "54" }).state.callPending, false, "not with the option off");
});

test("4.4 and decision 5: Doubles Follow Me applies when doubles are trump", () => {
  const hands: PerSeat<readonly Tile[]> = [
    ["66", "55", "44", "33", "22", "11", "00"],
    ["65", "64", "54", "53", "52", "51", "43"],
    ["63", "62", "61", "42", "41", "32", "31"],
  ];
  const setup = { hands, widow: "21" as Tile, bidder: 0 as Seat, bid: tricks(4) };
  const follow = must(moonInPlay({ ...setup, contract: { kind: "doubles", followMe: true } }), 0, {
    type: "play",
    tile: "66",
  }).state;
  assert.deepEqual(legalMoonActions(follow, 1), [
    { type: "play", tile: "65" },
    { type: "play", tile: "64" },
  ]);
  const free = must(moonInPlay({ ...setup, contract: { kind: "doubles", followMe: false } }), 0, {
    type: "play",
    tile: "66",
  }).state;
  assert.equal(legalMoonActions(free, 1).length, 7);
});

test("5 play follows suit as in Texas 42: a follower must play the led suit when they can", () => {
  const state = sixTricks();
  const led = must(state, 0, { type: "play", tile: "21" }).state;
  assert.deepEqual(legalMoonActions(led, 1), [
    { type: "play", tile: "52" },
    { type: "play", tile: "22" },
  ]);
});

test("6.1 all 7 tricks are always played, even once the bid is made", () => {
  let state = sixTricks();
  while (state.tricks.length < 4) {
    const play = legalMoonActions(state, state.turn).find((a) => a.type === "play");
    if (play === undefined) throw new Error(`seat ${state.turn} has no tile to play`);
    state = must(state, state.turn, play).state;
  }
  assert.equal(state.tricks.filter((t) => t.winner === 0).length, 4, "the bid of 4 is made");
  assert.equal(state.phase, "play", "but the hand goes on");
  const { state: ended } = playOut(state);
  assert.equal(ended.tricks.length, 7);
});

test("6.2 bid made: the bidder scores the bid, not their tricks; each other player scores their own tricks", () => {
  const ended = handEnded(playOut(sixTricks({ bid: tricks(4) })).events);
  assert.deepEqual(ended.result.tricks, [6, 1, 0]);
  assert.deepEqual(ended.result.scored, [4, 1, 0]);
  assert.equal(ended.result.made, true);
});

test("6.2 bid set: the bidder loses the bid, each other player scores only their tricks (John)", () => {
  const ended = handEnded(playOut(sixTricks({ bid: tricks(7) })).events);
  assert.deepEqual(ended.result.scored, [-7, 1, 0]);
  assert.equal(ended.result.made, false);
});

test("6.2 shoot made: the bidder scores 21; shoot failed: -21, and the others score their tricks", () => {
  const made = handEnded(
    playOut(moonInPlay({ hands: ALL_SEVEN, widow: "00", bidder: 0, bid: SHOOT, contract: SIXES })).events,
  );
  assert.deepEqual(made.result.scored, [21, 0, 0]);
  const failed = handEnded(playOut(sixTricks({ bid: SHOOT })).events);
  assert.deepEqual(failed.result.scored, [-21, 1, 0]);
});

test("6.3 scores can go below zero", () => {
  const { state } = playOut(sixTricks({ bid: SHOOT, scores: [3, 0, 0] }));
  assert.deepEqual(state.scores, [-18, 1, 0]);
});

test("6.4 the game ends after the first hand that leaves someone with 21 or more; the top score wins", () => {
  const applied = playOut(sixTricks({ bid: tricks(4), scores: [19, 20, 0] }));
  assert.equal(applied.state.phase, "gameOver");
  assert.equal(applied.state.winner, 0, "23 beats 21");
  assert.deepEqual(applied.events.at(-1), { type: "gameEnded", winner: 0, scores: [23, 21, 0] });
  const short = playOut(sixTricks({ bid: tricks(4), scores: [10, 10, 10] }));
  assert.equal(short.state.phase, "handOver", "nobody has 21 yet");
});

test("6.4 and decision 6: a tie for the top score at 21 or more plays another hand", () => {
  const { state } = playOut(sixTricks({ bid: tricks(4), scores: [17, 20, 0] }));
  assert.deepEqual(state.scores, [21, 21, 0]);
  assert.equal(state.phase, "handOver");
  assert.equal(state.winner, null);
  const dealt = applyMoonHost(state, { type: "nextHand", seed: testSeed(3) });
  assert.ok(dealt.ok, "the next hand is dealt");
  assert.equal(gameWinner([21, 21, 30]), 2);
  assert.equal(gameWinner([25, 25, 3]), null);
  assert.equal(gameWinner([20, 20, 19]), null);
});

test("6.5 lay-down: offered to the bidder at their lead when certain; the bidder then takes every remaining trick", () => {
  const state = moonInPlay({ hands: ALL_SEVEN, widow: "00", bidder: 0, bid: tricks(5), contract: SIXES });
  const offered = legalMoonActions(state, 0).find((a) => a.type === "layDown");
  assert.ok(offered !== undefined && "claim" in offered && offered.claim?.kind === "sweep", "it says why: a sweep");
  const applied = must(state, 0, { type: "layDown" });
  const claim = offered.claim;
  assert.deepEqual(applied.events[0], { type: "laidDown", seat: 0, hand: ALL_SEVEN[0], claim });
  const ended = handEnded(applied.events);
  assert.equal(ended.result.laidDown, 0);
  assert.deepEqual(ended.result.claim, claim, "the hand's result keeps why, to ask after the hand or game ends (John)");
  assert.deepEqual(ended.result.tricks, [7, 0, 0]);
  assert.deepEqual(ended.result.scored, [5, 0, 0]);
  assert.ok(!legalMoonActions(sixTricks(), 0).some((a) => a.type === "layDown"), "the 2-1 can lose to the 2-2");
});

test("6.5 the face-up widow tile counts as out of play when judging a lay-down", () => {
  const hands = (holder: Tile): PerSeat<readonly Tile[]> => [
    ["66", "65", "64", "63", "62", "61", "54"],
    ["53", "52", "51", "44", "22", "21", holder],
    OTHERS,
  ];
  const shown = moonInPlay({ hands: hands("00"), widow: "55", bidder: 0, bid: tricks(4), contract: SIXES });
  assert.ok(
    legalMoonActions(shown, 0).some((a) => a.type === "layDown"),
    "the 5-5 is face up, so the 5-4 is top",
  );
  const hidden = moonInPlay({ hands: hands("55"), widow: "00", bidder: 0, bid: tricks(4), contract: SIXES });
  assert.ok(!legalMoonActions(hidden, 0).some((a) => a.type === "layDown"), "the 5-5 is in a hand");
});
