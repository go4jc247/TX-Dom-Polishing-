// Recorded Texas 42 games replay step by step to the same states, events and views they had when recorded, and the
// bots, run again at the seats they played, choose the same moves, but for those changed on purpose since (bids,
// contracts and tiles played in trump hands, which R-042 changed, are left to the bot-move corpus).

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { Action, ApplyResult, GameState } from "../../../../src/engine/games.ts";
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

/**
 * Bot moves changed on purpose since the games were recorded, by game and move, each with why. The recorded move is
 * still the one replayed, so the game goes on as recorded.
 */
const CHANGED_ON_PURPOSE: ReadonlyMap<string, Action> = new Map([
  // R-033: a Nello defender whose every lead is the top of its suit, so none can catch the bidder, now leads the one
  // with the fewest tiles the bidder might hold below it (the 5-5) rather than the lowest (the 6-6).
  ["0/34", { type: "play", tile: "55" }],
  // R-078 (John, 2026-12-09): a Nello bidder none of whose tiles can take a trick lays down, from game 3's twelfth move
  // on, rather than playing the hand out (each time it is offered, the recorded game playing on as it was)
  ...["3/12", "3/16", "3/18", "3/22", "3/24"].map((at): [string, Action] => [at, { type: "layDown" }]),
]);

/**
 * Whether `move` is one R-042 changed on purpose: a tile played in a trump hand (chosen by search since stage 2,
 * ai/search-play.ts), or a bid or contract (by expected marks since stage 3, ai/auction.ts). The bot-move corpus
 * (bot-moves.ts), recorded again at each stage, holds them.
 */
function changedByR042(state: GameState, move: RecordedMove): boolean {
  if (!("seat" in move)) return false;
  if (state.phase === "bidding" || state.phase === "contract") return true;
  if ((move.action as Action).type !== "play") return false;
  return state.phase === "play" && "contract" in state && state.contract?.kind !== "nello";
}

/** A move without a lay-down's claim, which only says why it is certain (engine/core/moves.ts findListed). */
function withoutClaim(action: Action | null): unknown {
  if (action === null || !("claim" in action)) return action;
  return Object.fromEntries(Object.entries(action).filter(([field]) => field !== "claim"));
}

test("the bots still choose every move they made in the recorded games, but those changed on purpose", () => {
  for (const [g, game] of RECORDED.entries()) {
    let state = T42.newGame(game.options, game.seed).state;
    for (const [i, move] of game.moves.entries()) {
      if ("seat" in move && botSeats(g).includes(move.seat) && !changedByR042(state, move)) {
        const expected = CHANGED_ON_PURPOSE.get(`${g}/${i}`) ?? move.action;
        assert.deepEqual(withoutClaim(chooseAction(T42.view(state, move.seat))), expected, `game ${g} move ${i}`);
      }
      const result = replayMove(state, move);
      if (!result.ok) throw new assert.AssertionError({ message: `game ${g} move ${i}: ${result.message}` });
      state = result.state;
    }
  }
});
