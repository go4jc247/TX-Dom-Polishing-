import assert from "node:assert/strict";
import { test } from "node:test";

import type { Seat } from "../../../src/engine/seats.ts";
import { apply, botMove, characters, hint, newGame, nextHand, view } from "../../../src/table3d/engine.ts";

test("the 3D table's engine plays a whole game of Texas 42 with the bots", () => {
  let state = newGame([1, 2, 3, 4]);
  let deal = 5;
  for (let step = 0; step < 5000 && state.phase !== "gameOver"; step++) {
    if (state.phase === "handOver") {
      const next = nextHand(state, [deal++, 7, 8, 9]);
      assert.ok(next.ok);
      state = next.state;
      continue;
    }
    const seat = state.turn as Seat;
    const move = botMove(state, seat, "the-professor");
    assert.ok(move, `a move for seat ${seat} in ${state.phase}`);
    const done = apply(state, seat, move);
    assert.ok(done.ok);
    state = done.state;
  }
  assert.equal(state.phase, "gameOver");
  assert.equal(view(state, 0).hand.length >= 0, true);
});

test("the 3D table lists the characters to pick, each with its tier", () => {
  const list = characters();
  assert.ok(list.length > 5);
  assert.ok(list.every((c) => c.id !== "" && c.name !== "" && c.tier !== ""));
});

test("the 3D table's new game plays by the house rules it is given, and by the defaults for rules it can't use", () => {
  const short = newGame([1, 2, 3, 4], { marksToWin: 3, callForDouble: false, kept: "R-033" });
  assert.ok("options" in short);
  assert.equal(short.options.marksToWin, 3);
  assert.equal(short.options.callForDouble, false);
  const wrong = newGame([1, 2, 3, 4], { marksToWin: 99 });
  assert.ok("options" in wrong);
  assert.equal(wrong.options.marksToWin, 7);
});

test("the 3D table's Hint names a move the seat may make now", () => {
  const state = newGame([5, 6, 7, 8]);
  const seat = state.turn as Seat;
  const move = hint(state, seat);
  assert.ok(move);
  assert.ok(apply(state, seat, move).ok);
});
