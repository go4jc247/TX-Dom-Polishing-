// The searching bot (ai/search-play.ts) on positions from Josh's examples (R-042).

import { test } from "node:test";
import assert from "node:assert/strict";
import { searchPlay } from "../../../../src/engine/ai/search-play.ts";
import type { PerSeat } from "../../../../src/engine/seats.ts";
import type { Tile } from "../../../../src/engine/tiles.ts";
import { view } from "../../../../src/engine/t42/view.ts";
import { inPlay, playAll } from "../t42/fixtures.ts";

const SIXES = { kind: "pip", pip: 6 } as const;

// Seat 0 holds six trumps and the 4-2; only seat 1's 4-4 beats the 4-2 for the other side.
const HANDS: PerSeat<readonly Tile[]> = [
  ["66", "65", "64", "63", "62", "61", "42"],
  ["44", "31", "30", "21", "20", "10", "00"],
  ["60", "55", "54", "43", "52", "51", "50"],
  ["53", "41", "40", "33", "32", "22", "11"],
];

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
  return move?.type === "play" ? move.tile : null;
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
