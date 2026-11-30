// The stand-in bot Tennessee 51 uses until its own bots are fitted: always one of the view's legal moves, the same
// move for the same view, and a table of stand-ins plays whole games to the end.

import { test } from "node:test";
import assert from "node:assert/strict";
import { chooseAction } from "../../../../src/engine/ai/bot.ts";
import { movesBy } from "../../../../src/engine/ai/player.ts";
import { STAND_IN } from "../../../../src/engine/ai/stand-in.ts";
import type { Action } from "../../../../src/engine/t42/state.ts";
import type { SeatView } from "../../../../src/engine/t42/view.ts";
import { GAMES } from "../../../../src/engine/games.ts";
import { DEFAULT_OPTIONS } from "../../../../src/engine/t42/options.ts";
import type { GameState } from "../../../../src/engine/t42/state.ts";
import { must, pass, testSeed } from "../t42/fixtures.ts";

const TN51 = GAMES.tn51;

const standIn = (seatView: SeatView): Action | null => movesBy(STAND_IN, seatView);

function nextState(state: GameState, n: number): GameState {
  if (state.phase === "handOver") {
    const dealt = TN51.applyHost(state, { type: "nextHand", seed: testSeed(1000 + n) });
    if (!dealt.ok) throw new Error(dealt.message);
    return dealt.state;
  }
  const seatView = TN51.view(state, state.turn);
  const action = chooseAction(seatView);
  if (action === null) throw new assert.AssertionError({ message: `seat ${state.turn} found no move` });
  assert.ok(
    seatView.legal.some((move) => JSON.stringify(move) === JSON.stringify(action)),
    "the move is one of the legal ones",
  );
  assert.deepEqual(chooseAction(TN51.view(state, state.turn)), action, "the same view gets the same move");
  return must(state, state.turn, action).state;
}

test("a table of stand-ins plays whole Tennessee 51 games, every move legal and repeatable", () => {
  for (let game = 0; game < 10; game++) {
    let state = TN51.newGame({ ...DEFAULT_OPTIONS, marksToWin: 3 }, testSeed(game)).state;
    let thrownIn = 0;
    for (let n = 0; state.phase !== "gameOver"; n++) {
      assert.ok(n < 5000, "the game ends");
      if (state.phase === "handOver" && state.result === null) thrownIn++;
      state = nextState(state, n);
    }
    assert.equal(thrownIn, 0, "the dealer bids when everyone else passed, so no hand is thrown in");
  }
});

test("the stand-in passes, unless it is the dealer and nobody has bid: then it bids the lowest bid", () => {
  let state = TN51.newGame(DEFAULT_OPTIONS, testSeed(3)).state;
  assert.deepEqual(standIn(TN51.view(state, state.turn)), pass);
  for (let i = 0; i < 5; i++) state = must(state, state.turn, pass).state;
  assert.equal(state.turn, state.dealer);
  assert.deepEqual(standIn(TN51.view(state, state.turn)), {
    type: "bid",
    bid: { points: 34, marks: 1, nello: false },
  });
});

test("the stand-in names as trump the pip its hand holds most of", () => {
  let state = TN51.newGame(DEFAULT_OPTIONS, testSeed(4)).state;
  for (let i = 0; i < 6; i++) state = must(state, state.turn, chooseAction(TN51.view(state, state.turn)) ?? pass).state;
  assert.equal(state.phase, "contract");
  const seatView = TN51.view(state, state.turn);
  const action = standIn(seatView);
  if (action?.type !== "contract" || action.contract.kind !== "pip")
    throw new assert.AssertionError({ message: "no pip trump" });
  const held = (pip: number): number => seatView.hand.filter((t) => t.includes(String(pip))).length;
  const most = Math.max(...[0, 1, 2, 3, 4, 5, 6, 7].map(held));
  assert.equal(held(action.contract.pip), most);
});
