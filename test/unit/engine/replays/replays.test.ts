// Recorded Texas 42 games replay step by step to the same states, events and views they had when recorded, and the
// bots, run again at the seats they played, choose the same moves.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { ApplyResult, GameState } from "../../../../src/engine/games.ts";
import { GAMES } from "../../../../src/engine/games.ts";
import type { Seat } from "../../../../src/engine/seats.ts";
import { chooseAction } from "../../../../src/engine/ai/bot.ts";
import type { RecordedGame, RecordedMove } from "./recorded.ts";
import { RECORDED_FILE, RECORDED_SEATS, stepDigest } from "./recorded.ts";

const T42 = GAMES.t42;
const RECORDED = JSON.parse(readFileSync(RECORDED_FILE, "utf8")) as readonly RecordedGame[];

function replayMove(state: GameState, move: RecordedMove): ApplyResult {
  if ("deal" in move) return T42.applyHost(state, { type: "nextHand", seed: move.deal });
  return T42.apply(state, move.seat, move.action);
}

function viewsOf(state: GameState): object[] {
  return RECORDED_SEATS.map((seat) => T42.view(state, seat));
}

test("recorded games replay to the same state, events and every seat's view after every step", () => {
  assert.equal(RECORDED.length, 12);
  for (const [g, game] of RECORDED.entries()) {
    const started = T42.newGame(game.options, game.seed);
    let state = started.state;
    assert.equal(stepDigest(state, started.events, viewsOf(state)), game.digests[0], `game ${g}: the deal`);
    for (const [i, move] of game.moves.entries()) {
      const result = replayMove(state, move);
      if (!result.ok) throw new assert.AssertionError({ message: `game ${g} move ${i}: ${result.message}` });
      state = result.state;
      assert.equal(stepDigest(state, result.events, viewsOf(state)), game.digests[i + 1], `game ${g} move ${i}`);
    }
    assert.equal(state.phase, "gameOver", `game ${g} ends`);
  }
});

/** The seats bots played when the games were recorded (record.ts): all four in games 1 to 4, else seats 0 and 3. */
function botSeats(g: number): readonly Seat[] {
  return g < 4 ? [0, 1, 2, 3] : [0, 3];
}

test("the bots still choose every move they made in the recorded games", () => {
  for (const [g, game] of RECORDED.entries()) {
    let state = T42.newGame(game.options, game.seed).state;
    for (const [i, move] of game.moves.entries()) {
      if ("seat" in move && botSeats(g).includes(move.seat)) {
        assert.deepEqual(chooseAction(T42.view(state, move.seat)), move.action, `game ${g} move ${i}`);
      }
      const result = replayMove(state, move);
      if (!result.ok) throw new assert.AssertionError({ message: `game ${g} move ${i}: ${result.message}` });
      state = result.state;
    }
  }
});
