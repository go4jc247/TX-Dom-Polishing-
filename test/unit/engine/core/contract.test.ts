import { test } from "node:test";
import assert from "node:assert/strict";
import type { Contract } from "../../../../src/engine/core/contract.ts";
import { follows, ledSuit, legalPlays, rankIn, trickWinner } from "../../../../src/engine/core/contract.ts";

const SIXES: Contract = { kind: "pip", pip: 6 };
const NO_TRUMP: Contract = { kind: "noTrump" };
const LOOSE = { forceTrumpDouble: false };

test("a non-trump lead calls for its high end; a trump lead calls for trump", () => {
  assert.equal(ledSuit("52", SIXES), 5);
  assert.equal(ledSuit("64", SIXES), "trump");
  assert.equal(ledSuit("52", NO_TRUMP), 5);
});

test("a trump tile belongs only to trump, never to the suit of its other end", () => {
  assert.equal(follows("65", 5, SIXES), false);
  assert.equal(follows("65", "trump", SIXES), true);
  assert.equal(follows("53", 5, SIXES), true);
});

test("a suit's double is its top tile; other tiles rank by their other end", () => {
  assert.equal(rankIn("66", "trump", SIXES), 8);
  assert.equal(rankIn("65", "trump", SIXES), 5);
  assert.equal(rankIn("60", "trump", SIXES), 0);
  assert.equal(rankIn("33", 3, NO_TRUMP), 8);
  assert.equal(rankIn("31", 3, NO_TRUMP), 1);
});

test("in the double-seven set a suit's double still beats the 7 of its suit", () => {
  const threes: Contract = { kind: "pip", pip: 3 };
  assert.ok(rankIn("33", "trump", threes) > rankIn("73", "trump", threes));
  assert.ok(rankIn("44", 4, NO_TRUMP) > rankIn("74", 4, NO_TRUMP));
  const trumpTrick = [
    { seat: 0, tile: "73" },
    { seat: 1, tile: "33" },
  ] as const;
  assert.equal(trickWinner(trumpTrick, threes).seat, 1, "the trump double takes the 7-3");
  const ledTrick = [
    { seat: 0, tile: "43" },
    { seat: 1, tile: "74" },
    { seat: 2, tile: "44" },
  ] as const;
  assert.equal(trickWinner(ledTrick, NO_TRUMP).seat, 2, "the double of the led suit takes its 7");
});

test("a player must follow the led suit and may play anything when they can't", () => {
  assert.deepEqual(legalPlays(["53", "21", "65"], "52", SIXES, LOOSE), ["53"]);
  assert.deepEqual(legalPlays(["21", "43"], "52", SIXES, LOOSE), ["21", "43"]);
  assert.deepEqual(legalPlays(["21", "43"], null, SIXES, LOOSE), ["21", "43"]);
});

test("Call for the Double makes the holder of the trump double play it", () => {
  assert.deepEqual(legalPlays(["66", "61", "20"], "64", SIXES, { forceTrumpDouble: true }), ["66"]);
  assert.deepEqual(legalPlays(["66", "61", "20"], "64", SIXES, LOOSE), ["66", "61"]);
  assert.deepEqual(legalPlays(["61", "20"], "64", SIXES, { forceTrumpDouble: true }), ["61"]);
});

test("Doubles Follow Me: with no double, follow the led double's pip", () => {
  const followMe: Contract = { kind: "doubles", followMe: true };
  const plain: Contract = { kind: "doubles", followMe: false };
  assert.deepEqual(legalPlays(["43", "21", "10"], "44", followMe, LOOSE), ["43"]);
  assert.deepEqual(legalPlays(["43", "21", "10"], "44", plain, LOOSE), ["43", "21", "10"]);
  assert.deepEqual(legalPlays(["43", "11"], "44", followMe, LOOSE), ["11"]);
});

test("Nello with doubles as their own suit: doubles follow only doubles", () => {
  const nello: Contract = { kind: "nello", doublesOwnSuit: true };
  assert.equal(ledSuit("33", nello), "doubles");
  assert.equal(follows("32", "doubles", nello), false);
  assert.equal(follows("33", 3, nello), false);
  assert.deepEqual(legalPlays(["33", "31"], "31", nello, LOOSE), ["31"]);
});

test("the highest trump wins a trick, else the highest of the led suit", () => {
  const trumped = trickWinner(
    [
      { seat: 0, tile: "52" },
      { seat: 1, tile: "55" },
      { seat: 2, tile: "61" },
      { seat: 3, tile: "54" },
    ],
    SIXES,
  );
  assert.equal(trumped.seat, 2);
  const led = trickWinner(
    [
      { seat: 0, tile: "52" },
      { seat: 1, tile: "54" },
      { seat: 2, tile: "55" },
      { seat: 3, tile: "32" },
    ],
    SIXES,
  );
  assert.equal(led.seat, 2);
});

test("a tile off the led suit never wins, however high", () => {
  const winner = trickWinner(
    [
      { seat: 0, tile: "10" },
      { seat: 1, tile: "44" },
      { seat: 2, tile: "54" },
    ],
    NO_TRUMP,
  );
  assert.equal(winner.seat, 0);
});
