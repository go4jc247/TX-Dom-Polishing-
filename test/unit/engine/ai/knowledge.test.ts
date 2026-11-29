// What a bot reads from play: which suits a seat has shown it is out of, under each way of treating doubles, and who
// is still to play when a seat sits out.

import { test } from "node:test";
import assert from "node:assert/strict";
import type { PerSeat } from "../../../../src/engine/seats.ts";
import { atSeat } from "../../../../src/engine/seats.ts";
import type { Tile } from "../../../../src/engine/tiles.ts";
import type { Contract } from "../../../../src/engine/core/contract.ts";
import { ledSuit } from "../../../../src/engine/core/contract.ts";
import { view } from "../../../../src/engine/t42/view.ts";
import { couldHold, know, seatsAfterMe } from "../../../../src/engine/ai/knowledge.ts";
import { inPlay, playAll } from "../t42/fixtures.ts";

test("doubles trump, following doubles: a seat that plays an off on a double lead holds no doubles", () => {
  const hands: PerSeat<readonly Tile[]> = [
    ["66", "55", "44", "33", "22", "11", "00"],
    ["65", "64", "63", "62", "61", "60", "54"],
    ["53", "52", "51", "50", "43", "42", "41"],
    ["40", "32", "31", "30", "21", "20", "10"],
  ];
  const doubles: Contract = { kind: "doubles", followMe: true };
  const start = inPlay({ hands, bidder: 0, bid: { points: 30, marks: 1, nello: false }, contract: doubles });
  const state = playAll(start, ["66", "65"]).state;
  const k = know(view(state, 2));
  assert.ok(atSeat(k.voids, 1).has(ledSuit("66", doubles)));
  assert.equal(couldHold(k, 1, "11"), false);
  assert.equal(couldHold(k, 3, "53"), false, "nobody else holds a tile seat 2 holds");
  assert.equal(couldHold(k, 3, "11"), true);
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

test("the seat sitting out is never counted among those still to play", () => {
  const start = inPlay({ hands: NELLO_HANDS, bidder: 0, bid: nelloBid, contract: NELLO_DOUBLES });
  const state = playAll(start, ["00"]).state;
  assert.deepEqual(seatsAfterMe(know(view(state, 1))), [3]);
  assert.deepEqual(seatsAfterMe(know(view(playAll(state, ["60"]).state, 3))), []);
});
