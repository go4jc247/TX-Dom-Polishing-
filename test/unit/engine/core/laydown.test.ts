import { test } from "node:test";
import assert from "node:assert/strict";
import type { PerSeat, Seat } from "../../../../src/engine/seats.ts";
import type { Tile } from "../../../../src/engine/tiles.ts";
import { DOUBLE_SIX } from "../../../../src/engine/tiles.ts";
import type { Contract } from "../../../../src/engine/core/contract.ts";
import type { HandInPlay } from "../../../../src/engine/core/laydown.ts";
import { layDownIsCertain, mayLayDown } from "../../../../src/engine/core/laydown.ts";

const SIXES: Contract = { kind: "pip", pip: 6 };
const certain = (hand: Tile[], c: Contract = SIXES): boolean =>
  layDownIsCertain(
    hand,
    DOUBLE_SIX.filter((t) => !hand.includes(t)),
    c,
  );

test("top trumps that outnumber the hidden trumps are certain", () => {
  assert.equal(certain(["66", "65", "64", "63"]), true);
});

test("too few trumps to draw the hidden ones are not certain", () => {
  assert.equal(certain(["66", "65", "64", "11"]), false);
  assert.equal(certain(["66", "65", "64", "55"]), false);
});

test("no seat holds more tiles than the claimant, so top trumps for every trick left are certain (R-068)", () => {
  // Four trumps are hidden, but with three tricks left no seat can hold more than three of them.
  assert.equal(certain(["66", "65", "64"]), true);
});

test("after drawing trumps, each other tile must top its suit", () => {
  assert.equal(certain(["66", "65", "64", "63", "62", "55"]), true);
  assert.equal(certain(["66", "65", "64", "63", "62", "54"]), false);
});

test("a hidden trump higher than the trump that must draw it is not certain", () => {
  assert.equal(certain(["66", "64", "63", "62", "61"]), false);
});

test("Nello is never laid down", () => {
  assert.equal(certain(["66", "65", "64", "63"], { kind: "nello", doublesOwnSuit: false }), false);
});

/** Four tricks left, seat 0 to lead; `seat1` is seat 1's hand. Every other tile was played (shown here as such). */
function midHand(seat1: Tile[], others: [Tile[], Tile[], Tile[]], turn: Seat = 0): { hand: HandInPlay; shown: Tile[] } {
  const hands: PerSeat<readonly Tile[]> = [others[0], seat1, others[1], others[2]];
  const held = hands.flat();
  const hand: HandInPlay = {
    phase: "play",
    turn,
    hands,
    contract: SIXES,
    trick: [],
    tricks: [],
    callPending: false,
    doubleCalled: false,
  };
  return { hand, shown: DOUBLE_SIX.filter((t) => !held.includes(t)) };
}

/** Seat 1 holds both trumps left (the 6-6 and 6-5) and the 5-5 and 4-4, each the top of its suit; seat 0 to lead. */
const TRUMPS_AND_DOUBLES = midHand(
  ["66", "65", "55", "44"],
  [
    ["54", "53", "52", "51"],
    ["43", "42", "41", "40"],
    ["33", "32", "31", "30"],
  ],
);

test("holding every trump left and doubles is a lay-down out of turn, whatever is led (R-068)", () => {
  const { hand, shown } = TRUMPS_AND_DOUBLES;
  assert.equal(mayLayDown(hand, 1, DOUBLE_SIX, shown), true);
});

test("doubles alone, with no trump left, are a lay-down on lead but not when another seat leads (R-068)", () => {
  const others: [Tile[], Tile[], Tile[]] = [
    ["54", "53", "52", "10"],
    ["43", "42", "41", "40"],
    ["32", "31", "30", "20"],
  ];
  const led = midHand(["55", "44", "33", "22"], others);
  assert.equal(mayLayDown(led.hand, 1, DOUBLE_SIX, led.shown), false, "a 1 led can't be followed or trumped");
  const leading = midHand(["55", "44", "33", "22"], others, 1);
  assert.equal(mayLayDown(leading.hand, 1, DOUBLE_SIX, leading.shown), true);
});

test("the top trump and the next trump with two tricks left are a lay-down before the lead (R-068, game KVPQZ)", () => {
  // Seat 2 holds 6-6 and 6-4; 6-3 and 6-1 are still out, but each seat holds two tiles, so 6-4 leads the last trick
  // against one tile per seat. It was offered only once seat 1 had trumped in with 6-1.
  const hands: PerSeat<readonly Tile[]> = [
    ["41", "31"],
    ["63", "61"],
    ["66", "64"],
    ["43", "33"],
  ];
  const hand: HandInPlay = {
    phase: "play",
    turn: 0,
    hands,
    contract: SIXES,
    trick: [],
    tricks: [],
    callPending: false,
    doubleCalled: false,
  };
  const shown = DOUBLE_SIX.filter((t) => !hands.flat().includes(t));
  assert.equal(mayLayDown(hand, 2, DOUBLE_SIX, shown), true);
});

test("no lay-down with one trick left, or while a call for the double is pending", () => {
  const { hand, shown } = TRUMPS_AND_DOUBLES;
  assert.equal(mayLayDown({ ...hand, callPending: true }, 1, DOUBLE_SIX, shown), false);
  const last: PerSeat<readonly Tile[]> = [["54"], ["66"], ["43"], ["33"]];
  const lastShown = DOUBLE_SIX.filter((t) => !last.flat().includes(t));
  assert.equal(mayLayDown({ ...hand, hands: last, turn: 1 }, 1, DOUBLE_SIX, lastShown), false);
});
