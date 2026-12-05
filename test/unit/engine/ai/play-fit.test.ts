// How well a deal fits the other seats' plays (ai/play-fit.ts, R-062).

import { test } from "node:test";
import assert from "node:assert/strict";
import { OFF_POLICY, playFitOf } from "../../../../src/engine/ai/play-fit.ts";
import type { Seat } from "../../../../src/engine/seats.ts";
import type { Tile } from "../../../../src/engine/tiles.ts";
import { view } from "../../../../src/engine/t42/view.ts";
import { inPlay, playAll } from "../t42/fixtures.ts";
import { SIX_TRUMPS, SIXES } from "./hands.ts";

// Sixes, bid by seat 0, which leads the 6-6. Seat 1 has no six and throws a two-blank, seat 2 follows with its one six,
// and seat 3, out of sixes too, throws a tile.

/** The weight `seat` gives the true deal once `plays` are made. */
function trueFit(plays: readonly Tile[], seat: Seat): number {
  const start = inPlay({
    hands: SIX_TRUMPS,
    bidder: 0,
    bid: { points: 30, marks: 1, nello: false },
    contract: SIXES,
  });
  const state = playAll(start, plays).state;
  return playFitOf(view(state, seat), state.hands);
}

test("a deal where the other seats played as the old play would is not marked down", () => {
  // Seat 0's lead is the old play's, seat 2's six is forced, and the 4-0 is what the old play throws from seat 3's
  // hand; seat 1's own play is never judged.
  assert.equal(trueFit(["66", "20", "60", "40"], 1), 1);
});

test("a deal where a seat played a tile the old play wouldn't weighs less", () => {
  // Seat 3 throws the 5-3, five points, onto the other side's trick.
  assert.equal(trueFit(["66", "20", "60", "53"], 1), OFF_POLICY);
});

test("of tiles the old play rates alike, only the first in the rebuilt hand counts as its choice", () => {
  // The 2-0 and the 3-0 cost seat 1 the same. Rebuilt as its tiles left then those it played, seat 1's hand puts
  // the played one last, so either counts against the deal. Judging ties as the old play's choice measured no better
  // (play-fit.ts).
  assert.equal(trueFit(["66", "20"], 2), OFF_POLICY);
  assert.equal(trueFit(["66", "30"], 2), OFF_POLICY);
});
