// A match: its events numbered on from where the room left off, the seed and moves replaying it exactly, refusals
// leaving it unchanged, and the events after a given number.

import { test } from "node:test";
import assert from "node:assert/strict";
import { chooseAction } from "../../../src/engine/ai/bot.ts";
import { DEFAULT_OPTIONS } from "../../../src/engine/t42/options.ts";
import { view } from "../../../src/engine/t42/view.ts";
import type { Match, Step } from "../../../src/host/match.ts";
import { dealNext, eventsAfter, playMove, startMatch } from "../../../src/host/match.ts";

function step(result: ReturnType<typeof playMove>): Step {
  if ("ok" in result) throw new Error(`refused: ${result.message}`);
  return result;
}

/** Plays a match to its end with bots, dealing each hand from a counted seed. */
function botMatch(firstEvent: number): Match {
  let match = startMatch({ game: "t42", options: DEFAULT_OPTIONS, seed: [1, 2, 3, 4], firstEvent }).match;
  for (let deal = 10; match.game.phase !== "gameOver";) {
    if (match.game.phase === "handOver") {
      match = dealNext(match, [deal++, 0, 0, 0]).match;
      continue;
    }
    const seat = match.game.turn;
    const action = chooseAction(view(match.game, seat));
    if (action === null) throw new Error("bot found no move");
    match = step(playMove(match, seat, action)).match;
  }
  return match;
}

test("events are numbered on from the first number, with no gaps", () => {
  const match = botMatch(40);
  match.log.forEach((e, i) => assert.equal(e.n, 40 + i));
  assert.equal(match.nextEvent, 40 + match.log.length);
});

test("the seed and the moves replay the match exactly", () => {
  const match = botMatch(0);
  let replay = startMatch({ game: "t42", options: match.game.options, seed: match.seed, firstEvent: 0 }).match;
  for (const move of match.moves) {
    replay = "deal" in move ? dealNext(replay, move.deal).match : step(playMove(replay, move.seat, move.action)).match;
  }
  assert.deepEqual(replay, match);
});

test("a refused move leaves the match as it was", () => {
  const { match } = startMatch({ game: "t42", options: DEFAULT_OPTIONS, seed: [5, 6, 7, 8], firstEvent: 0 });
  const notTheirTurn = ((match.game.turn + 1) % 4) as 0 | 1 | 2 | 3;
  const result = playMove(match, notTheirTurn, { type: "pass" });
  assert.ok("ok" in result && result.code === "notYourTurn");
  assert.throws(() => dealNext(match, [1, 1, 1, 1]), /can't deal now/);
});

test("the events after a number are the ones a client is missing", () => {
  const match = botMatch(100);
  assert.deepEqual(eventsAfter(match, 104), match.log.slice(5));
  assert.deepEqual(eventsAfter(match, 99), match.log, "from just before the first, everything");
  assert.deepEqual(eventsAfter(match, 98), [], "with a gap, none rather than a list that looks complete");
  assert.deepEqual(eventsAfter(match, match.nextEvent - 1), []);
});
