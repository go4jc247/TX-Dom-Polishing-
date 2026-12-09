// John's lay-downs (2026-12-07, R-069): sure tricks that decide the bid (trumps nobody can beat, a tile sure to take
// the trick on the table, more trumps than are out), and how a sweep names its tiles; his own games are tests here.

import { test } from "node:test";
import assert from "node:assert/strict";
import type { Seat } from "../../../../src/engine/seats.ts";
import type { Tile } from "../../../../src/engine/tiles.ts";
import type { GameState } from "../../../../src/engine/t42/state.ts";
import { layDownClaim } from "../../../../src/engine/t42/play.ts";
import type { Contract } from "../../../../src/engine/core/contract.ts";
import { inPlay, must } from "./fixtures.ts";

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

// John, 2026-12-09: a Nello bidder whose every tile is below every tile still out of its suit can never take a trick,
// so lays down, as soon as a defender has the lead, mid-trick too; never at the bidder's own first lead, when both
// defenders might be void in its suit.
const NELLO: Contract = { kind: "nello", doublesOwnSuit: false };
const NELLO_BID = { points: 42, marks: 1, nello: true };
/** Seat 1 bids the Nello with the lowest tile of every suit; seat 3, its partner, sits out. */
function nelloHands(bidder: Tile[]): Tile[][] {
  return [
    ["54", "53", "52", "51", "44", "43", "42"],
    bidder,
    ["66", "65", "64", "63", "62", "61", "55"],
    (["41", "33", "32", "31", "22", "11", "00"] as Tile[]).map((t): Tile => (bidder.includes(t) ? "21" : t)),
  ];
}

test("a Nello bidder who can never take a trick lays down once a defender has the lead, mid-trick too (John)", () => {
  const start = inPlay({
    hands: nelloHands(["10", "20", "30", "40", "50", "60", "21"]),
    bidder: 1,
    bid: NELLO_BID,
    contract: NELLO,
  });
  // its own first lead: the defenders might both be void in sixes, and the bidder would take the trick
  assert.equal(layDownClaim(start, 1), null);
  const led = must(start, 1, { type: "play", tile: "60" }).state;
  assert.equal(layDownClaim(led, 1), null, "nobody has beaten the 6-0 yet");
  // the 6-6 beats it: from here a defender leads every trick, and whatever is led outranks the bidder's tiles
  const beaten = must(led, 2, { type: "play", tile: "66" }).state;
  assert.deepEqual(layDownClaim(beaten, 1), { kind: "nello", keys: ["10", "20", "30", "40", "50", "21"] });
  assert.equal(must(beaten, 1, { type: "layDown" }).state.result?.outcome, "nelloMade");
});

test("a Nello bidder with a tile above one still out of its suit doesn't lay down (John)", () => {
  // the 3-2 is above the 3-1 still out: a defender leading the 3-1 makes the bidder follow with the 3-2 and win
  const start = inPlay({
    hands: nelloHands(["10", "20", "30", "40", "50", "60", "32"]),
    bidder: 1,
    bid: NELLO_BID,
    contract: NELLO,
  });
  const led = must(start, 1, { type: "play", tile: "60" }).state;
  assert.equal(layDownClaim(must(led, 2, { type: "play", tile: "66" }).state, 1), null);
});
