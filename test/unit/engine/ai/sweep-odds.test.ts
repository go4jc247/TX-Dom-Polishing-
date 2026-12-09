// John's 84 bidding: a hand with one off has its chance of every trick played out; two offs in different suits is no
// 84; the off's suit counts by how many tiles could be an off in it.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { Contract } from "../../../../src/engine/core/contract.ts";
import type { Tile } from "../../../../src/engine/tiles.ts";
import {
  chartSweep,
  exposedSuits,
  perfectTally,
  possibleOffs,
  sweepChance,
  thirtyChance,
} from "../../../../src/engine/ai/sweep-odds.ts";

const BLANKS: Contract = { kind: "pip", pip: 0 };
const hand = (s: string): Tile[] => s.split(" ") as Tile[];

test("a tile is safe when every tile above it in its suit is in the hand", () => {
  assert.deepEqual(exposedSuits(hand("00 60 40 66 65 64 44"), BLANKS), []);
  assert.deepEqual(exposedSuits(hand("00 60 40 66 44 33 41"), BLANKS), [4]);
  assert.deepEqual(exposedSuits(hand("00 60 40 66 44 21 53"), BLANKS), [2, 5]);
});

test("the tiles that could be an off in a suit: sixes have many, twos few", () => {
  assert.equal(possibleOffs(6, BLANKS), 4);
  assert.equal(possibleOffs(4, BLANKS), 3);
  assert.equal(possibleOffs(2, BLANKS), 1);
  assert.equal(possibleOffs(1, BLANKS), 0);
});

test("two offs in different suits is no 84; a hand with nothing to lose isn't judged here", () => {
  assert.equal(sweepChance(hand("00 60 40 66 44 21 53"), BLANKS), 0);
  assert.equal(sweepChance(hand("00 60 40 66 65 64 44"), BLANKS), null);
});

test("an off with a sure tile of its suit above it is far safer than a bare covered off", () => {
  const bare = sweepChance(hand("00 60 40 66 44 33 41"), BLANKS) ?? 0;
  const chained = sweepChance(hand("00 60 50 66 65 62 44"), BLANKS) ?? 0;
  assert.ok(bare > 0.4 && bare < 0.65, `bare covered off ${bare}`);
  assert.ok(chained > 0.85, `chained ${chained}`);
});

test("an off in a suit that is hard to spot sweeps more often", () => {
  const twos = sweepChance(hand("00 60 40 66 44 22 21"), BLANKS) ?? 0;
  const sixes = sweepChance(hand("00 60 40 66 44 33 61"), BLANKS) ?? 0;
  assert.ok(twos > sixes + 0.08, `twos ${twos}, sixes ${sixes}`);
});

test("trump control counts opponents who keep their high trumps: the top two and the fourth lose about 1 in 7", () => {
  const t = perfectTally(hand("00 60 40 66 44 33 41"), BLANKS, 4000);
  const lost = (t?.trumpLost ?? 0) / (t?.deals ?? 1);
  assert.ok(lost > 0.1 && lost < 0.17, `trump losses ${lost} (exact: 13.5%)`);
});

test("a 30 fails on an off worth count beaten by count, not on a small one", () => {
  const countOff = thirtyChance(hand("00 60 40 66 44 33 41"), BLANKS) ?? 0;
  const plainOff = thirtyChance(hand("00 60 40 66 44 33 61"), BLANKS) ?? 0;
  assert.ok(plainOff > countOff + 0.08, `4-1 ${countOff}, 6-1 ${plainOff}`);
  assert.equal(thirtyChance(hand("00 60 40 66 44 21 53"), BLANKS), null);
});

test("the same hand gives the same chance every time", () => {
  const h = hand("00 60 40 66 44 33 41");
  assert.equal(sweepChance(h, BLANKS), sweepChance(h, BLANKS));
});

test("a single covered off John's study played takes his measured rate; another, trump control times the off's rate", () => {
  // trumps 1, 2 and 4 of blanks with the 2-1 off: John's study measured 61.0% over 2,000 games (the chart said 70%)
  assert.equal(chartSweep(hand("00 60 40 22 21 66 55"), BLANKS), 0.61);
  assert.equal(sweepChance(hand("00 60 40 22 21 66 55"), BLANKS), 0.61);
  // the top three trumps (98.8%) times the 2-1's 81%: not in the study, so the chart's product
  const chart = chartSweep(hand("00 60 50 22 21 66 55"), BLANKS) ?? 0;
  assert.ok(Math.abs(chart - 0.9883 * 0.81) < 0.005, `chart ${chart}`);
  // a sure tile of the off's suit in hand as well: not the charted shape, so played out
  assert.equal(chartSweep(hand("00 60 50 66 65 62 44"), BLANKS), null);
});
