// The games registry: every game the host can run, reached by id, and a whole game played through it alone.

import { test } from "node:test";
import assert from "node:assert/strict";
import type { GameState } from "../../../src/engine/games.ts";
import { GAME_IDS, GAMES, isGameId, rulesOf } from "../../../src/engine/games.ts";
import { seatsOf } from "../../../src/engine/seats.ts";
import { DEFAULT_OPTIONS } from "../../../src/engine/t42/options.ts";
import { testSeed } from "./t42/fixtures.ts";

test("the registry holds Texas 42, Tennessee 51 and Texas Moon by id, and nothing else", () => {
  assert.deepEqual(GAME_IDS, ["t42", "tn51", "moon"]);
  assert.deepEqual(Object.keys(GAMES), ["t42", "tn51", "moon"]);
  for (const id of GAME_IDS) assert.ok(isGameId(id), id);
  for (const id of ["Moon", "T42", "TN51", "", 42, null]) assert.ok(!isGameId(id), String(id));
});

test("Texas Moon's table: three seats, each for itself", () => {
  const { seatRing } = GAMES.moon;
  assert.equal(seatRing.seats, 3);
  assert.deepEqual(seatsOf(seatRing).map(seatRing.sideOf), [0, 1, 2]);
});

test("a state given to another game's rules is refused loudly: the registry is the only way a state finds its game", () => {
  const moon = GAMES.moon.newGame(DEFAULT_OPTIONS, testSeed(3)).state;
  const t42 = GAMES.t42.newGame(DEFAULT_OPTIONS, testSeed(3)).state;
  assert.throws(() => GAMES.t42.view(moon, 0), /Texas Moon state/);
  assert.throws(() => GAMES.moon.view(t42, 0), /t42 state/);
});

test("Tennessee 51's table: six seats, team-mates alternate", () => {
  const { seatRing } = GAMES.tn51;
  assert.equal(seatRing.seats, 6);
  assert.deepEqual(seatsOf(seatRing).map(seatRing.sideOf), [0, 1, 0, 1, 0, 1]);
});

test("Texas 42's table: four seats, partners opposite", () => {
  const { seatRing } = GAMES.t42;
  assert.equal(seatRing.seats, 4);
  assert.deepEqual(seatsOf(seatRing).map(seatRing.sideOf), [0, 1, 0, 1]);
});

test("each game names its set and hand size, which the client draws: 28 in 7s, 36 in 6s, 22 in 7s and a widow", () => {
  assert.deepEqual([GAMES.t42.tiles.length, GAMES.t42.handSize], [28, 7]);
  assert.deepEqual([GAMES.tn51.tiles.length, GAMES.tn51.handSize], [36, 6]);
  assert.deepEqual([GAMES.moon.tiles.length, GAMES.moon.handSize], [22, 7]);
  const widows = { t42: 0, tn51: 0, moon: 1 };
  for (const id of GAME_IDS) {
    const { tiles, seatRing, handSize } = GAMES[id];
    assert.equal(tiles.length, seatRing.seats * handSize + widows[id], id);
  }
});

test("a game's options are parsed by its own rules", () => {
  assert.deepEqual(GAMES.t42.parseOptions(undefined), DEFAULT_OPTIONS);
  assert.deepEqual(GAMES.t42.parseOptions({ marksToWin: 3 }), { ...DEFAULT_OPTIONS, marksToWin: 3 });
  assert.equal(typeof GAMES.t42.parseOptions({ marksToWin: 4 }), "string");
});

test("a new game names its game, so its state and every view find their rules", () => {
  for (const id of GAME_IDS) {
    const { state } = GAMES[id].newGame(DEFAULT_OPTIONS, testSeed(3));
    assert.equal(state.game, id);
    assert.equal(rulesOf(state), GAMES[id]);
    for (const seat of seatsOf(GAMES[id].seatRing)) assert.equal(GAMES[id].view(state, seat).game, id);
  }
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

test("a whole game of each plays through the registry: legal moves from the view, applied, dealt, to the end", () => {
  for (const id of GAME_IDS) {
    let state = GAMES[id].newGame({ ...DEFAULT_OPTIONS, marksToWin: 3 }, testSeed(5)).state;
    for (let moves = 0; state.phase !== "gameOver"; moves++) {
      assert.ok(moves < 5000, `the ${id} game should end`);
      state = step(state);
    }
    assert.notEqual(state.winner, null);
    assert.equal(GAMES[id].apply(state, state.turn, { type: "pass" }).ok, false, "no moves once it is over");
  }
});
