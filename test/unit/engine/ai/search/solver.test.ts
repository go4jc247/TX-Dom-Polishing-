import { test } from "node:test";
import assert from "node:assert/strict";
import type { Contract, Play } from "../../../../../src/engine/core/contract.ts";
import type { Objective } from "../../../../../src/engine/ai/search/objective.ts";
import type { Position } from "../../../../../src/engine/ai/search/position.ts";
import { distinctMoves } from "../../../../../src/engine/ai/search/ordering.ts";
import { CompiledRules } from "../../../../../src/engine/ai/search/rules.ts";
import { bestPoints, solveMoves } from "../../../../../src/engine/ai/search/solver.ts";
import type { Seat } from "../../../../../src/engine/seats.ts";
import { T42 } from "../../../../../src/engine/t42/ruleset.ts";
import type { Tile } from "../../../../../src/engine/tiles.ts";

const SIXES: Contract = { kind: "pip", pip: 6 };
const BUDGET = 1_000_000;

function position(fields: {
  contract?: Contract;
  hands: Tile[][];
  trick?: Play[];
  leader: Seat;
  bidder?: Seat;
  points: [number, number];
  sittingOut?: Seat[];
}): Position {
  return {
    seatRing: T42.seatRing,
    tiles: T42.tiles,
    contract: fields.contract ?? SIXES,
    hands: fields.hands,
    trick: fields.trick ?? [],
    leader: fields.leader,
    sittingOut: fields.sittingOut ?? [],
    bidder: fields.bidder ?? 0,
    points: fields.points,
    doubleCalled: false,
    callOpen: false,
  };
}

/** Each legal tile and whether it makes, as text, for one readable assertion. */
function answers(p: Position, objective: Objective): Record<string, boolean | null> {
  return Object.fromEntries(solveMoves(p, objective, BUDGET).moves.map((m) => [m.tile, m.makes]));
}

// Sixes are trump and all gone. The 5-5 walks: led now it takes its 10 and the 5-0. Led later, the opponents get in
// with the twos and cash the 4-4 before it, then it falls on their 4-4.
const WALKER = position({
  hands: [
    ["55", "21"],
    ["50", "32"],
    ["10", "00"],
    ["52", "44"],
  ],
  leader: 0,
  points: [24, 2],
});

test("a walker: leading the 5-5 now makes 40; the 2-1 first loses both tricks", () => {
  assert.deepEqual(answers(WALKER, { kind: "points", target: 40 }), {
    "55": true,
    "21": false,
  });
  const best = Object.fromEntries(bestPoints(WALKER, BUDGET).moves.map((m) => [m.tile, m.points]));
  assert.deepEqual(best, { "55": 40, "21": 24 });
});

test("84 is set by a double the opponents hold: no lead takes every trick", () => {
  const held = position({
    hands: [
      ["66", "43"],
      ["44", "41"],
      ["65", "42"],
      ["22", "20"],
    ],
    leader: 0,
    points: [30, 0],
  });
  assert.deepEqual(answers(held, { kind: "allTricks" }), {
    "66": false,
    "43": false,
  });
  const drawn = position({
    hands: [
      ["66", "43"],
      ["40", "41"],
      ["65", "42"],
      ["22", "20"],
    ],
    leader: 0,
    points: [30, 0],
  });
  assert.deepEqual(answers(drawn, { kind: "allTricks" }), {
    "66": true,
    "43": true,
  });
});

test("Nello: the bidder must duck under the lead, not win it", () => {
  const nello = position({
    contract: { kind: "nello", doublesOwnSuit: false },
    hands: [["54", "52"], ["66"], [], ["61"]],
    trick: [
      { seat: 1, tile: "53" },
      { seat: 3, tile: "50" },
    ],
    leader: 1,
    sittingOut: [2],
    points: [0, 10],
  });
  assert.deepEqual(answers(nello, { kind: "nello" }), {
    "54": false,
    "52": true,
  });
});

// The opponents' 6-6 has won the trick; the bidder must follow trump with the 6-4 (a 10-count) or the 6-3, and wins
// the last trick with the other.
const TEN_COUNT = position({
  hands: [["64", "63"], ["10"], ["21"], ["30"]],
  trick: [
    { seat: 1, tile: "66" },
    { seat: 2, tile: "62" },
    { seat: 3, tile: "61" },
  ],
  leader: 1,
  points: [30, 0],
});

test("a 32 bid can't afford to lose the 10-count trick, and a 33 fails on the same loss; 31 can", () => {
  assert.deepEqual(answers(TEN_COUNT, { kind: "points", target: 32 }), {
    "64": false,
    "63": true,
  });
  assert.deepEqual(answers(TEN_COUNT, { kind: "points", target: 33 }), {
    "64": false,
    "63": true,
  });
  assert.deepEqual(answers(TEN_COUNT, { kind: "points", target: 31 }), {
    "64": true,
    "63": true,
  });
  assert.deepEqual(answers(TEN_COUNT, { kind: "allTricks" }), {
    "64": false,
    "63": false,
  });
});

test("an answer the budget can't reach is unknown, not a guess", () => {
  const solved = solveMoves(WALKER, { kind: "points", target: 40 }, 1);
  assert.ok(solved.moves.some((m) => m.makes === null));
});

test("alike tiles: trumps with nothing still out between them and the same count are searched once", () => {
  const rules = new CompiledRules(T42.tiles, SIXES);
  const mask = (tiles: Tile[]): number => rules.maskOf(tiles);
  const hand = mask(["65", "63", "62", "64", "11"]);
  const live = hand | mask(["66", "61", "60", "33"]);
  // 6-3 and 6-2 are alike (6-3 searched); 6-5 and 6-4 are not (the 6-4 counts 10); the 1-1 has no other end.
  assert.deepEqual(rules.tilesOf(distinctMoves(rules, hand, live, live & ~hand)).sort(), ["11", "63", "64", "65"]);
  // With the 6-1 played out, the 6-0 isn't between; with it still out, a hand's 6-2 and 6-0 differ.
  const gap = mask(["62", "60"]);
  assert.deepEqual(rules.tilesOf(distinctMoves(rules, gap, gap | mask(["61"]), mask(["61"]))).sort(), ["60", "62"]);
  assert.deepEqual(rules.tilesOf(distinctMoves(rules, gap, gap, 0)), ["62"]);
});

test("alike tiles: off tiles whose other suits nobody else holds are searched once", () => {
  const noTrump = new CompiledRules(T42.tiles, { kind: "noTrump" });
  const mask = (tiles: Tile[]): number => noTrump.maskOf(tiles);
  const hand = mask(["63", "62"]);
  // In no trump a tile follows two suits: while someone else holds a three or a two, the 6-3 and the 6-2 differ.
  assert.equal(distinctMoves(noTrump, hand, hand | mask(["31"]), mask(["31"])), hand);
  assert.equal(distinctMoves(noTrump, hand, hand | mask(["21"]), mask(["21"])), hand);
  // Once only sixes and ones are held elsewhere, both are sixes with nothing between them.
  const sixes = mask(["66", "11"]);
  assert.deepEqual(noTrump.tilesOf(distinctMoves(noTrump, hand, hand | sixes, sixes)), ["63"]);
  // A six held elsewhere between them keeps the 6-4 and the 6-2 apart.
  const apart = mask(["64", "62"]);
  assert.equal(distinctMoves(noTrump, apart, apart | sixes | mask(["63"]), sixes | mask(["63"])), apart);
  // The 2-0 leads the dead two, the 5-2 leads the live five: they differ even with the twos dead.
  const fives = mask(["55"]);
  assert.equal(distinctMoves(noTrump, mask(["20", "52"]), mask(["20", "52"]) | fives, fives), mask(["20", "52"]));
  // In Sixes, two off tiles leading dead suits are alike: nobody has to follow either, and only a trump beats them.
  const sixesTrump = new CompiledRules(T42.tiles, SIXES);
  const pair = sixesTrump.maskOf(["53", "42"]);
  const trumps = sixesTrump.maskOf(["66", "61"]);
  assert.equal(distinctMoves(sixesTrump, pair, pair | trumps, trumps), sixesTrump.maskOf(["53"]));
});

// The opponents hold the 6-6 and the 6-1. Led with a call, the 6-3 draws the 6-6, and the 6-4 then takes the last
// trick with its 10; led without one, they duck with the 6-1 and keep the 6-6 for the 6-4.
const CALL = {
  ...position({
    hands: [
      ["64", "63"],
      ["66", "61"],
      ["20", "30"],
      ["40", "50"],
    ],
    leader: 0,
    points: [0, 0],
  }),
  callOpen: true,
};

test("Call for the Double: the solver leads the small trump and calls", () => {
  const solved = solveMoves(CALL, { kind: "points", target: 11 }, BUDGET);
  assert.deepEqual(solved.moves, [
    { tile: "63", makes: true, call: true },
    { tile: "64", makes: false, call: false },
  ]);
  assert.deepEqual(answers({ ...CALL, callOpen: false }, { kind: "points", target: 11 }), { "63": false, "64": false });
});

// Seat 1 holds the 6-6: whenever it plays it, it takes that trick, so 84 fails whatever the bidder leads.
const TOP_TRUMP_OUT = position({
  hands: [
    ["65", "64", "55", "44", "33"],
    ["66", "50", "40", "30", "20"],
    ["63", "54", "43", "32", "21"],
    ["62", "53", "42", "31", "10"],
  ],
  leader: 0,
  points: [12, 0],
});

test("the top trump's trick is sure for its side: against 84, the 6-6 held by a defender settles it at the next trick", () => {
  const solved = solveMoves(TOP_TRUMP_OUT, { kind: "allTricks" }, BUDGET);
  assert.ok(solved.moves.every((m) => m.makes === false));
  // Each lead is searched only to the end of its first trick: 22 nodes, against 292 without the bound.
  assert.ok(solved.nodes < 100, `${solved.nodes} nodes`);
});

/** Each move's answers at `budget` that are known, as text, to compare with the answers at the full budget. */
function knownAt(p: Position, objective: Objective, budget: number): string[] {
  const makes = solveMoves(p, objective, budget).moves.filter((m) => m.makes !== null);
  const points = bestPoints(p, budget).moves.filter((m) => m.points !== null);
  return [...makes.map((m) => `${m.tile} makes ${m.makes}`), ...points.map((m) => `${m.tile} takes ${m.points}`)];
}

test("once the budget runs out on one move, the moves after it are unknown or right, never wrong", () => {
  const cases: [Position, Objective][] = [
    [TOP_TRUMP_OUT, { kind: "points", target: 30 }],
    [TOP_TRUMP_OUT, { kind: "points", target: 42 }],
    [CALL, { kind: "points", target: 11 }],
    [TEN_COUNT, { kind: "points", target: 32 }],
  ];
  for (const [p, objective] of cases) {
    const right = new Set(knownAt(p, objective, BUDGET));
    for (let budget = 1; budget <= 400; budget++) {
      const wrong = knownAt(p, objective, budget).filter((answer) => !right.has(answer));
      assert.deepEqual(wrong, [], `at budget ${budget}`);
    }
  }
});
