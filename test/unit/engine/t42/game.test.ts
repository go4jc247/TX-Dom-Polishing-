import { test } from "node:test";
import assert from "node:assert/strict";
import type { PerSeat, Seat } from "../../../../src/engine/seats.ts";
import { atSeat } from "../../../../src/engine/seats.ts";
import { partnerOf, seatAfter } from "../../../../src/engine/t42/table.ts";
import type { Tile } from "../../../../src/engine/tiles.ts";
import { DOUBLE_SIX } from "../../../../src/engine/tiles.ts";
import { apply, applyHost, newGame } from "../../../../src/engine/t42/game.ts";
import { T42 } from "../../../../src/engine/t42/ruleset.ts";
import { DEFAULT_OPTIONS } from "../../../../src/engine/t42/options.ts";
import type { Action, GameState } from "../../../../src/engine/t42/state.ts";
import { legalActions } from "../../../../src/engine/t42/moves.ts";
import { layDownClaim } from "../../../../src/engine/t42/play.ts";
import type { Contract } from "../../../../src/engine/core/contract.ts";
import { view } from "../../../../src/engine/t42/view.ts";
import { accepted, inPlay, must, pass, playAll, points, testSeed } from "./fixtures.ts";

// Seat 0 holds the top sixes and fives; the rest are spread so every follow rule shows up.
const HANDS: PerSeat<readonly Tile[]> = [
  ["66", "65", "64", "63", "62", "55", "54"],
  ["61", "60", "53", "52", "51", "50", "44"],
  ["43", "42", "41", "40", "33", "32", "31"],
  ["30", "22", "21", "20", "11", "10", "00"],
];
const SIXES = { kind: "pip", pip: 6 } as const;
const BID_30 = { points: 30, marks: 1, nello: false };
/** A table that fixes Nello to Regular, as every table did before R-033. */
const REGULAR_NELLO = { ...DEFAULT_OPTIONS, nelloDoubles: "regular" } as const;

function bidRound(state: GameState, actions: Parameters<typeof must>[2][]): GameState {
  return actions.reduce((s, action) => must(s, s.turn, action).state, state);
}

test("a new game deals seven different tiles to each seat; the dealer's left bids first", () => {
  const { state, events } = newGame(T42, DEFAULT_OPTIONS, testSeed(7));
  assert.deepEqual([...state.hands.flat()].sort(), [...DOUBLE_SIX].sort());
  assert.ok(state.hands.every((h) => h.length === 7));
  assert.equal(state.phase, "bidding");
  assert.equal(state.turn, seatAfter(state.dealer));
  assert.deepEqual(events, [{ type: "dealt", handNo: 1, dealer: state.dealer }]);
});

test("the same seed gives the same game, and the first dealer varies with the seed", () => {
  assert.deepEqual(newGame(T42, DEFAULT_OPTIONS, testSeed(9)), newGame(T42, DEFAULT_OPTIONS, testSeed(9)));
  const dealers = new Set(
    Array.from({ length: 20 }, (_, seed) => newGame(T42, DEFAULT_OPTIONS, testSeed(seed)).state.dealer),
  );
  assert.ok(dealers.size > 1);
});

test("every word of the 128-bit seed changes the deal", () => {
  const hands = (seed: readonly [number, number, number, number]): GameState["hands"] =>
    newGame(T42, DEFAULT_OPTIONS, seed).state.hands;
  const base = hands([1, 1, 1, 1]);
  for (const changed of [
    [2, 1, 1, 1],
    [1, 2, 1, 1],
    [1, 1, 2, 1],
    [1, 1, 1, 2],
  ] as const) {
    assert.notDeepEqual(hands(changed), base, `seed ${changed.join(",")}`);
  }
});

test("a fixed seed always deals the same hands, so saved games replay", () => {
  const { state } = newGame(T42, DEFAULT_OPTIONS, [0x12345678, 0x9abcdef0, 0x0fedcba9, 0x87654321]);
  assert.equal(state.dealer, 1);
  assert.deepEqual(state.hands, [
    ["64", "60", "54", "50", "43", "21", "11"],
    ["62", "44", "42", "41", "32", "31", "30"],
    ["61", "53", "52", "33", "20", "10", "00"],
    ["66", "65", "63", "55", "51", "40", "22"],
  ]);
});

test("a seed that isn't four 32-bit words is refused", () => {
  const over = must(inPlay({ hands: HANDS, bidder: 0, bid: BID_30, contract: SIXES }), 0, { type: "layDown" }).state;
  const bad = [
    [0.5, 0.25, 0.1, 0.9],
    [1, 2, 3],
    [1, 2, 3, -1],
    [1, 2, 3, 2 ** 32],
    [1, 2, 3, Number.NaN],
  ];
  for (const seed of bad) {
    const asSeed = seed as unknown as readonly [number, number, number, number];
    const dealt = applyHost(over, { type: "nextHand", seed: asSeed });
    assert.deepEqual(dealt.ok ? null : dealt.code, "illegal", JSON.stringify(seed));
    assert.throws(() => newGame(T42, DEFAULT_OPTIONS, asSeed), RangeError);
  }
});

test("moves out of turn or out of phase are refused", () => {
  const { state } = newGame(T42, DEFAULT_OPTIONS, testSeed(3));
  const other = seatAfter(state.turn);
  assert.equal(apply(state, other, pass).ok, false);
  const play = apply(state, state.turn, { type: "play", tile: atSeat(state.hands, state.turn)[0] ?? "00" });
  assert.deepEqual(play.ok ? null : play.code, "wrongPhase");
  const low = apply(state, state.turn, { type: "bid", bid: { points: 29, marks: 1, nello: false } });
  assert.deepEqual(low.ok ? null : low.code, "illegal");
});

test("when everyone passes the hand is thrown in and the table deals the next from a new seed", () => {
  const start = newGame(T42, DEFAULT_OPTIONS, testSeed(4)).state;
  let applied = must(start, start.turn, pass);
  for (let i = 0; i < 3; i++) applied = must(applied.state, applied.state.turn, pass);
  assert.deepEqual(applied.events.at(-1), { type: "thrownIn" });
  assert.equal(applied.state.phase, "handOver");
  assert.equal(applied.state.result, null);
  assert.deepEqual(applied.state.marks, [0, 0]);
  const next = accepted(applyHost(applied.state, { type: "nextHand", seed: testSeed(40) })).state;
  assert.equal(next.handNo, 2);
  assert.equal(next.dealer, seatAfter(start.dealer));
  assert.equal(next.phase, "bidding");
});

test("each deal comes from the seed the table gives it", () => {
  const over = must(inPlay({ hands: HANDS, bidder: 0, bid: BID_30, contract: SIXES }), 0, { type: "layDown" }).state;
  const deal = (n: number): GameState => accepted(applyHost(over, { type: "nextHand", seed: testSeed(n) })).state;
  assert.deepEqual(deal(1).hands, deal(1).hands);
  assert.notDeepEqual(deal(1).hands, deal(2).hands);
});

test("anything that isn't a move is refused, never thrown on", () => {
  const { state } = newGame(T42, DEFAULT_OPTIONS, testSeed(3));
  for (const junk of [null, undefined, "pass", 42, [], {}, { type: "toString" }, { type: "__proto__" }]) {
    const result = apply(state, state.turn, junk);
    assert.deepEqual(result.ok ? null : result.code, "illegal", JSON.stringify(junk));
  }
});

test("the auction's winner names a contract allowed for the bid, then leads", () => {
  const start = newGame(T42, DEFAULT_OPTIONS, testSeed(5)).state;
  const bidder = start.turn;
  const named = bidRound(start, [points(30), pass, pass, pass]);
  assert.equal(named.phase, "contract");
  assert.equal(named.turn, bidder);
  const nello: Action = { type: "contract", contract: { kind: "nello", doublesOwnSuit: false } };
  // John, 2026-12-07: a 30 (any points bid below 42) can't turn into a Nello; a 42 can
  assert.equal(apply(named, bidder, nello).ok, false);
  assert.equal(apply(bidRound(start, [points(42), pass, pass, pass]), bidder, nello).ok, true);
  const declaredOnly = newGame(T42, { ...DEFAULT_OPTIONS, mustDeclareNello: true }, testSeed(5)).state;
  assert.equal(apply(bidRound(declaredOnly, [points(42), pass, pass, pass]), bidder, nello).ok, false);
  const sixes = must(named, bidder, { type: "contract", contract: SIXES });
  assert.equal(sixes.state.phase, "play");
  assert.equal(sixes.state.turn, bidder);
});

test("a declared Nello goes straight to play with the bidder's partner sitting out, where the table fixes the doubles", () => {
  const start = newGame(T42, REGULAR_NELLO, testSeed(6)).state;
  const bidder = start.turn;
  const state = bidRound(start, [{ type: "bid", bid: { points: 42, marks: 1, nello: true } }, pass, pass, pass]);
  assert.equal(state.phase, "play");
  assert.deepEqual(state.contract, { kind: "nello", doublesOwnSuit: false });
  assert.deepEqual(state.sittingOut, [partnerOf(bidder)]);
});

test("by default the winner of a declared Nello declares Regular or Doubles catch doubles, and every seat sees it", () => {
  const start = newGame(T42, DEFAULT_OPTIONS, testSeed(6)).state;
  const bidder = start.turn;
  const won = bidRound(start, [{ type: "bid", bid: { points: 42, marks: 1, nello: true } }, pass, pass, pass]);
  assert.equal(won.phase, "contract");
  const offered = view(won, bidder).legal.flatMap((a) => (a.type === "contract" ? [a.contract] : []));
  assert.deepEqual(offered, [
    { kind: "nello", doublesOwnSuit: false },
    { kind: "nello", doublesOwnSuit: true },
  ]);
  const declared = must(won, bidder, {
    type: "contract",
    contract: { kind: "nello", doublesOwnSuit: true },
  });
  assert.equal(declared.state.phase, "play");
  assert.deepEqual(declared.state.sittingOut, [partnerOf(bidder)]);
  for (const seat of [0, 1, 2, 3] as const) {
    assert.deepEqual(view(declared.state, seat).contract, {
      kind: "nello",
      doublesOwnSuit: true,
    });
  }
});

test("Nello skips the partner and ends the moment the bidder takes a trick", () => {
  const nello = { kind: "nello", doublesOwnSuit: false } as const;
  const state = inPlay({ hands: HANDS, bidder: 0, bid: { points: 42, marks: 1, nello: true }, contract: nello });
  const first = must(state, 0, { type: "play", tile: "54" });
  assert.equal(first.state.turn, 1);
  const second = must(first.state, 1, { type: "play", tile: "50" });
  assert.equal(second.state.turn, 3);
  const end = must(second.state, 3, { type: "play", tile: "00" });
  assert.equal(end.state.result?.outcome, "nelloCaught");
  assert.deepEqual(end.state.marks, [0, 1]);
});

test("a 1-mark Nello is worth 1 mark (so is one saved with a point number, before R-046), a 2-mark Nello 2", () => {
  const nello = { kind: "nello", doublesOwnSuit: false } as const;
  const start = newGame(T42, REGULAR_NELLO, testSeed(6)).state;
  const low = bidRound(start, [{ type: "bid", bid: { points: 42, marks: 1, nello: true } }, pass, pass, pass]);
  assert.equal(low.phase, "play");
  assert.deepEqual(low.contract, nello);
  for (const [bid, worth] of [
    [{ points: 42, marks: 1, nello: true }, 1],
    [{ points: 30, marks: 1, nello: true }, 1],
    [{ points: 42, marks: 2, nello: true }, 2],
  ] as const) {
    const state = inPlay({ hands: HANDS, bidder: 0, bid, contract: nello });
    const end = playAll(state, ["54", "50", "00"]);
    assert.equal(end.state.result?.outcome, "nelloCaught");
    assert.deepEqual(end.state.marks, [0, worth]);
  }
});

test("Call for the Double: the bidder decides, then the double's holder must play it", () => {
  const hands: PerSeat<readonly Tile[]> = [
    ["44", "65", "64", "63", "62", "55", "54"],
    ["66", "61", "60", "53", "52", "51", "50"],
    atSeat(HANDS, 2),
    atSeat(HANDS, 3),
  ];
  const led = must(inPlay({ hands, bidder: 0, bid: BID_30, contract: SIXES }), 0, { type: "play", tile: "64" });
  assert.equal(led.state.callPending, true);
  assert.deepEqual(legalActions(led.state, 0), [
    { type: "callDouble", call: true },
    { type: "callDouble", call: false },
  ]);
  assert.equal(apply(led.state, 0, { type: "play", tile: "63" }).ok, false);
  const called = must(led.state, 0, { type: "callDouble", call: true });
  assert.deepEqual(legalActions(called.state, 1), [{ type: "play", tile: "66" }]);
  const notCalled = must(led.state, 0, { type: "callDouble", call: false });
  assert.equal(legalActions(notCalled.state, 1).length, 3);
});

test("Call for the Double never shows who holds the double", () => {
  const leadWith = (bidderHolds: boolean): ReturnType<typeof must> => {
    const [mine, theirs]: [Tile, Tile] = bidderHolds ? ["66", "44"] : ["44", "66"];
    const hands: PerSeat<readonly Tile[]> = [
      [mine, "65", "64", "63", "62", "55", "54"],
      [theirs, "61", "60", "53", "52", "51", "50"],
      atSeat(HANDS, 2),
      atSeat(HANDS, 3),
    ];
    return must(inPlay({ hands, bidder: 0, bid: BID_30, contract: SIXES }), 0, { type: "play", tile: "64" });
  };
  const holds = leadWith(true);
  const doesNot = leadWith(false);
  assert.deepEqual(holds.events, doesNot.events);
  for (const seat of [2, 3] as const) assert.deepEqual(view(holds.state, seat), view(doesNot.state, seat));
  assert.deepEqual(legalActions(holds.state, 0), legalActions(doesNot.state, 0));
});

test("the hand ends as soon as the bid is made, scoring the bid's marks", () => {
  const state = inPlay({ hands: HANDS, bidder: 0, bid: BID_30, contract: SIXES });
  const end = playAll(state, ["55", "50", "41", "30", "64", "61", "43", "20"]);
  assert.equal(end.state.phase, "handOver");
  assert.deepEqual(end.state.points, [32, 0]);
  assert.equal(end.state.result?.outcome, "made");
  assert.deepEqual(end.state.marks, [1, 0]);
  assert.equal(end.state.result?.unplayed[0]?.length, 5);
});

test("the hand ends as soon as the bid can't be made, giving the marks to the other team", () => {
  const state = inPlay({
    hands: HANDS,
    bidder: 1,
    bid: { points: 42, marks: 1, nello: false },
    contract: { kind: "noTrump" },
  });
  const end = playAll(state, ["50", "31", "00", "55"]);
  assert.equal(end.state.result?.outcome, "set");
  assert.equal(end.state.result?.team, 0);
  assert.deepEqual(end.state.marks, [1, 0]);
});

test("a certain lay-down takes every remaining trick and all the count", () => {
  const state = inPlay({ hands: HANDS, bidder: 0, bid: BID_30, contract: SIXES });
  assert.ok(legalActions(state, 0).some((a) => a.type === "layDown"));
  const end = must(state, 0, { type: "layDown" });
  assert.deepEqual(end.state.points, [42, 0]);
  assert.equal(end.state.result?.laidDown, 0);
});

test("a defender holding every trump lays down out of turn, takes every trick and sets the bid (R-068)", () => {
  const hands: PerSeat<readonly Tile[]> = [
    ["66", "65", "64", "63", "62", "61", "55"],
    ["00", "10", "20", "30", "40", "50", "60"],
    ["54", "53", "52", "51", "44", "43", "42"],
    ["41", "33", "32", "31", "22", "21", "11"],
  ];
  const state = inPlay({ hands, bidder: 0, bid: BID_30, contract: { kind: "pip", pip: 0 } });
  const keys: Tile[] = ["00", "60", "50", "40", "30", "20", "10"];
  const legal = legalActions(state, 1);
  assert.equal(legal.length, 1);
  const [only] = legal;
  assert.ok(only?.type === "layDown" && only.claim?.kind === "sweep");
  assert.deepEqual(only.claim.keys, keys);
  assert.ok(
    only.claim.answers?.every((a) => keys.includes(a.tile)),
    "whatever is led, one of its blanks takes it",
  );
  assert.deepEqual(legalActions(state, 2), []);
  const end = must(state, 1, { type: "layDown" });
  assert.deepEqual(end.state.points, [0, 42]);
  assert.equal(end.state.result?.outcome, "set");
  assert.equal(end.state.result?.team, 1);
  assert.equal(end.state.result?.laidDown, 1);
  assert.deepEqual(end.state.marks, [0, 1]);
});

test("reaching the marks to win ends the game; nothing more can be played", () => {
  const state = inPlay({ hands: HANDS, bidder: 0, bid: BID_30, contract: SIXES, marks: [6, 3] });
  const end = must(state, 0, { type: "layDown" });
  assert.equal(end.state.phase, "gameOver");
  assert.equal(end.state.winner, 0);
  assert.deepEqual(end.events.at(-1), { type: "gameEnded", winner: 0, marks: [7, 3] });
  assert.equal(applyHost(end.state, { type: "nextHand", seed: testSeed(1) }).ok, false);
  assert.deepEqual(legalActions(end.state, end.state.turn), []);
});

test("the table deals the next hand only after a hand is over, keeping the marks", () => {
  const state = inPlay({ hands: HANDS, bidder: 0, bid: BID_30, contract: SIXES });
  assert.equal(applyHost(state, { type: "nextHand", seed: testSeed(1) }).ok, false);
  const over = must(state, 0, { type: "layDown" }).state;
  const next = accepted(applyHost(over, { type: "nextHand", seed: testSeed(1) }));
  assert.equal(next.state.dealer, seatAfter(over.dealer));
  assert.equal(next.state.handNo, over.handNo + 1);
  assert.deepEqual(next.state.marks, [1, 0]);
  assert.equal(next.state.result, null);
});

// John, 2026-12-07: a trump no hidden tile outranks wins whatever trick it is played to, so its points are sure; when
// they decide the bid, its holder may lay down, naming the tiles the claim rests on.
const FOURS: Contract = { kind: "pip", pip: 4 };
const SURE_HANDS: Tile[][] = [
  ["00", "10", "20", "30", "50", "60", "11"],
  ["54", "41", "42", "43", "22", "33", "55"],
  ["21", "31", "32", "51", "52", "53", "61"],
  ["44", "64", "62", "63", "65", "66", "40"],
];
const bidOf = (points: number): { points: number; marks: number; nello: boolean } => ({
  points,
  marks: 1,
  nello: false,
});

test("an opponent sure to take enough points with trumps nobody can beat lays down and sets the bid (John)", () => {
  const state = inPlay({ hands: SURE_HANDS, bidder: 0, bid: bidOf(32), contract: FOURS });
  // the 4-4 and 6-4, the two highest fours, take two tricks: 1 + 1 + 10 points, and the 32 needs the others under 11
  assert.deepEqual(layDownClaim(state, 3), { kind: "sure", keys: ["44", "64"], points: 12, before: 0, outcome: "set" });
  const ended = must(state, 3, { type: "layDown" }).state;
  assert.equal(ended.result?.outcome, "set");
  assert.equal(ended.result?.laidDown, 3);
});

test("a sure trick that isn't enough, or a trump someone may still beat, is no lay-down (John)", () => {
  // a 30 needs the others over 12: the 4-4 and 6-4 make only 12
  assert.equal(layDownClaim(inPlay({ hands: SURE_HANDS, bidder: 0, bid: bidOf(30), contract: FOURS }), 3), null);
  // without the 4-4, the 6-4 may be beaten
  const hands = SURE_HANDS.map((h) => h.map((t) => (t === "44" ? "41" : t === "41" ? "44" : t)));
  assert.equal(layDownClaim(inPlay({ hands, bidder: 0, bid: bidOf(32), contract: FOURS }), 3), null);
});

test("the bidder's side sure to reach the bid with trumps nobody can beat lays down and makes it (John)", () => {
  const start = inPlay({ hands: SURE_HANDS, bidder: 3, bid: bidOf(30), contract: FOURS });
  const state: GameState = { ...start, points: [0, 20] };
  assert.deepEqual(layDownClaim(state, 3), {
    kind: "sure",
    keys: ["44", "64"],
    points: 12,
    before: 20,
    outcome: "made",
  });
});

test("a tile sure to take the trick on the table counts with the trumps nobody can beat (John)", () => {
  // fives are trump and the 84 needs every trick: after the 3-1, 3-2 and 3-0, the last seat's double three takes the
  // trick (with the 3-2's five count on it), and its double five trump, the top one, is sure of another
  const hands: Tile[][] = [
    ["31", "50", "51", "52", "53", "54", "65"],
    ["32", "00", "10", "11", "20", "21", "22"],
    ["30", "40", "41", "42", "43", "44", "60"],
    ["33", "55", "61", "62", "63", "64", "66"],
  ];
  let state = inPlay({ hands, bidder: 0, bid: bidOf84(), contract: { kind: "pip", pip: 5 } });
  state = must(state, 0, { type: "play", tile: "31" }).state;
  state = must(state, 1, { type: "play", tile: "32" }).state;
  state = must(state, 2, { type: "play", tile: "30" }).state;
  assert.deepEqual(layDownClaim(state, 3), {
    kind: "sure",
    keys: ["33", "55"],
    wins: "33",
    led: 3,
    counted: ["32"],
    points: 17,
    before: 0,
    outcome: "set",
  });
  assert.equal(must(state, 3, { type: "layDown" }).state.result?.outcome, "set");
});

test("more trumps than anyone else can hold set an 84: one of them wins a trick (John)", () => {
  const hands: Tile[][] = [
    ["44", "54", "64", "00", "10", "11", "20"],
    ["40", "41", "42", "43", "21", "22", "30"],
    ["31", "32", "33", "50", "51", "52", "53"],
    ["55", "60", "61", "62", "63", "65", "66"],
  ];
  const state = inPlay({ hands, bidder: 0, bid: bidOf84(), contract: FOURS });
  assert.deepEqual(layDownClaim(state, 1), {
    kind: "outnumber",
    keys: ["43", "42", "41", "40"],
    against: 3,
    tricks: 1,
    points: 1,
    before: 0,
    outcome: "set",
  });
  // three trumps against four out of sight are sure of nothing
  assert.equal(layDownClaim(state, 0), null);
});

function bidOf84(): { points: number; marks: number; nello: boolean } {
  return { points: 42, marks: 2, nello: false };
}

test("a sweep from the trick on the table names the tile that takes it, then the rest (John's game, 2026-12-07)", () => {
  // No trumps: seat 3 leads the 4-0, and seat 1 holds the 6-6, 4-4 and 0-0. The 4-4 takes this trick; then the 6-6 and
  // 0-0, each the top of its suit, take the last two. The 6-6 was named alone, as if it took this trick.
  const hands: Tile[][] = [
    ["60", "53", "41", "33", "32", "30", "21"],
    ["66", "44", "42", "31", "20", "10", "00"],
    ["64", "61", "55", "54", "43", "22", "11"],
    ["65", "63", "62", "52", "51", "50", "40"],
  ];
  let state = inPlay({ hands, bidder: 2, bid: { points: 31, marks: 1, nello: false }, contract: { kind: "noTrump" } });
  const plays: [Seat, Tile][] = [
    [2, "22"],
    [3, "52"],
    [0, "32"],
    [1, "20"],
    [2, "11"],
    [3, "51"],
    [0, "41"],
    [1, "10"],
    [2, "55"],
    [3, "50"],
    [0, "53"],
    [1, "42"],
    [2, "54"],
    [3, "65"],
    [0, "60"],
    [1, "31"],
    [3, "40"],
  ];
  for (const [seat, tile] of plays) state = must(state, seat, { type: "play", tile }).state;
  assert.deepEqual(layDownClaim(state, 1), {
    kind: "sweep",
    keys: ["44", "66", "00"],
    wins: "44",
    led: 4,
    trumpsOut: 0,
  });
});

test("a sweep before anyone leads says which tile takes each lead (John's game, 2026-12-07)", () => {
  // Fours: seat 1 won the last trick and is to lead; seat 3 holds the 6-4 (the top trump left), 5-4 and 1-1. Whatever
  // is led, the 6-4 takes it; then the 5-4 draws the last trump and the 1-1, the top one, takes the last trick.
  const hands: Tile[][] = [
    ["62", "53", "51", "50", "41", "20", "00"],
    ["66", "63", "61", "60", "40", "32", "30"],
    ["65", "55", "43", "42", "31", "22", "21"],
    ["64", "54", "52", "44", "33", "11", "10"],
  ];
  let state = inPlay({ hands, bidder: 3, bid: { points: 32, marks: 1, nello: false }, contract: FOURS });
  const plays: [Seat, Tile][] = [
    [3, "44"],
    [0, "41"],
    [1, "40"],
    [2, "42"],
    [3, "33"],
    [0, "53"],
    [1, "30"],
    [2, "31"],
    [3, "10"],
    [0, "51"],
    [1, "61"],
    [2, "21"],
    [1, "66"],
    [2, "65"],
    [3, "52"],
    [0, "62"],
  ];
  for (const [seat, tile] of plays) state = must(state, seat, { type: "play", tile }).state;
  const claim = layDownClaim(state, 3);
  assert.equal(claim?.kind, "sweep");
  if (claim?.kind !== "sweep") return;
  assert.deepEqual(claim.keys, ["64", "54", "11"]);
  assert.equal(claim.wins, undefined, "no trick is on the table yet");
  assert.ok((claim.answers ?? []).length > 0);
  assert.ok(
    claim.answers?.every((a) => a.tile === "64"),
    "the 6-4 takes whatever is led",
  );
});
