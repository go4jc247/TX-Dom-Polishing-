// The games registry: every game the host can run, reached by id, and a whole game played through it alone.

import { test } from "node:test";
import assert from "node:assert/strict";
import type { GameState } from "../../../src/engine/games.ts";
import { GAME_IDS, GAMES, isGameId, rulesOf } from "../../../src/engine/games.ts";
import { seatsOf } from "../../../src/engine/seats.ts";
import { DEFAULT_OPTIONS } from "../../../src/engine/t42/options.ts";
import { testSeed } from "./t42/fixtures.ts";

test("the registry holds Texas 42 by id, and nothing else yet", () => {
  assert.deepEqual(GAME_IDS, ["t42"]);
  assert.deepEqual(Object.keys(GAMES), ["t42"]);
  assert.ok(isGameId("t42"));
  for (const id of ["tn51", "moon", "T42", "", 42, null]) assert.ok(!isGameId(id), String(id));
});

test("Texas 42's table: four seats, partners opposite", () => {
  const { table } = GAMES.t42;
  assert.equal(table.seats, 4);
  assert.deepEqual(seatsOf(table).map(table.sideOf), [0, 1, 0, 1]);
});

test("a game's options are parsed by its own rules", () => {
  assert.deepEqual(GAMES.t42.parseOptions(undefined), DEFAULT_OPTIONS);
  assert.deepEqual(GAMES.t42.parseOptions({ marksToWin: 3 }), { ...DEFAULT_OPTIONS, marksToWin: 3 });
  assert.equal(typeof GAMES.t42.parseOptions({ marksToWin: 4 }), "string");
});

test("a new game names its game, so its state and every view find their rules", () => {
  const { state } = GAMES.t42.newGame(DEFAULT_OPTIONS, testSeed(3));
  assert.equal(state.game, "t42");
  assert.equal(rulesOf(state), GAMES.t42);
  for (const seat of seatsOf(GAMES.t42.table)) assert.equal(GAMES.t42.view(state, seat).game, "t42");
});

/** The next state, playing each seat's first legal move and dealing from a counted seed, all through the registry. */
function step(state: GameState): GameState {
  const rules = rulesOf(state);
  if (state.phase === "handOver") {
    const dealt = rules.applyHost(state, { type: "nextHand", seed: testSeed(100 + state.handNo) });
    if (!dealt.ok) throw new Error(dealt.message);
    return dealt.state;
  }
  const [first] = rules.view(state, state.turn).legal;
  if (first === undefined) throw new Error(`seat ${state.turn} has no move`);
  assert.deepEqual(rules.findMove(state, state.turn, { ...first, padding: true }), first, "the listed copy is found");
  const result = rules.apply(state, state.turn, first);
  if (!result.ok) throw new Error(result.message);
  return result.state;
}

test("a whole game plays through the registry: legal moves from the view, applied, dealt, to the end", () => {
  let state = GAMES.t42.newGame({ ...DEFAULT_OPTIONS, marksToWin: 3 }, testSeed(5)).state;
  for (let moves = 0; state.phase !== "gameOver"; moves++) {
    assert.ok(moves < 5000, "the game should end");
    state = step(state);
  }
  assert.notEqual(state.winner, null);
  assert.equal(GAMES.t42.apply(state, state.turn, { type: "pass" }).ok, false, "no moves once it is over");
});
