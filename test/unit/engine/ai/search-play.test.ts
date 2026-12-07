// The searching bot (ai/search-play.ts) on positions from Josh's examples (R-042).

import { test } from "node:test";
import assert from "node:assert/strict";
import { know } from "../../../../src/engine/ai/knowledge.ts";
import { trumpPlay } from "../../../../src/engine/ai/play.ts";
import {
  budgetOf,
  FIRST_TRICKS_BUDGET,
  NODE_BUDGET,
  searchPlay,
  searchTile,
} from "../../../../src/engine/ai/search-play.ts";
import type { PerSeat } from "../../../../src/engine/seats.ts";
import type { Tile } from "../../../../src/engine/tiles.ts";
import { view } from "../../../../src/engine/t42/view.ts";
import { inPlay, playAll } from "../t42/fixtures.ts";
import { SIX_TRUMPS, SIXES } from "./hands.ts";

const HANDS = SIX_TRUMPS;

test("against 84, a defender keeps the double that sets it", () => {
  // Seat 0 bids 84 in sixes and leads trumps; seat 1, out of them, must keep its 4-4 for the 4-2.
  const start = inPlay({ hands: HANDS, bidder: 0, bid: { points: 42, marks: 2, nello: false }, contract: SIXES });
  const state = playAll(start, ["66", "00", "60", "11", "65", "10", "50", "22", "64"]).state;
  const move = searchPlay(view(state, 1));
  assert.equal(move?.type, "play");
  assert.notDeepEqual(move, { type: "play", tile: "44" });
});

test("the searching bot leaves Nello and other games to the old play", () => {
  const nello = inPlay({
    hands: HANDS,
    bidder: 0,
    bid: { points: 42, marks: 1, nello: true },
    contract: { kind: "nello", doublesOwnSuit: false },
  });
  assert.equal(searchPlay(view(nello, 0)), null);
});

/** The tile the searching bot plays for `seat` after `plays` from `start` (null: it makes another move). */
function searchedTile(start: ReturnType<typeof inPlay>, plays: readonly Tile[], seat: 0 | 1 | 2 | 3): Tile | null {
  const state = playAll(start, plays).state;
  assert.equal(state.turn, seat);
  const move = searchPlay(view(state, seat));
  if (move?.type === "play") return move.tile;
  // a walker that makes the bid is a lay-down now (John): the bot lays down on the tile that takes this trick
  return move?.type === "layDown" && move.claim?.kind === "sure" ? (move.claim.wins ?? null) : null;
}

// Sixes: seat 0 draws every trump on the first trick, then wins two more. Its 5-5 is now a walker (the top five, no
// trump left out), worth 10 and the 5-0 its partner must follow with; led later, the opponents lead fours and twos and
// it falls on their tricks. Seat 0 has 19 points: the 5-5 now makes 30, any other lead doesn't.
const WALKER_HANDS: PerSeat<readonly Tile[]> = [
  ["66", "65", "64", "63", "55", "21", "10"],
  ["62", "54", "53", "52", "22", "42", "44"],
  ["61", "51", "32", "30", "50", "31", "33"],
  ["60", "00", "20", "43", "11", "41", "40"],
];

test("Josh's walker: the bidder leads the walker that makes the bid", () => {
  const start = inPlay({
    hands: WALKER_HANDS,
    bidder: 0,
    bid: { points: 30, marks: 1, nello: false },
    contract: SIXES,
  });
  const tricks: Tile[] = [
    "66",
    "62",
    "61",
    "60",
    "65",
    "54",
    "51",
    "00",
    "64",
    "53",
    "32",
    "20",
    "63",
    "52",
    "30",
    "43",
  ];
  assert.equal(searchedTile(start, tricks, 0), "55");
});

// Sixes: seat 0 has drawn all but the 6-2 (seat 1's) and cashed the 5-5 (the 5-4 fell to it), so its 5-3 is the top five, but
// seat 1, out of fives, would trump it. Seat 0 has 28 points. A trump led first draws the 6-2 and makes the 5-3 a
// walker: with that trick and the other trump, 36; the 5-3 led first and trumped, 35 at most.
const DRAW_HANDS: PerSeat<readonly Tile[]> = [
  ["66", "65", "63", "55", "53", "44", "20"],
  ["62", "61", "42", "41", "00", "10", "11"],
  ["60", "54", "52", "51", "50", "43", "33"],
  ["64", "40", "30", "31", "32", "21", "22"],
];

test("Josh's made walker: the bidder draws the last trump, then leads the five it made a walker", () => {
  const start = inPlay({ hands: DRAW_HANDS, bidder: 0, bid: { points: 36, marks: 1, nello: false }, contract: SIXES });
  const tricks: Tile[] = ["66", "61", "60", "64", "55", "00", "54", "30", "44", "41", "43", "40"];
  const first = searchedTile(start, tricks, 0);
  if (first !== "65" && first !== "63")
    throw new assert.AssertionError({ message: `the bidder leads ${first}, not a trump` });
  const drawn: Tile[] = [...tricks, first, "62", "50", "31"];
  assert.equal(searchedTile(start, drawn, 0), "53");
});

// 84 in sixes: seat 0 draws the trumps, then leads the 5-4. Its partner (seat 2) holds the 5-5 and the 5-1: the 5-1
// lets the 5-4 win and seat 0 keep the lead for its 4-4 and 4-3. Overtaking with the 5-5 puts seat 2 on lead with the
// 5-1 (seat 3's 5-2 takes it) or the 3-0 (seat 1's 3-3 takes it).
const CATCH_HANDS: PerSeat<readonly Tile[]> = [
  ["66", "65", "64", "63", "54", "44", "43"],
  ["62", "00", "10", "11", "53", "33", "22"],
  ["61", "32", "42", "50", "55", "51", "30"],
  ["60", "20", "21", "31", "52", "41", "40"],
];

test("Josh's 84 partner: keeps the low five under the bidder's lead, not overtaking it", () => {
  const start = inPlay({ hands: CATCH_HANDS, bidder: 0, bid: { points: 42, marks: 2, nello: false }, contract: SIXES });
  const tricks: Tile[] = [
    "66",
    "62",
    "61",
    "60",
    "65",
    "00",
    "32",
    "20",
    "64",
    "10",
    "42",
    "21",
    "63",
    "11",
    "50",
    "31",
  ];
  assert.equal(searchedTile(start, [...tricks, "54", "53"], 2), "51");
});

test("the first two tricks of a hand get the larger budget, later tricks the usual one (R-059)", () => {
  const start = inPlay({ hands: HANDS, bidder: 0, bid: { points: 30, marks: 1, nello: false }, contract: SIXES });
  const after = (plays: readonly Tile[]): number => budgetOf(view(playAll(start, plays).state, 0));
  assert.equal(budgetOf(view(start, 0)), FIRST_TRICKS_BUDGET);
  assert.equal(after(["66", "00", "60", "11"]), FIRST_TRICKS_BUDGET);
  assert.equal(after(["66", "00", "60", "11", "65", "10", "50", "22"]), NODE_BUDGET);
});

// John's hand (2026-12-03): Left (seat 1) bid 30 and named fours. With the old budget its opening lead solved one deal
// of the 32 it sampled, and that one deal chose the 5-5.
const JOHN_HANDS: PerSeat<readonly Tile[]> = [
  ["62", "60", "52", "51", "42", "30", "11"],
  ["64", "55", "54", "53", "43", "40", "20"],
  ["65", "50", "44", "33", "32", "22", "00"],
  ["66", "63", "61", "41", "31", "21", "10"],
];

test("John's hand: the opening lead solves every deal it samples (R-059)", () => {
  const start = inPlay({
    hands: JOHN_HANDS,
    bidder: 1,
    bid: { points: 30, marks: 1, nello: false },
    contract: { kind: "pip", pip: 4 },
  });
  const seatView = view(start, 1);
  const legal = seatView.legal.flatMap((a): Tile[] => (a.type === "play" ? [a.tile] : []));
  assert.equal(searchTile(seatView, know(seatView), legal).deals, 32);
});

// Doubles, bid 31 by seat 2: on seat 0's trick-3 play the usual budget solves too few of the deals it draws (found
// by tx-dom-ref/scratch/r062/find-few.mts once R-062 weighed the deals).
const FEW_HANDS: PerSeat<readonly Tile[]> = [
  ["20", "32", "31", "66", "30", "00", "55"],
  ["63", "61", "43", "54", "62", "42", "22"],
  ["10", "50", "41", "11", "40", "65", "52"],
  ["33", "21", "60", "64", "51", "53", "44"],
];

test("a search that solved fewer than the fewest trusted deals leaves the move to the old play (R-059)", () => {
  const start = inPlay({
    hands: FEW_HANDS,
    bidder: 2,
    bid: { points: 31, marks: 1, nello: false },
    contract: { kind: "doubles", followMe: false },
    options: { callForDouble: false },
  });
  const seatView = view(playAll(start, ["65", "60", "32", "61", "11", "33", "55", "22"]).state, 0);
  const legal = seatView.legal.flatMap((a): Tile[] => (a.type === "play" ? [a.tile] : []));
  const k = know(seatView);
  assert.deepEqual(searchTile(seatView, k, legal), { tile: trumpPlay.choose(k, legal), deals: 0 });
});
