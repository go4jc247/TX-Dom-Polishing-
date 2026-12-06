// Defending a bid of every trick: which bidder hands are likely (none that would lay down; an off under its double
// more than a straight off; an off whose double was led early less), the suits likely to hold his off, and keeping
// two of that suit (and tiles sharing their numbers) when tiles set the bid equally often.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { Contract } from "../../../../src/engine/core/contract.ts";
import type { Tile } from "../../../../src/engine/tiles.ts";
import { DOUBLE_SIX } from "../../../../src/engine/tiles.ts";
import {
  bidderHandWeight,
  bidderLead,
  decoyChoice,
  unblockChoice,
  decoyOf,
  EARLY_DOUBLE,
  guardChoice,
  offsOf,
  offSuit,
  STRAIGHT_OFF,
  suspectSuits,
} from "../../../../src/engine/ai/off-guard.ts";

const BLANKS: Contract = { kind: "pip", pip: 0 };
const hiddenFrom = (hand: readonly Tile[]): Tile[] => DOUBLE_SIX.filter((t) => !hand.includes(t));

test("an off is a tile neither trump nor double, led as its high end", () => {
  assert.deepEqual(offsOf(["00", "60", "66", "44", "41", "53"], BLANKS), ["41", "53"]);
  assert.equal(offSuit("41", BLANKS), 4);
  assert.equal(offSuit("53", BLANKS), 5);
  assert.equal(offSuit("40", BLANKS), null);
});

test("a hand the bidder could lay down counts for nothing: he would have", () => {
  const sure: Tile[] = ["00", "10", "20", "30", "40", "50", "60"];
  assert.equal(bidderHandWeight(sure, hiddenFrom(sure), BLANKS, []), 0);
});

test("an off under the bidder's double is likelier than a straight off", () => {
  const covered: Tile[] = ["00", "60", "40", "66", "44", "33", "41"];
  const straight: Tile[] = ["00", "60", "40", "66", "55", "33", "41"];
  assert.equal(bidderHandWeight(covered, hiddenFrom(covered), BLANKS, []), 1);
  assert.equal(bidderHandWeight(straight, hiddenFrom(straight), BLANKS, []), STRAIGHT_OFF);
});

test("an off in a suit whose double he already led is less likely", () => {
  const left: Tile[] = ["33", "41"];
  const hidden = hiddenFrom([...left, "00", "60", "40", "66", "44"]);
  assert.equal(bidderHandWeight(left, hidden, BLANKS, ["00", "60", "40", "66", "44"]), EARLY_DOUBLE);
  assert.equal(bidderHandWeight(["44", "41"], hidden, BLANKS, ["00", "60", "40", "66", "33"]), 1);
});

test("the suits likely to hold the off add up each hand's offs by its weight", () => {
  const suspect = suspectSuits(
    [
      { hand: ["44", "41", "00"], weight: 1 },
      { hand: ["66", "62", "41"], weight: 0.5 },
    ],
    BLANKS,
  );
  assert.equal(suspect.get(4), 1.5);
  assert.equal(suspect.get(6), 0.5);
});

test("guarding keeps two of the likely off's suit, then tiles sharing their numbers, then trumps; throws the rest", () => {
  const hand: Tile[] = ["64", "42", "62", "31", "10"];
  const fours = new Map([[4, 3]] as const);
  // the 3-1 shares no number with the guards (6-4, 4-2): it goes first
  assert.equal(guardChoice(hand, hand, fours, BLANKS), "31");
  // between a guard and a tile sharing its six, the guard stays
  assert.equal(guardChoice(hand, ["64", "62"], fours, BLANKS), "62");
  // with no suit to guard, the lowest goes
  assert.equal(guardChoice(["53", "21"], ["53", "21"], new Map(), BLANKS), "21");
});

test("only the two best of the suit are guards; a third may go", () => {
  const hand: Tile[] = ["64", "54", "41"];
  assert.equal(guardChoice(hand, hand, new Map([[4, 1]] as const), BLANKS), "41");
});

test("the partner's decoy is his lowest off under a double he holds", () => {
  assert.equal(decoyOf(["55", "51", "53", "62", "21"], BLANKS), "51");
  assert.equal(decoyOf(["62", "21", "43"], BLANKS), null);
});

test("the partner keeps the decoy and its double until the second-to-last trick, then lets the decoy go", () => {
  const hand: Tile[] = ["55", "51", "62", "32"];
  assert.deepEqual(decoyChoice(hand, ["55", "51", "62", "32"], BLANKS), ["62", "32"]);
  assert.deepEqual(decoyChoice(hand, ["55", "51"], BLANKS), ["55", "51"]);
  assert.deepEqual(decoyChoice(["55", "51"], ["55", "51"], BLANKS), ["51"]);
  assert.deepEqual(decoyChoice(["62", "32"], ["62", "32"], BLANKS), ["62", "32"]);
});

test("the bidder of every trick leads John's way: trumps while an opponent may trump, the off's suit last", () => {
  const hand: Tile[] = ["00", "60", "40", "66", "44", "22", "21"];
  const unseen = hiddenFrom(hand);
  assert.equal(bidderLead(hand, unseen, true, BLANKS), "00");
  assert.equal(bidderLead(["40", "66", "44", "22", "21"], unseen, true, BLANKS), "40");
  // opponents out of trumps: the suits that can't lose, high first; the twos (the off's suit) last, double first
  assert.equal(bidderLead(["40", "66", "44", "22", "21"], unseen, false, BLANKS), "66");
  assert.equal(bidderLead(["22", "21"], unseen, false, BLANKS), "22");
});

test("the bidder's partner ignores count: his lowest tile following suit, his smallest junk when out", () => {
  const FOURS: Contract = { kind: "pip", pip: 4 };
  // the bidder (seat 1) leads the 4-4: the 4-0, keeping the 5-4, not the 4-1 for its count
  assert.deepEqual(unblockChoice(["54", "42", "41", "40"], [{ seat: 1, tile: "44" }], FOURS), ["40"]);
  // out of sixes: his smallest tile that isn't a trump
  assert.deepEqual(unblockChoice(["52", "21", "40"], [{ seat: 1, tile: "66" }], FOURS), ["21"]);
});
