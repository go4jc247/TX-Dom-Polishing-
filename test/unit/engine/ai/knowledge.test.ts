// What a bot reads from play: which suits a seat has shown it is out of, under each way of treating doubles, and who
// is still to play when a seat sits out; at Texas 42's four seats and Tennessee 51's six.

import { test } from "node:test";
import assert from "node:assert/strict";
import type { PerSeat, Seat } from "../../../../src/engine/seats.ts";
import { atSeat, seatsOf } from "../../../../src/engine/seats.ts";
import type { GameState } from "../../../../src/engine/t42/state.ts";
import type { Tile } from "../../../../src/engine/tiles.ts";
import type { Contract } from "../../../../src/engine/core/contract.ts";
import { ledSuit } from "../../../../src/engine/core/contract.ts";
import { view } from "../../../../src/engine/t42/view.ts";
import { couldHold, know, onMyTeam, seatsAfterMe, weBid } from "../../../../src/engine/ai/knowledge.ts";
import { TN51 } from "../../../../src/engine/tn51/ruleset.ts";
import { inPlay, playAll } from "../t42/fixtures.ts";

// Doubles trump with Doubles Follow Me; seat 0 holds every double.
const DOUBLES_FOLLOW: Contract = { kind: "doubles", followMe: true };
const DOUBLES_START = inPlay({
  hands: [
    ["66", "55", "44", "33", "22", "11", "00"],
    ["65", "64", "63", "62", "61", "60", "54"],
    ["53", "52", "51", "50", "43", "42", "41"],
    ["40", "32", "31", "30", "21", "20", "10"],
  ],
  bidder: 0,
  bid: { points: 30, marks: 1, nello: false },
  contract: DOUBLES_FOLLOW,
});

test("doubles trump, following doubles: a seat that plays an off on a double lead holds no doubles", () => {
  const state = playAll(DOUBLES_START, ["66", "65"]).state;
  const k = know(view(state, 2));
  assert.ok(atSeat(k.voids, 1).has(ledSuit("66", DOUBLES_FOLLOW)));
  assert.equal(couldHold(k, 1, "11"), false);
  assert.equal(couldHold(k, 3, "53"), false, "nobody else holds a tile seat 2 holds");
  assert.equal(couldHold(k, 3, "11"), true);
});

test("doubles trump, following doubles: a seat that plays neither a double nor the led pip holds none of that pip", () => {
  const state = playAll(DOUBLES_START, ["55", "65", "53", "40"]).state;
  const k = know(view(state, 0));
  assert.equal(couldHold(k, 3, "52"), false, "seat 3 played the 4-0 on the 5-5, so it has no five");
  assert.equal(couldHold(k, 3, "30"), true);
  assert.equal(couldHold(k, 2, "52"), true, "seat 2 followed with a five");
});

// Nello with doubles a suit of their own; seat 2 sits out holding every double but the 0-0.
const NELLO_HANDS: PerSeat<readonly Tile[]> = [
  ["41", "40", "30", "20", "21", "10", "00"],
  ["65", "64", "63", "62", "61", "60", "54"],
  ["66", "55", "44", "33", "22", "11", "53"],
  ["43", "42", "32", "31", "52", "51", "50"],
];
const NELLO_DOUBLES: Contract = { kind: "nello", doublesOwnSuit: true };
const nelloBid = { points: 42, marks: 1, nello: true };

test("Nello with doubles their own suit: an off on a double lead shows no doubles, not no blanks", () => {
  const start = inPlay({ hands: NELLO_HANDS, bidder: 0, bid: nelloBid, contract: NELLO_DOUBLES });
  const state = playAll(start, ["00", "60"]).state;
  const k = know(view(state, 3));
  assert.ok(atSeat(k.voids, 1).has("doubles"));
  assert.equal(atSeat(k.voids, 1).has(0), false);
});

// Tennessee 51: six seats, teams 0-2-4 and 1-3-5, the double-seven set. Seat 0 bids.
const TN51_HANDS: PerSeat<readonly Tile[]> = [
  ["77", "76", "75", "74", "73", "72"],
  ["71", "70", "66", "65", "64", "63"],
  ["62", "61", "60", "55", "54", "53"],
  ["52", "51", "50", "44", "43", "42"],
  ["41", "40", "33", "32", "31", "30"],
  ["22", "21", "20", "11", "10", "00"],
];
const SEVENS: Contract = { kind: "pip", pip: 7 };

/** Seat 0's Tennessee 51 hand after `tiles` are played; in Nello `opponentOut` sits out with seat 0's team-mates. */
function tn51Trick(contract: Contract, tiles: readonly Tile[], opponentOut?: Seat): GameState {
  const bid =
    contract.kind === "nello" ? { points: 51, marks: 1, nello: true } : { points: 34, marks: 1, nello: false };
  const setup = { hands: TN51_HANDS, bidder: 0 as const, bid, contract, rules: TN51 };
  const start = inPlay(opponentOut === undefined ? setup : { ...setup, opponentOut });
  return playAll(start, tiles).state;
}

test("six seats: the unseen tiles are the rest of the double-seven set", () => {
  const k = know(view(tn51Trick(SEVENS, []), 3));
  assert.equal(k.unseen.length, 30);
  assert.ok(k.unseen.includes("77") && k.unseen.includes("70"));
  assert.ok(!k.unseen.includes("52"), "its own tiles are not unseen");
});

test("six seats: everyone after this seat is still to play, and team-mates are alternate seats", () => {
  const state = tn51Trick(SEVENS, ["77", "71"]);
  const k = know(view(state, 2));
  assert.deepEqual(seatsAfterMe(k), [3, 4, 5]);
  assert.deepEqual(
    seatsOf(TN51.seatRing).map((s) => onMyTeam(k, s)),
    [true, false, true, false, true, false],
  );
  assert.equal(weBid(k), true);
  assert.equal(weBid(know(view(state, 3))), false);
});

test("six seats: a seat that didn't follow trump holds no trump, and nobody holds a tile played", () => {
  const state = tn51Trick(SEVENS, ["77", "71", "62"]);
  const k = know(view(state, 3));
  assert.ok(atSeat(k.voids, 2).has("trump"));
  assert.equal(couldHold(k, 2, "70"), false);
  assert.equal(couldHold(k, 1, "70"), true);
  assert.equal(couldHold(k, 4, "71"), false);
  assert.deepEqual(seatsAfterMe(k), [4, 5]);
});

test("a Tennessee 51 Nello: the team-mates and the chosen opponent never count among those still to play", () => {
  const nello: Contract = { kind: "nello", doublesOwnSuit: false };
  const led = tn51Trick(nello, ["72"], 3);
  const k = know(view(led, 1));
  assert.deepEqual(k.sittingOut, [2, 3, 4]);
  assert.deepEqual(seatsAfterMe(k), [5]);
  assert.deepEqual(seatsAfterMe(know(view(playAll(led, ["71"]).state, 5))), []);
  assert.equal(k.unseen.length, 29, "the seats sitting out still hold tiles nobody sees");
});

test("the seat sitting out is never counted among those still to play", () => {
  const start = inPlay({ hands: NELLO_HANDS, bidder: 0, bid: nelloBid, contract: NELLO_DOUBLES });
  const state = playAll(start, ["00"]).state;
  assert.deepEqual(seatsAfterMe(know(view(state, 1))), [3]);
  assert.deepEqual(seatsAfterMe(know(view(playAll(state, ["60"]).state, 3))), []);
});
